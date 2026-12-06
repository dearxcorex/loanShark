import { describe, expect, test } from "bun:test";
import { createApp } from "../app";
import { eq } from "drizzle-orm";
import { openMigratedDb } from "../db/migrate";
import { sessions, users } from "../db/schema";
import { LOGIN_LOCKOUT_MS, LOGIN_MAX_FAILURES } from "./rate-limit";
import { SESSION_TTL_MS } from "./sessions";
import { createUser } from "./users";

const ADMIN = { role: "admin", name: "แอดมิน", phone: "0811111111", password: "admin-pass-123" } as const;
const BORROWER = { role: "borrower", name: "สมชาย", phone: "0822222222", password: "borrower-pass-1" } as const;

async function setup() {
  const db = openMigratedDb(":memory:");
  let clock = Date.parse("2026-12-01T09:00:00+07:00");
  const app = createApp({ db, now: () => clock, trustProxy: true });
  const request = (path: string, init: RequestInit & { cookie?: string } = {}) => {
    const headers = new Headers(init.headers);
    if (init.cookie) headers.set("cookie", init.cookie);
    return app.handle(new Request(`http://localhost${path}`, { ...init, headers }));
  };
  const login = (phone: string, password: string, ip = "203.0.113.7") =>
    request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify({ phone, password }),
    });
  /** Logs in and returns the `name=value` pair to send back as a Cookie header. */
  const sessionCookie = async (phone: string, password: string) => {
    const res = await login(phone, password);
    expect(res.status).toBe(200);
    return cookiePair(res);
  };
  return {
    db,
    request,
    login,
    sessionCookie,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

function cookiePair(res: Response) {
  const setCookie = res.headers.get("set-cookie") ?? "";
  return setCookie.split(";")[0] ?? "";
}

describe("login", () => {
  test("sets an httpOnly, SameSite session cookie and returns the user", async () => {
    const { db, login } = await setup();
    await createUser(db, ADMIN);

    const res = await login(ADMIN.phone, ADMIN.password);

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ name: ADMIN.name, role: "admin", mustChangePw: false });
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/^session=/);
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    expect(setCookie).toMatch(/Path=\//);
  });

  test("accepts the phone the way people type it", async () => {
    const { db, login } = await setup();
    await createUser(db, ADMIN);

    const res = await login("081-111-1111", ADMIN.password);

    expect(res.status).toBe(200);
  });

  test("wrong password, unknown phone and inactive user all fail with the same generic message", async () => {
    const { db, login } = await setup();
    await createUser(db, ADMIN);
    const inactive = await createUser(db, BORROWER);
    db.update(users).set({ active: false }).where(eq(users.id, inactive.id)).run();

    const attempts = [
      await login(ADMIN.phone, "wrong-password"),
      await login("0899999999", ADMIN.password),
      await login(BORROWER.phone, BORROWER.password),
    ];

    for (const res of attempts) {
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "invalid_credentials" });
      expect(res.headers.get("set-cookie")).toBeNull();
    }
  });
});

describe("admin routes", () => {
  test("unauthenticated request is 401", async () => {
    const { request } = await setup();

    const res = await request("/api/admin/me");

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthenticated" });
  });

  test("a signed-in admin gets 200", async () => {
    const { db, request, sessionCookie } = await setup();
    await createUser(db, ADMIN);
    const cookie = await sessionCookie(ADMIN.phone, ADMIN.password);

    const res = await request("/api/admin/me", { cookie });

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ name: ADMIN.name, role: "admin" });
  });

  test("a signed-in borrower is 403", async () => {
    const { db, request, sessionCookie } = await setup();
    await createUser(db, BORROWER);
    const cookie = await sessionCookie(BORROWER.phone, BORROWER.password);

    const res = await request("/api/admin/me", { cookie });

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
  });

  test("a forged session token is 401", async () => {
    const { request } = await setup();

    const res = await request("/api/admin/me", { cookie: "session=not-a-real-token" });

    expect(res.status).toBe(401);
  });
});

describe("sessions", () => {
  test("logout deletes the session server-side, so the old cookie stops working", async () => {
    const { db, request, sessionCookie } = await setup();
    await createUser(db, ADMIN);
    const cookie = await sessionCookie(ADMIN.phone, ADMIN.password);

    const res = await request("/api/auth/logout", { method: "POST", cookie });

    expect(res.status).toBe(204);
    expect(db.select().from(sessions).all()).toHaveLength(0);
    expect((await request("/api/admin/me", { cookie })).status).toBe(401);
  });

  test("an expired session is rejected", async () => {
    const { db, request, sessionCookie, advance } = await setup();
    await createUser(db, ADMIN);
    const cookie = await sessionCookie(ADMIN.phone, ADMIN.password);

    advance(SESSION_TTL_MS - 1000);
    expect((await request("/api/admin/me", { cookie })).status).toBe(200);

    advance(2000);
    expect((await request("/api/admin/me", { cookie })).status).toBe(401);
  });

  test("a deactivated user's existing session stops working", async () => {
    const { db, request, sessionCookie } = await setup();
    const admin = await createUser(db, ADMIN);
    const cookie = await sessionCookie(ADMIN.phone, ADMIN.password);

    db.update(users).set({ active: false }).where(eq(users.id, admin.id)).run();

    expect((await request("/api/admin/me", { cookie })).status).toBe(401);
  });

  test("/auth/me returns the signed-in user of any role", async () => {
    const { db, request, sessionCookie } = await setup();
    await createUser(db, BORROWER);
    const cookie = await sessionCookie(BORROWER.phone, BORROWER.password);

    const res = await request("/api/auth/me", { cookie });

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ name: BORROWER.name, role: "borrower" });
    expect((await request("/api/auth/me")).status).toBe(401);
  });
});

describe("login rate limit", () => {
  const failTimes = async (login: (p: string, pw: string, ip?: string) => Promise<Response>, n: number, ip?: string) => {
    for (let i = 0; i < n; i++) expect((await login(ADMIN.phone, "wrong-password", ip)).status).toBe(401);
  };

  test("after repeated failures the phone + IP is locked out, even with the right password", async () => {
    const { db, login } = await setup();
    await createUser(db, ADMIN);
    await failTimes(login, LOGIN_MAX_FAILURES);

    const res = await login(ADMIN.phone, ADMIN.password);

    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "too_many_attempts" });
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  test("the same phone from another IP is not locked out", async () => {
    const { db, login } = await setup();
    await createUser(db, ADMIN);
    await failTimes(login, LOGIN_MAX_FAILURES, "198.51.100.1");

    expect((await login(ADMIN.phone, ADMIN.password, "198.51.100.2")).status).toBe(200);
  });

  test("the lockout ends after the window", async () => {
    const { db, login, advance } = await setup();
    await createUser(db, ADMIN);
    await failTimes(login, LOGIN_MAX_FAILURES);

    advance(LOGIN_LOCKOUT_MS);

    expect((await login(ADMIN.phone, ADMIN.password)).status).toBe(200);
  });

  test("a successful login clears earlier failures", async () => {
    const { db, login } = await setup();
    await createUser(db, ADMIN);
    await failTimes(login, LOGIN_MAX_FAILURES - 1);
    expect((await login(ADMIN.phone, ADMIN.password)).status).toBe(200);

    await failTimes(login, LOGIN_MAX_FAILURES - 1);

    expect((await login(ADMIN.phone, ADMIN.password)).status).toBe(200);
  });
});

describe("login hardening", () => {
  test("the lockout lasts the full window from the failure that tripped it", async () => {
    const { db, login, advance } = await setup();
    await createUser(db, ADMIN);
    for (let i = 0; i < LOGIN_MAX_FAILURES - 1; i++) await login(ADMIN.phone, "wrong-password");
    advance(LOGIN_LOCKOUT_MS - 60_000);
    expect((await login(ADMIN.phone, "wrong-password")).status).toBe(401);

    advance(LOGIN_LOCKOUT_MS - 1000);

    expect((await login(ADMIN.phone, ADMIN.password)).status).toBe(429);
  });

  test("a burst of parallel guesses cannot get past the limit", async () => {
    const { db, login } = await setup();
    await createUser(db, ADMIN);

    const results = await Promise.all(
      Array.from({ length: 20 }, () => login(ADMIN.phone, "wrong-password")),
    );

    expect(results.filter((r) => r.status === 401)).toHaveLength(LOGIN_MAX_FAILURES);
    expect(results.filter((r) => r.status === 429)).toHaveLength(20 - LOGIN_MAX_FAILURES);
  });

  test("login only accepts a JSON body, so a cross-site HTML form cannot submit it", async () => {
    const { db, request } = await setup();
    await createUser(db, ADMIN);

    const res = await request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ phone: ADMIN.phone, password: ADMIN.password }).toString(),
    });

    expect(res.status).not.toBe(200);
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});

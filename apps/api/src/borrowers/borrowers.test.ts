import { describe, expect, test } from "bun:test";
import { listAuditEntries } from "../audit/audit";
import { ADMIN, setupApp } from "../test-support";

const NEW_BORROWER = { name: "สมชาย ใจดี", phone: "082-222-2222", password: "temp-pass-1" };

describe("admin manages borrowers", () => {
  test("a created borrower appears in the list with a normalised phone", async () => {
    const { request, signIn } = await setupApp();
    const { cookie } = await signIn(ADMIN);

    const created = await request("/api/admin/borrowers", { method: "POST", cookie, json: NEW_BORROWER });

    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({
      name: "สมชาย ใจดี",
      phone: "0822222222",
      active: true,
      mustChangePw: true,
    });
    const list = await request("/api/admin/borrowers", { cookie });
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual([expect.objectContaining({ name: "สมชาย ใจดี", phone: "0822222222" })]);
  });
});

describe("access control", () => {
  test("a borrower cannot call any borrower-management endpoint", async () => {
    const { request, signIn } = await setupApp();
    const { user: other } = await signIn({ role: "borrower", name: "คนอื่น", phone: "0833333333", password: "other-pass-1" });
    const { cookie } = await signIn({ role: "borrower", name: "ผู้กู้", phone: "0844444444", password: "borrower-pass" });
    const id = other.id;

    const calls = [
      request("/api/admin/borrowers", { cookie }),
      request(`/api/admin/borrowers/${id}`, { cookie }),
      request("/api/admin/borrowers", { method: "POST", cookie, json: NEW_BORROWER }),
      request(`/api/admin/borrowers/${id}`, { method: "PATCH", cookie, json: { name: "x" } }),
      request(`/api/admin/borrowers/${id}/deactivate`, { method: "POST", cookie }),
      request(`/api/admin/borrowers/${id}/reactivate`, { method: "POST", cookie }),
      request(`/api/admin/borrowers/${id}/reset-password`, { method: "POST", cookie, json: { password: "hijacked-pw" } }),
    ];

    for (const res of await Promise.all(calls)) {
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "forbidden" });
    }
  });

  test("signed out is 401", async () => {
    const { request } = await setupApp();

    expect((await request("/api/admin/borrowers")).status).toBe(401);
  });
});

/** Signs in as admin and creates one borrower through the API. */
async function withBorrower() {
  const ctx = await setupApp();
  const { user: admin, cookie } = await ctx.signIn(ADMIN);
  const res = await ctx.request("/api/admin/borrowers", { method: "POST", cookie, json: NEW_BORROWER });
  const borrower = (await res.json()) as { id: number };
  return { ...ctx, admin, cookie, borrowerId: borrower.id };
}

describe("validation", () => {
  test("a phone already in use is rejected, in any format", async () => {
    const { request, cookie } = await withBorrower();

    const res = await request("/api/admin/borrowers", {
      method: "POST",
      cookie,
      json: { ...NEW_BORROWER, phone: "+66 82 222 2222" },
    });

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "phone_taken" });
  });

  test("a non-Thai-mobile phone, blank name or short password is rejected", async () => {
    const { request, signIn } = await setupApp();
    const { cookie } = await signIn(ADMIN);
    const create = (json: object) =>
      request("/api/admin/borrowers", { method: "POST", cookie, json: { ...NEW_BORROWER, ...json } });

    expect(await (await create({ phone: "021234567" })).json()).toEqual({ error: "invalid_phone" });
    expect(await (await create({ name: "   " })).json()).toEqual({ error: "invalid_name" });
    expect(await (await create({ password: "short" })).json()).toEqual({ error: "weak_password" });
  });

  test("an unknown id, or an admin's id, is 404", async () => {
    const { request, cookie, admin } = await withBorrower();

    expect((await request("/api/admin/borrowers/9999", { cookie })).status).toBe(404);
    expect((await request(`/api/admin/borrowers/${admin.id}/deactivate`, { method: "POST", cookie })).status).toBe(404);
  });
});

describe("search", () => {
  test("matches part of the name, or the phone typed any common way", async () => {
    const { request, cookie } = await withBorrower();
    await request("/api/admin/borrowers", {
      method: "POST",
      cookie,
      json: { name: "มานี มีนา", phone: "0955555555", password: "temp-pass-2" },
    });
    const names = async (q: string) => {
      const res = await request(`/api/admin/borrowers?q=${encodeURIComponent(q)}`, { cookie });
      return ((await res.json()) as { name: string }[]).map((b) => b.name);
    };

    expect(await names("สมชาย")).toEqual(["สมชาย ใจดี"]);
    expect(await names("082-222")).toEqual(["สมชาย ใจดี"]);
    expect(await names("+6695")).toEqual(["มานี มีนา"]);
    expect(await names("")).toEqual(["มานี มีนา", "สมชาย ใจดี"]);
    expect(await names("%")).toEqual([]);
  });
});

describe("edit", () => {
  test("changes name and phone; the borrower logs in with the new phone", async () => {
    const { request, cookie, borrowerId, login } = await withBorrower();

    const res = await request(`/api/admin/borrowers/${borrowerId}`, {
      method: "PATCH",
      cookie,
      json: { name: "สมชาย ใจงาม", phone: "0866666666" },
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ name: "สมชาย ใจงาม", phone: "0866666666" });
    expect((await login("0866666666", NEW_BORROWER.password)).status).toBe(200);
    expect((await login("0822222222", NEW_BORROWER.password)).status).toBe(401);
  });

  test("cannot take another user's phone", async () => {
    const { request, cookie, borrowerId } = await withBorrower();

    const res = await request(`/api/admin/borrowers/${borrowerId}`, {
      method: "PATCH",
      cookie,
      json: { phone: ADMIN.phone },
    });

    expect(res.status).toBe(409);
  });
});

describe("deactivate", () => {
  test("ends the borrower's sessions immediately and blocks login until reactivated", async () => {
    const { request, cookie, borrowerId, login, sessionCookie } = await withBorrower();
    const borrowerCookie = await sessionCookie(NEW_BORROWER.phone, NEW_BORROWER.password);

    const res = await request(`/api/admin/borrowers/${borrowerId}/deactivate`, { method: "POST", cookie });

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ active: false });
    expect((await request("/api/auth/me", { cookie: borrowerCookie })).status).toBe(401);
    expect((await login(NEW_BORROWER.phone, NEW_BORROWER.password)).status).toBe(401);

    await request(`/api/admin/borrowers/${borrowerId}/reactivate`, { method: "POST", cookie });

    expect((await login(NEW_BORROWER.phone, NEW_BORROWER.password)).status).toBe(200);
  });
});

describe("reset password", () => {
  test("the temporary password works, the old one does not, and other sessions end", async () => {
    const { request, cookie, borrowerId, login, sessionCookie } = await withBorrower();
    const oldSession = await sessionCookie(NEW_BORROWER.phone, NEW_BORROWER.password);

    const res = await request(`/api/admin/borrowers/${borrowerId}/reset-password`, {
      method: "POST",
      cookie,
      json: { password: "new-temp-pw-9" },
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ mustChangePw: true });
    expect((await request("/api/auth/me", { cookie: oldSession })).status).toBe(401);
    expect((await login(NEW_BORROWER.phone, NEW_BORROWER.password)).status).toBe(401);
    expect((await login(NEW_BORROWER.phone, "new-temp-pw-9")).status).toBe(200);
  });

  test("the response never includes a password or hash", async () => {
    const { request, cookie, borrowerId } = await withBorrower();

    const res = await request(`/api/admin/borrowers/${borrowerId}/reset-password`, {
      method: "POST",
      cookie,
      json: { password: "new-temp-pw-9" },
    });

    expect(await res.text()).not.toMatch(/password|argon|new-temp/i);
  });
});

describe("audit log", () => {
  test("every borrower action is recorded with the acting admin, newest first", async () => {
    const { db, request, cookie, borrowerId, admin } = await withBorrower();
    const post = (path: string, json?: object) =>
      request(`/api/admin/borrowers/${borrowerId}${path}`, { method: "POST", cookie, json });

    await request(`/api/admin/borrowers/${borrowerId}`, { method: "PATCH", cookie, json: { name: "สมชาย ใจงาม" } });
    await post("/deactivate");
    await post("/reactivate");
    await post("/reset-password", { password: "new-temp-pw-9" });

    const entries = listAuditEntries(db, { entity: "user", entityId: borrowerId });
    expect(entries.map((e) => e.action)).toEqual([
      "borrower.password_reset",
      "borrower.reactivated",
      "borrower.deactivated",
      "borrower.updated",
      "borrower.created",
    ]);
    expect(entries.every((e) => e.actorId === admin.id)).toBe(true);
    expect(entries.find((e) => e.action === "borrower.updated")?.data).toEqual({
      name: { from: "สมชาย ใจดี", to: "สมชาย ใจงาม" },
    });
    expect(JSON.stringify(entries)).not.toMatch(/temp-pass|new-temp|argon/);
  });

  test("a no-op change writes nothing", async () => {
    const { db, request, cookie, borrowerId } = await withBorrower();

    await request(`/api/admin/borrowers/${borrowerId}`, { method: "PATCH", cookie, json: { name: NEW_BORROWER.name } });
    await request(`/api/admin/borrowers/${borrowerId}/reactivate`, { method: "POST", cookie });

    expect(listAuditEntries(db, { entityId: borrowerId }).map((e) => e.action)).toEqual(["borrower.created"]);
  });

  test("a rejected action writes nothing", async () => {
    const { db, request, cookie } = await withBorrower();

    await request("/api/admin/borrowers", { method: "POST", cookie, json: NEW_BORROWER });

    expect(listAuditEntries(db)).toHaveLength(1);
  });
});

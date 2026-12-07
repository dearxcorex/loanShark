import { describe, expect, test } from "bun:test";
import { ADMIN, setupApp } from "../test-support";

const BORROWER = { role: "borrower", name: "สมชาย", phone: "0822222222", password: "temp-pass-1", mustChangePw: true } as const;

const changePassword = (
  request: Awaited<ReturnType<typeof setupApp>>["request"],
  cookie: string,
  currentPassword: string,
  newPassword: string,
) => request("/api/auth/change-password", { method: "POST", cookie, json: { currentPassword, newPassword } });

describe("forced password change", () => {
  test("until the password is changed, only the session endpoints work", async () => {
    const { request, signIn } = await setupApp();
    const { cookie } = await signIn({ ...ADMIN, mustChangePw: true });

    const me = await request("/api/auth/me", { cookie });
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({ mustChangePw: true });

    for (const path of ["/api/admin/me", "/api/admin/borrowers"]) {
      const res = await request(path, { cookie });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "password_change_required" });
    }
  });

  test("after changing it, the user is let through with the same session", async () => {
    const { request, signIn } = await setupApp();
    const { cookie } = await signIn({ ...ADMIN, mustChangePw: true });

    const res = await changePassword(request, cookie, ADMIN.password, "a-brand-new-pw");

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ mustChangePw: false });
    expect((await request("/api/admin/me", { cookie })).status).toBe(200);
  });

  test("a borrower with a temporary password sees mustChangePw at login and must change it", async () => {
    const { request, signIn, login } = await setupApp();
    const { cookie } = await signIn(BORROWER);
    expect(await (await login(BORROWER.phone, BORROWER.password)).json()).toMatchObject({ mustChangePw: true });

    expect((await changePassword(request, cookie, BORROWER.password, "my-own-pass-1")).status).toBe(200);

    expect(await (await login(BORROWER.phone, "my-own-pass-1")).json()).toMatchObject({ mustChangePw: false });
    expect((await login(BORROWER.phone, BORROWER.password)).status).toBe(401);
  });
});

describe("change password", () => {
  test("requires the current password", async () => {
    const { request, signIn } = await setupApp();
    const { cookie } = await signIn(BORROWER);

    const res = await changePassword(request, cookie, "not-my-password", "my-own-pass-1");

    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "wrong_password" });
  });

  test("rejects a short password, or reusing the temporary one", async () => {
    const { request, signIn } = await setupApp();
    const { cookie } = await signIn(BORROWER);

    expect(await (await changePassword(request, cookie, BORROWER.password, "short")).json()).toEqual({
      error: "weak_password",
    });
    expect(await (await changePassword(request, cookie, BORROWER.password, BORROWER.password)).json()).toEqual({
      error: "same_password",
    });
  });

  test("signs out the user's other sessions but keeps this one", async () => {
    const { request, signIn, sessionCookie } = await setupApp();
    const { cookie } = await signIn(BORROWER);
    const otherDevice = await sessionCookie(BORROWER.phone, BORROWER.password);

    await changePassword(request, cookie, BORROWER.password, "my-own-pass-1");

    expect((await request("/api/auth/me", { cookie })).status).toBe(200);
    expect((await request("/api/auth/me", { cookie: otherDevice })).status).toBe(401);
  });

  test("signed out is 401", async () => {
    const { request } = await setupApp();

    expect((await changePassword(request, "", "x", "my-own-pass-1")).status).toBe(401);
  });
});

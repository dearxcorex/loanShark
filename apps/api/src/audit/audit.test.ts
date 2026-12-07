import { describe, expect, test } from "bun:test";
import { ALICE } from "../payments/slip-test-support";
import { ADMIN, setupApp } from "../test-support";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const SECOND_ADMIN = { role: "admin", name: "แอดมินสอง", phone: "0855555555", password: "admin-two-pass" } as const;

/**
 * The clock starts at 2026-12-01 09:00 Bangkok.
 * - 12-01 09:00: admin creates borrower สมหญิง (user)
 * - 12-02 09:00: admin creates a loan for her (loan)
 * - 12-02 23:30: admin records a manual payment on it (loan, payment)
 * - 12-03 09:00: the second admin renames her (user)
 */
async function seeded() {
  const ctx = await setupApp();
  const admin = await ctx.signIn(ADMIN);
  const admin2 = await ctx.signIn(SECOND_ADMIN);
  const borrower = await ctx.signIn(ALICE);

  const call = async (path: string, cookie: string, json: object, method = "POST") => {
    const res = await ctx.request(path, { method, cookie, json });
    expect(res.status).toBeLessThan(300);
    return (await res.json()) as { id: number };
  };

  const somying = await call("/api/admin/borrowers", admin.cookie, { name: "สมหญิง", phone: "0866666666", password: "temp-pass-1" });
  ctx.advance(DAY);
  const loan = await call("/api/admin/loans", admin.cookie, {
    borrowerId: somying.id,
    principalSatang: 300_000,
    interestBp: 0,
    interestPeriod: "month",
    frequency: "monthly",
    installmentCount: 3,
    startDate: "2026-12-02",
  });
  ctx.advance(14.5 * HOUR);
  await call(`/api/admin/loans/${loan.id}/payments`, admin.cookie, {
    amountSatang: 50_000,
    transferredAt: "2026-12-02T23:00:00+07:00",
  });
  ctx.advance(9.5 * HOUR);
  await call(`/api/admin/borrowers/${somying.id}`, admin2.cookie, { name: "สมหญิง ใหม่" }, "PATCH");

  const list = async (query = "", cookie = admin.cookie) => {
    const res = await ctx.request(`/api/admin/audit${query}`, { cookie });
    return { status: res.status, body: (await res.json()) as any };
  };
  return { ...ctx, admin, admin2, borrower, somying, loanId: loan.id, list };
}

const actions = (body: { entries: { action: string }[] }) => body.entries.map((e) => e.action);

describe("audit log viewer", () => {
  test("lists entries newest first with who did it, what it was about, and the data", async () => {
    const { list, admin, admin2, somying, loanId } = await seeded();

    const { status, body } = await list();

    expect(status).toBe(200);
    expect(actions(body)).toEqual(["borrower.updated", "payment.manual_recorded", "loan.created", "borrower.created"]);
    expect(body).toMatchObject({ total: 4, page: 1, pageSize: 50 });
    expect(body.entries[0]).toEqual({
      id: expect.any(Number),
      at: "2026-12-03T02:00:00.000Z",
      actor: { id: admin2.user.id, name: SECOND_ADMIN.name },
      action: "borrower.updated",
      entity: "user",
      entityId: somying.id,
      // The subject's name now, not when the entry was written.
      subject: { id: somying.id, name: "สมหญิง ใหม่" },
      data: { name: { from: "สมหญิง", to: "สมหญิง ใหม่" } },
    });
    expect(body.entries[1]).toMatchObject({
      actor: { id: admin.user.id, name: ADMIN.name },
      entity: "loan",
      entityId: loanId,
      subject: { id: somying.id, name: "สมหญิง ใหม่" },
      data: expect.objectContaining({ paymentId: expect.any(Number), amountSatang: 50_000 }),
    });
    // Everyone who appears in the log, for the actor filter.
    expect(body.actors).toEqual([
      { id: admin.user.id, name: ADMIN.name },
      { id: admin2.user.id, name: SECOND_ADMIN.name },
    ]);
  });

  test("filters by actor, action, entity and record", async () => {
    const { list, admin2, somying, loanId } = await seeded();

    expect(actions((await list(`?actorId=${admin2.user.id}`)).body)).toEqual(["borrower.updated"]);
    expect(actions((await list("?action=loan.created")).body)).toEqual(["loan.created"]);
    expect(actions((await list("?entity=loan")).body)).toEqual(["payment.manual_recorded", "loan.created"]);
    expect(actions((await list(`?entity=user&entityId=${somying.id}`)).body)).toEqual(["borrower.updated", "borrower.created"]);
    expect(actions((await list(`?entity=loan&entityId=${loanId}&action=loan.created`)).body)).toEqual(["loan.created"]);
    const none = (await list(`?entity=loan&entityId=${loanId + 99}`)).body;
    expect(none).toMatchObject({ entries: [], total: 0 });
  });

  test("filters by Bangkok date range, both ends inclusive", async () => {
    const { list } = await seeded();

    // 12-02 23:30 Bangkok is still 12-02, though it is 16:30 UTC.
    expect(actions((await list("?from=2026-12-02&to=2026-12-02")).body)).toEqual(["payment.manual_recorded", "loan.created"]);
    expect(actions((await list("?from=2026-12-03")).body)).toEqual(["borrower.updated"]);
    expect(actions((await list("?to=2026-12-01")).body)).toEqual(["borrower.created"]);
    expect((await list("?from=2026-12-04")).body.total).toBe(0);
  });

  test("paginates server-side and reports the total across pages", async () => {
    const { list } = await seeded();

    const first = (await list("?pageSize=3")).body;
    const second = (await list("?pageSize=3&page=2")).body;
    const beyond = (await list("?pageSize=3&page=3")).body;

    expect(actions(first)).toEqual(["borrower.updated", "payment.manual_recorded", "loan.created"]);
    expect(first).toMatchObject({ total: 4, page: 1, pageSize: 3 });
    expect(actions(second)).toEqual(["borrower.created"]);
    expect(second).toMatchObject({ total: 4, page: 2 });
    expect(beyond).toMatchObject({ entries: [], total: 4, page: 3 });
  });

  test("rejects malformed filters", async () => {
    const { list } = await seeded();

    for (const query of ["?from=2026-02-30", "?to=yesterday", "?action=loan.deleted", "?entity=payment", "?page=0", "?pageSize=101"]) {
      expect((await list(query)).status).toBe(422);
    }
  });

  test("is read-only: there is no way to change or delete an entry", async () => {
    const { list, request, admin } = await seeded();
    const before = (await list()).body;
    const id = before.entries[0].id;

    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      for (const path of ["/api/admin/audit", `/api/admin/audit/${id}`]) {
        const res = await request(path, { method, cookie: admin.cookie, json: { action: "loan.created" } });
        expect(res.status).toBe(404);
      }
    }
    expect((await list()).body).toEqual(before);
  });

  test("a borrower gets 403 and a signed-out request 401", async () => {
    const { list, request, borrower } = await seeded();

    const res = await list("", borrower.cookie);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "forbidden" });
    expect((await request("/api/admin/audit")).status).toBe(401);
  });
});

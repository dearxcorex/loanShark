import { describe, expect, test } from "bun:test";
import { listAuditEntries } from "../audit/audit";
import { ADMIN, setupApp } from "../test-support";

const BORROWER = { role: "borrower", name: "สมชาย ใจดี", phone: "0822222222", password: "borrower-pass" } as const;

/** Signs in as admin with one active borrower in the database. */
async function withBorrower() {
  const ctx = await setupApp();
  const { user: admin, cookie } = await ctx.signIn(ADMIN);
  const { user: borrower } = await ctx.signIn(BORROWER);
  const newLoan = (overrides: object = {}) => ({
    borrowerId: borrower.id,
    principalSatang: 1_000_000,
    interestBp: 0,
    interestPeriod: "month",
    frequency: "monthly",
    installmentCount: 3,
    startDate: "2026-12-01",
    ...overrides,
  });
  const createLoan = (overrides: object = {}) =>
    ctx.request("/api/admin/loans", { method: "POST", cookie, json: newLoan(overrides) });
  return { ...ctx, admin, cookie, borrower, newLoan, createLoan };
}

describe("create loan", () => {
  test("creates an active loan with its unpaid schedule and frozen interest", async () => {
    const { createLoan, borrower } = await withBorrower();

    const res = await createLoan({ interestBp: 200, note: "ซื้อรถมอเตอร์ไซค์" });

    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({
      borrower: { id: borrower.id, name: BORROWER.name },
      principalSatang: 1_000_000,
      interestBp: 200,
      interestPeriod: "month",
      totalInterestSatang: 60_000,
      totalSatang: 1_060_000,
      frequency: "monthly",
      installmentCount: 3,
      startDate: "2026-12-01",
      status: "active",
      note: "ซื้อรถมอเตอร์ไซค์",
      installments: [
        { seq: 1, dueDate: "2027-01-01", amountSatang: 353_300, paidSatang: 0, status: "unpaid" },
        { seq: 2, dueDate: "2027-02-01", amountSatang: 353_300, paidSatang: 0, status: "unpaid" },
        { seq: 3, dueDate: "2027-03-01", amountSatang: 353_400, paidSatang: 0, status: "unpaid" },
      ],
    });
  });
});

describe("validation", () => {
  test("principal must be positive whole satang, and there must be at least one instalment", async () => {
    const { createLoan } = await withBorrower();
    const error = async (overrides: object) => {
      const res = await createLoan(overrides);
      expect(res.status).toBe(422);
      return ((await res.json()) as { error: string }).error;
    };

    expect(await error({ principalSatang: 0 })).toBe("invalid_principal");
    expect(await error({ principalSatang: -500 })).toBe("invalid_principal");
    expect(await error({ principalSatang: 10.5 })).toBe("invalid_principal");
    expect(await error({ installmentCount: 0 })).toBe("invalid_installment_count");
    expect(await error({ interestBp: -1 })).toBe("invalid_interest");
    expect(await error({ startDate: "2026-02-30" })).toBe("invalid_start_date");
  });

  test("the borrower must exist, be a borrower, and be active", async () => {
    const { createLoan, request, cookie, borrower, admin } = await withBorrower();

    const unknown = await createLoan({ borrowerId: 9999 });
    expect(unknown.status).toBe(422);
    expect(await unknown.json()).toEqual({ error: "borrower_not_found" });

    expect(await (await createLoan({ borrowerId: admin.id })).json()).toEqual({ error: "borrower_not_found" });

    await request(`/api/admin/borrowers/${borrower.id}/deactivate`, { method: "POST", cookie });
    const inactive = await createLoan();
    expect(inactive.status).toBe(422);
    expect(await inactive.json()).toEqual({ error: "borrower_inactive" });
  });

  test("a rejected loan writes nothing: no loan, no instalments, no audit entry", async () => {
    const { createLoan, request, cookie, db } = await withBorrower();

    await createLoan({ borrowerId: 9999 });
    await createLoan({ installmentCount: 0 });

    expect(await (await request("/api/admin/loans", { cookie })).json()).toEqual([]);
    expect(listAuditEntries(db, { entity: "loan" })).toEqual([]);
  });
});

describe("audit log", () => {
  test("creating a loan records who created it and the frozen terms", async () => {
    const { createLoan, db, admin, borrower } = await withBorrower();

    const loan = (await (await createLoan({ interestBp: 150, interestPeriod: "year" })).json()) as { id: number };

    const entries = listAuditEntries(db, { entity: "loan", entityId: loan.id });
    expect(entries).toEqual([
      expect.objectContaining({
        actorId: admin.id,
        action: "loan.created",
        data: expect.objectContaining({ borrowerId: borrower.id, principalSatang: 1_000_000, interestBp: 150, interestPeriod: "year" }),
      }),
    ]);
  });
});

describe("list and detail", () => {
  test("lists loans newest first, filtered by borrower and by status", async () => {
    const { createLoan, request, cookie, signIn, advance } = await withBorrower();
    const { user: other } = await signIn({ role: "borrower", name: "มานี มีนา", phone: "0833333333", password: "other-pass-1" });
    await createLoan({ principalSatang: 100_000 });
    advance(1_000);
    await createLoan({ principalSatang: 200_000, borrowerId: other.id });
    const principals = async (query = "") => {
      const res = await request(`/api/admin/loans${query}`, { cookie });
      expect(res.status).toBe(200);
      return ((await res.json()) as { principalSatang: number }[]).map((l) => l.principalSatang);
    };

    expect(await principals()).toEqual([200_000, 100_000]);
    expect(await principals(`?borrowerId=${other.id}`)).toEqual([200_000]);
    expect(await principals("?status=active")).toEqual([200_000, 100_000]);
    expect(await principals("?status=settled")).toEqual([]);
  });

  test("with no status filter, the list includes closed loans too", async () => {
    const { createLoan, request, cookie } = await withBorrower();
    const active = (await (await createLoan({ principalSatang: 100_000 })).json()) as { id: number };
    const cancelled = (await (await createLoan({ principalSatang: 200_000 })).json()) as { id: number };
    const cancel = await request(`/api/admin/loans/${cancelled.id}/cancel`, { method: "POST", cookie, json: { reason: "ทดสอบ" } });
    expect(cancel.status).toBe(200);

    const res = await request("/api/admin/loans", { cookie });
    const list = (await res.json()) as { id: number; status: string }[];
    expect(list.map((l) => [l.id, l.status])).toEqual([
      [cancelled.id, "cancelled"],
      [active.id, "active"],
    ]);
  });

  test("the list shows each loan's borrower and total but not its schedule", async () => {
    const { createLoan, request, cookie } = await withBorrower();
    await createLoan();

    const [loan] = (await (await request("/api/admin/loans", { cookie })).json()) as Record<string, unknown>[];

    expect(loan).toMatchObject({ borrower: { name: BORROWER.name }, totalSatang: 1_000_000, status: "active" });
    expect(loan).not.toHaveProperty("installments");
  });

  test("an unknown loan is 404", async () => {
    const { request, cookie } = await withBorrower();

    expect((await request("/api/admin/loans/9999", { cookie })).status).toBe(404);
  });
});

describe("access control", () => {
  test("a borrower cannot list, read or create loans", async () => {
    const { createLoan, request, sessionCookie, newLoan } = await withBorrower();
    const loan = (await (await createLoan()).json()) as { id: number };
    const cookie = await sessionCookie(BORROWER.phone, BORROWER.password);

    const calls = [
      request("/api/admin/loans", { cookie }),
      request(`/api/admin/loans/${loan.id}`, { cookie }),
      request("/api/admin/loans", { method: "POST", cookie, json: newLoan() }),
    ];

    for (const res of await Promise.all(calls)) expect(res.status).toBe(403);
  });

  test("signed out is 401", async () => {
    const { request } = await setupApp();

    expect((await request("/api/admin/loans")).status).toBe(401);
  });
});

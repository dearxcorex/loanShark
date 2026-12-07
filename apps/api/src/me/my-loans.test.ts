import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { installments, loans } from "../db/schema";
import { ADMIN, setupApp } from "../test-support";

const ALICE = { role: "borrower", name: "สมชาย ใจดี", phone: "0822222222", password: "alice-pass-1" } as const;
const BOB = { role: "borrower", name: "มานี มีนา", phone: "0833333333", password: "bob-pass-12" } as const;

/** Admin plus two signed-in borrowers. The clock starts at 2026-12-01 09:00 Bangkok. */
async function setup() {
  const ctx = await setupApp();
  const admin = await ctx.signIn(ADMIN);
  const alice = await ctx.signIn(ALICE);
  const bob = await ctx.signIn(BOB);

  /** Creates a loan through the admin API: 3 monthly instalments of 1,000 baht, no interest. */
  const createLoan = async (borrowerId: number, overrides: object = {}) => {
    const res = await ctx.request("/api/admin/loans", {
      method: "POST",
      cookie: admin.cookie,
      json: {
        borrowerId,
        principalSatang: 300_000,
        interestBp: 0,
        interestPeriod: "month",
        frequency: "monthly",
        installmentCount: 3,
        startDate: "2026-11-02",
        ...overrides,
      },
    });
    expect(res.status).toBe(201);
    return (await res.json()) as { id: number; installments: { id: number }[] };
  };

  const get = async (path: string, cookie: string) => {
    const res = await ctx.request(path, { cookie });
    return { status: res.status, body: (await res.json()) as any };
  };

  // Payments and lifecycle actions arrive in later tickets; until then tests set the state directly.
  const setPaid = (installmentId: number, paidSatang: number, status: "partial" | "paid") =>
    ctx.db.update(installments).set({ paidSatang, status }).where(eq(installments.id, installmentId)).run();
  const setLoanStatus = (loanId: number, status: "settled" | "written_off" | "cancelled") =>
    ctx.db.update(loans).set({ status }).where(eq(loans.id, loanId)).run();

  return { ...ctx, admin, alice, bob, createLoan, get, setPaid, setLoanStatus };
}

describe("borrower home", () => {
  test("lists the borrower's active loan with its next instalment and an alert when due within 3 days", async () => {
    const { alice, createLoan, get } = await setup();
    const loan = await createLoan(alice.user.id);

    const { status, body } = await get("/api/me/loans", alice.cookie);

    expect(status).toBe(200);
    expect(body.alert).toEqual({
      loanId: loan.id,
      installmentId: loan.installments[0]?.id,
      seq: 1,
      dueDate: "2026-12-02",
      kind: "due_soon",
      days: 1,
      owedSatang: 100_000,
    });
    expect(body.history).toEqual([]);
    expect(body.active).toEqual([
      expect.objectContaining({
        id: loan.id,
        status: "active",
        totalSatang: 300_000,
        paidSatang: 0,
        remainingSatang: 300_000,
        nextInstallment: expect.objectContaining({ seq: 1, dueDate: "2026-12-02", owedSatang: 100_000 }),
        alert: expect.objectContaining({ kind: "due_soon", days: 1 }),
      }),
    ]);
  });
});

describe("alerts are worked out at request time", () => {
  test("the banner moves from due soon to due today to overdue as the clock moves, with the amount still owed", async () => {
    const { alice, createLoan, get, advance, setPaid } = await setup();
    const loan = await createLoan(alice.user.id);
    setPaid(loan.installments[0]!.id, 25_000, "partial");
    const alert = async () => (await get("/api/me/loans", alice.cookie)).body.alert;

    expect(await alert()).toMatchObject({ kind: "due_soon", days: 1, owedSatang: 75_000 });
    advance(24 * 3600_000);
    expect(await alert()).toMatchObject({ kind: "due_today", days: 0, owedSatang: 75_000 });
    advance(3 * 24 * 3600_000);
    expect(await alert()).toMatchObject({ kind: "overdue", days: 3, owedSatang: 75_000 });
  });

  test("no alert when the next instalment is more than 3 days away", async () => {
    const { alice, createLoan, get } = await setup();
    await createLoan(alice.user.id, { startDate: "2026-11-10" });

    const { body } = await get("/api/me/loans", alice.cookie);

    expect(body.alert).toBeNull();
    expect(body.active[0].nextInstallment).toMatchObject({ dueDate: "2026-12-10" });
  });

  test("across several loans the banner shows the most urgent instalment", async () => {
    const { alice, createLoan, get } = await setup();
    await createLoan(alice.user.id); // due 2026-12-02
    const overdue = await createLoan(alice.user.id, { startDate: "2026-10-28" }); // due 2026-11-28

    const { body } = await get("/api/me/loans", alice.cookie);

    expect(body.alert).toMatchObject({ loanId: overdue.id, kind: "overdue", days: 3 });
  });

  test("paid instalments are skipped: the next instalment and alert move to the first one still owed", async () => {
    const { alice, createLoan, get, setPaid } = await setup();
    const loan = await createLoan(alice.user.id, { startDate: "2026-10-28" });
    setPaid(loan.installments[0]!.id, 100_000, "paid");

    const { body } = await get("/api/me/loans", alice.cookie);

    expect(body.alert).toBeNull();
    expect(body.active[0]).toMatchObject({
      paidSatang: 100_000,
      remainingSatang: 200_000,
      nextInstallment: { seq: 2, dueDate: "2026-12-28" },
    });
  });
});

describe("paying several instalments at once", () => {
  test("an active loan lists what paying the next 1, 2, … open instalments would cost", async () => {
    const { alice, createLoan, get, setPaid } = await setup();
    const loan = await createLoan(alice.user.id);
    setPaid(loan.installments[0]!.id, 25_000, "partial");

    const { body } = await get("/api/me/loans", alice.cookie);

    expect(body.active[0].payOptions).toEqual([
      { count: 1, throughSeq: 1, amountSatang: 75_000 },
      { count: 2, throughSeq: 2, amountSatang: 175_000 },
      { count: 3, throughSeq: 3, amountSatang: 275_000 },
    ]);
  });
});

describe("history", () => {
  test("settled, written-off and cancelled loans are history, without alerts, even if instalments are past due", async () => {
    const { alice, createLoan, get, setLoanStatus } = await setup();
    const live = await createLoan(alice.user.id);
    for (const status of ["settled", "written_off", "cancelled"] as const) {
      setLoanStatus((await createLoan(alice.user.id, { startDate: "2026-09-01" })).id, status);
    }

    const { body } = await get("/api/me/loans", alice.cookie);

    expect(body.active.map((l: { id: number }) => l.id)).toEqual([live.id]);
    expect(body.history.map((l: { status: string }) => l.status).sort()).toEqual(["cancelled", "settled", "written_off"]);
    for (const loan of body.history) expect(loan).toMatchObject({ alert: null, nextInstallment: null, payOptions: [] });
    expect(body.alert).toMatchObject({ loanId: live.id });
  });
});

describe("loan detail", () => {
  test("shows the schedule with each instalment's due state", async () => {
    const { alice, createLoan, get, setPaid } = await setup();
    const loan = await createLoan(alice.user.id, { startDate: "2026-10-28" });
    setPaid(loan.installments[0]!.id, 40_000, "partial");

    const { status, body } = await get(`/api/me/loans/${loan.id}`, alice.cookie);

    expect(status).toBe(200);
    expect(body).not.toHaveProperty("note");
    expect(body.alert).toMatchObject({ kind: "overdue", days: 3, owedSatang: 60_000 });
    expect(body.installments).toEqual([
      expect.objectContaining({ seq: 1, status: "partial", paidSatang: 40_000, due: { kind: "overdue", days: 3, owedSatang: 60_000 } }),
      expect.objectContaining({ seq: 2, status: "unpaid", due: { kind: "upcoming", days: 27, owedSatang: 100_000 } }),
      expect.objectContaining({ seq: 3, status: "unpaid", due: { kind: "upcoming", days: 58, owedSatang: 100_000 } }),
    ]);
  });

  test("a history loan's schedule has no due states", async () => {
    const { alice, createLoan, get, setLoanStatus } = await setup();
    const loan = await createLoan(alice.user.id, { startDate: "2026-09-01" });
    setLoanStatus(loan.id, "written_off");

    const { body } = await get(`/api/me/loans/${loan.id}`, alice.cookie);

    expect(body.alert).toBeNull();
    for (const row of body.installments) expect(row.due).toBeNull();
  });

  test("a written-off loan still reports what was never paid", async () => {
    const { alice, createLoan, get, setLoanStatus, setPaid } = await setup();
    const loan = await createLoan(alice.user.id, { startDate: "2026-09-01" });
    setPaid(loan.installments[0]!.id, 100_000, "paid");
    setLoanStatus(loan.id, "written_off");

    const { body } = await get(`/api/me/loans/${loan.id}`, alice.cookie);

    expect(body).toMatchObject({ paidSatang: 100_000, remainingSatang: 200_000, nextInstallment: null });
  });
});

describe("authorization", () => {
  test("a borrower sees only their own loans", async () => {
    const { alice, bob, createLoan, get } = await setup();
    const alicesLoan = await createLoan(alice.user.id);
    await createLoan(bob.user.id);

    const { body } = await get("/api/me/loans", alice.cookie);

    expect(body.active.map((l: { id: number }) => l.id)).toEqual([alicesLoan.id]);
  });

  test("borrower A cannot fetch borrower B's loan or its instalments by id: 404, same as a missing loan", async () => {
    const { alice, bob, createLoan, get } = await setup();
    const bobsLoan = await createLoan(bob.user.id);

    expect(await get(`/api/me/loans/${bobsLoan.id}`, alice.cookie)).toEqual({ status: 404, body: { error: "not_found" } });
    expect((await get("/api/me/loans/9999", alice.cookie)).status).toBe(404);
    expect((await get(`/api/me/loans/${bobsLoan.id}`, bob.cookie)).status).toBe(200);
  });

  test("a borrower cannot reach admin endpoints", async () => {
    const { alice, bob, createLoan, request } = await setup();
    const loan = await createLoan(alice.user.id);

    const calls = [
      request("/api/admin/me", { cookie: alice.cookie }),
      request("/api/admin/loans", { cookie: alice.cookie }),
      request(`/api/admin/loans/${loan.id}`, { cookie: alice.cookie }),
      request("/api/admin/borrowers", { cookie: alice.cookie }),
      request(`/api/admin/borrowers/${bob.user.id}`, { cookie: alice.cookie }),
    ];
    for (const res of await Promise.all(calls)) expect(res.status).toBe(403);
  });

  test("the borrower endpoints are for borrowers only: admin 403, signed out 401", async () => {
    const { admin, alice, createLoan, request } = await setup();
    const loan = await createLoan(alice.user.id);

    expect((await request("/api/me/loans", { cookie: admin.cookie })).status).toBe(403);
    expect((await request(`/api/me/loans/${loan.id}`, { cookie: admin.cookie })).status).toBe(403);
    expect((await request("/api/me/loans")).status).toBe(401);
    expect((await request(`/api/me/loans/${loan.id}`)).status).toBe(401);
  });
});

describe("payment punctuality", () => {
  test("admin and borrower both see when each instalment was paid, how late, and the loan's on-time record", async () => {
    const { admin, alice, createLoan, get, request } = await setup();
    // Due 2026-11-02, 2026-12-02 and 2027-01-02; the clock is 2026-12-01.
    const loan = await createLoan(alice.user.id, { startDate: "2026-10-02" });
    const res = await request(`/api/admin/loans/${loan.id}/payments`, {
      method: "POST",
      cookie: admin.cookie,
      json: { amountSatang: 100_000, transferredAt: "2026-11-05T10:00:00+07:00" },
    });
    expect(res.status).toBe(201);

    const expected = {
      punctuality: { onTimeCount: 0, lateCount: 1, averageDaysLate: 3, maxDaysLate: 3, overdueCount: 0, maxOverdueDays: 0 },
      installments: [
        expect.objectContaining({ seq: 1, status: "paid", paidOn: "2026-11-05", daysLate: 3 }),
        expect.objectContaining({ seq: 2, status: "unpaid", paidOn: null, daysLate: null }),
        expect.objectContaining({ seq: 3, status: "unpaid", paidOn: null, daysLate: null }),
      ],
    };
    expect((await get(`/api/admin/loans/${loan.id}`, admin.cookie)).body).toMatchObject(expected);
    expect((await get(`/api/me/loans/${loan.id}`, alice.cookie)).body).toMatchObject(expected);
  });

  test("an unpaid instalment past its due date counts as overdue", async () => {
    const { alice, createLoan, get } = await setup();
    const loan = await createLoan(alice.user.id, { startDate: "2026-10-02" });

    const { body } = await get(`/api/me/loans/${loan.id}`, alice.cookie);

    expect(body.punctuality).toMatchObject({ onTimeCount: 0, lateCount: 0, overdueCount: 1, maxOverdueDays: 29 });
  });
});

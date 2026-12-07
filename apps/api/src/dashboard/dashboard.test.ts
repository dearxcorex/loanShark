import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { loans } from "../db/schema";
import { ALICE, BOB, png } from "../payments/slip-test-support";
import { ADMIN, setupApp } from "../test-support";
import { bangkokMonthRange } from "./dashboard";

/** No interest, so every instalment is principal / count. */
const loanTerms = (borrowerId: number, principalSatang: number, frequency: string, installmentCount: number, startDate: string) => ({
  borrowerId,
  principalSatang,
  interestBp: 0,
  interestPeriod: "month",
  frequency,
  installmentCount,
  startDate,
});

/**
 * The clock is 2026-12-01 09:00 Bangkok.
 * - Loan A (Alice): 3 × 1,000 baht monthly from 2026-09-15, due 10-15, 11-15, 12-15. 100 baht paid on 11-30 (last
 *   month) and 300 baht at 00:00 on 12-01 (this month): instalment 1 is part-paid, 1 and 2 are overdue.
 * - Loan B (Bob): 3 × 1,000 baht monthly from 2026-11-05: first due 12-05, in 4 days.
 * - Loan C (Bob): 3 × 300 baht weekly from 2026-11-24: due today, in 7 days (12-08), and 12-15 (outside the window).
 * - Loan D (Alice): 2 × 2,500 baht monthly from 2026-08-01, 200 baht paid this month, then written off. Overdue, but
 *   excluded from everything except money collected.
 * - Bob has a 500 baht slip waiting for review, which is not money collected.
 */
async function seeded() {
  const ctx = await setupApp();
  const admin = await ctx.signIn(ADMIN);
  const alice = await ctx.signIn(ALICE);
  const bob = await ctx.signIn(BOB);

  const createLoan = async (terms: object) => {
    const res = await ctx.request("/api/admin/loans", { method: "POST", cookie: admin.cookie, json: terms });
    expect(res.status).toBe(201);
    return ((await res.json()) as { id: number }).id;
  };
  const pay = async (loanId: number, amountSatang: number, transferredAt: string) => {
    const res = await ctx.request(`/api/admin/loans/${loanId}/payments`, {
      method: "POST",
      cookie: admin.cookie,
      json: { amountSatang, transferredAt },
    });
    expect(res.status).toBe(201);
  };

  const loanA = await createLoan(loanTerms(alice.user.id, 300_000, "monthly", 3, "2026-09-15"));
  const loanB = await createLoan(loanTerms(bob.user.id, 300_000, "monthly", 3, "2026-11-05"));
  const loanC = await createLoan(loanTerms(bob.user.id, 90_000, "weekly", 3, "2026-11-24"));
  const loanD = await createLoan(loanTerms(alice.user.id, 500_000, "monthly", 2, "2026-08-01"));

  await pay(loanA, 10_000, "2026-11-30T23:59:59+07:00");
  await pay(loanA, 30_000, "2026-12-01T00:00:00+07:00");
  await pay(loanD, 20_000, "2026-12-01T07:00:00+07:00");
  // Written off through the database until the lifecycle actions arrive (ticket 11).
  ctx.db.update(loans).set({ status: "written_off" }).where(eq(loans.id, loanD)).run();

  const form = new FormData();
  form.append("loanId", String(loanB));
  form.append("amountSatang", "50000");
  form.append("transferredAt", "2026-12-01T08:00:00+07:00");
  form.append("slip", png());
  const slip = await ctx.request("/api/me/payments", { method: "POST", cookie: bob.cookie, form });
  expect(slip.status).toBe(201);

  return { ...ctx, admin, alice, bob, loanA, loanB, loanC, loanD };
}

const getDashboard = async (ctx: Awaited<ReturnType<typeof setupApp>>, cookie?: string) => {
  const res = await ctx.request("/api/admin/dashboard", { cookie });
  return { status: res.status, body: (await res.json()) as any };
};

describe("admin dashboard", () => {
  test("totals: lent out and still owed count active loans only; collected is this Bangkok month's approved money", async () => {
    const ctx = await seeded();
    const { status, body } = await getDashboard(ctx, ctx.admin.cookie);

    expect(status).toBe(200);
    expect(body.today).toBe("2026-12-01");
    expect(body.totals).toEqual({
      // A + B + C; written-off D is not lent out any more.
      lentOutSatang: 690_000,
      // A: 3,000 − 400 paid; B: 3,000; C: 900. D's unpaid 4,800 is written off, not owed.
      stillOwedSatang: 650_000,
      // 300 on A (12-01 00:00) + 200 on D. Not the 100 on 11-30, not Bob's pending slip.
      collectedThisMonthSatang: 50_000,
      // A's instalment 1 (1,000 − 400) and instalment 2.
      overdueSatang: 160_000,
    });
  });

  test("overdue lists one row per active loan with days late from the oldest instalment and the total owed", async () => {
    const ctx = await seeded();
    const { body } = await getDashboard(ctx, ctx.admin.cookie);

    expect(body.overdue).toEqual([
      {
        loanId: ctx.loanA,
        borrower: { id: ctx.alice.user.id, name: ALICE.name },
        daysLate: 47,
        overdueCount: 2,
        owedSatang: 160_000,
        oldestDueDate: "2026-10-15",
      },
    ]);
  });

  test("due soon lists instalments due today through 7 days ahead, soonest first", async () => {
    const ctx = await seeded();
    const { body } = await getDashboard(ctx, ctx.admin.cookie);

    expect(body.dueWindowDays).toBe(7);
    expect(body.dueSoon.map((d: any) => [d.loanId, d.seq, d.dueDate, d.days, d.owedSatang])).toEqual([
      [ctx.loanC, 1, "2026-12-01", 0, 30_000],
      [ctx.loanB, 1, "2026-12-05", 4, 100_000],
      [ctx.loanC, 2, "2026-12-08", 7, 30_000],
    ]);
    expect(body.dueSoon[0]).toMatchObject({ borrower: { id: ctx.bob.user.id, name: BOB.name }, installmentCount: 3 });
  });

  test("a part-paid instalment coming due shows only what is still owed", async () => {
    const ctx = await seeded();
    await ctx.request(`/api/admin/loans/${ctx.loanC}/payments`, {
      method: "POST",
      cookie: ctx.admin.cookie,
      json: { amountSatang: 10_000, transferredAt: "2026-12-01T08:45:00+07:00" },
    });
    const { body } = await getDashboard(ctx, ctx.admin.cookie);

    expect(body.dueSoon[0]).toMatchObject({ loanId: ctx.loanC, seq: 1, owedSatang: 20_000 });
    expect(body.totals.stillOwedSatang).toBe(640_000);
    expect(body.totals.collectedThisMonthSatang).toBe(60_000);
  });

  test("pending slips: the count and the oldest few, linking to their loans", async () => {
    const ctx = await seeded();
    const { body } = await getDashboard(ctx, ctx.admin.cookie);

    expect(body.pendingSlips).toEqual({
      count: 1,
      oldest: [
        {
          id: expect.any(Number),
          amountSatang: 50_000,
          createdAt: "2026-12-01T02:00:00.000Z",
          loanId: ctx.loanB,
          borrower: { id: ctx.bob.user.id, name: BOB.name },
        },
      ],
    });
  });

  test("as days pass, a due-soon instalment becomes overdue", async () => {
    const ctx = await seeded();
    ctx.advance(5 * 86_400_000); // 2026-12-06
    const { body } = await getDashboard(ctx, ctx.admin.cookie);

    expect(body.overdue.map((o: any) => [o.loanId, o.daysLate, o.owedSatang])).toEqual([
      [ctx.loanA, 52, 160_000],
      [ctx.loanC, 5, 30_000],
      [ctx.loanB, 1, 100_000],
    ]);
    expect(body.totals.overdueSatang).toBe(290_000);
  });

  test("with nothing lent everything is zero and every list is empty", async () => {
    const ctx = await setupApp();
    const admin = await ctx.signIn(ADMIN);
    const { status, body } = await getDashboard(ctx, admin.cookie);

    expect(status).toBe(200);
    expect(body.totals).toEqual({ lentOutSatang: 0, stillOwedSatang: 0, collectedThisMonthSatang: 0, overdueSatang: 0 });
    expect(body.pendingSlips).toEqual({ count: 0, oldest: [] });
    expect(body.overdue).toEqual([]);
    expect(body.dueSoon).toEqual([]);
  });

  test("a borrower gets 403 and a signed-out request 401", async () => {
    const ctx = await setupApp();
    const borrower = await ctx.signIn(ALICE);
    expect((await getDashboard(ctx, borrower.cookie)).status).toBe(403);
    expect((await getDashboard(ctx)).status).toBe(401);
  });
});

describe("bangkokMonthRange", () => {
  test("is the Bangkok calendar month, even when UTC is still in the previous one", () => {
    // 2026-12-01 03:00 Bangkok is 2026-11-30 20:00 UTC.
    const { startMs, endMs } = bangkokMonthRange(Date.parse("2026-12-01T03:00:00+07:00"));
    expect(new Date(startMs).toISOString()).toBe("2026-11-30T17:00:00.000Z");
    expect(new Date(endMs).toISOString()).toBe("2026-12-31T17:00:00.000Z");
  });
});

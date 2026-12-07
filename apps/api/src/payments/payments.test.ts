import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { listAuditEntries } from "../audit/audit";
import { loans, payments } from "../db/schema";
import { applyPayment } from "./payments";
import { ADMIN, setupApp } from "../test-support";

const BORROWER = { role: "borrower", name: "สมชาย ใจดี", phone: "0822222222", password: "borrower-pass" } as const;

type Installment = { id: number; seq: number; amountSatang: number; paidSatang: number; status: string };
type PaymentView = {
  id: number;
  amountSatang: number;
  overpaidSatang: number;
  source: string;
  status: string;
  note: string | null;
  transferredAt: string;
  recordedBy: { id: number; name: string };
  allocations: { installmentId: number; seq: number; amountSatang: number }[];
};
type LoanView = {
  id: number;
  status: string;
  paidSatang: number;
  remainingSatang: number;
  overpaidSatang: number;
  installments: Installment[];
  payments: PaymentView[];
};

/**
 * Admin signed in, with one active loan of 10,000 baht, no interest, in three monthly instalments:
 * 3,333 / 3,333 / 3,334 baht.
 */
async function withLoan() {
  const ctx = await setupApp();
  const { user: admin, cookie } = await ctx.signIn(ADMIN);
  const { user: borrower } = await ctx.signIn(BORROWER);
  const created = await ctx.request("/api/admin/loans", {
    method: "POST",
    cookie,
    json: {
      borrowerId: borrower.id,
      principalSatang: 1_000_000,
      interestBp: 0,
      interestPeriod: "month",
      frequency: "monthly",
      installmentCount: 3,
      startDate: "2026-12-01",
    },
  });
  const loanId = ((await created.json()) as { id: number }).id;

  const pay = (json: object, as = cookie, id = loanId) =>
    ctx.request(`/api/admin/loans/${id}/payments`, {
      method: "POST",
      cookie: as,
      json: { transferredAt: "2026-12-01T08:30:00+07:00", ...json },
    });
  const loan = async () => (await (await ctx.request(`/api/admin/loans/${loanId}`, { cookie })).json()) as LoanView;
  const paid = async () => (await loan()).installments.map((i) => [i.paidSatang, i.status]);

  return { ...ctx, admin, borrower, cookie, loanId, pay, loan, paid };
}

describe("record a manual payment", () => {
  test("an exact payment pays the first instalment and is approved straight away", async () => {
    const { pay, paid, admin } = await withLoan();

    const res = await pay({ amountSatang: 333_300, note: "เงินสด" });

    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({
      payment: {
        amountSatang: 333_300,
        overpaidSatang: 0,
        source: "manual",
        status: "approved",
        note: "เงินสด",
        transferredAt: "2026-12-01T01:30:00.000Z",
        recordedBy: { id: admin.id, name: ADMIN.name },
        allocations: [{ seq: 1, amountSatang: 333_300 }],
      },
      loan: { status: "active", paidSatang: 333_300, remainingSatang: 666_700 },
    });
    expect(await paid()).toEqual([
      [333_300, "paid"],
      [0, "unpaid"],
      [0, "unpaid"],
    ]);
  });

  test("a partial payment leaves the oldest instalment partial, the next one tops it up and spills over", async () => {
    const { pay, paid } = await withLoan();

    await pay({ amountSatang: 100_000 });
    expect(await paid()).toEqual([
      [100_000, "partial"],
      [0, "unpaid"],
      [0, "unpaid"],
    ]);

    await pay({ amountSatang: 400_000 });
    expect(await paid()).toEqual([
      [333_300, "paid"],
      [166_700, "partial"],
      [0, "unpaid"],
    ]);
  });

  test("paying everything settles the loan", async () => {
    const { pay, loan } = await withLoan();

    await pay({ amountSatang: 600_000 });
    expect((await loan()).status).toBe("active");

    const res = await pay({ amountSatang: 400_000 });

    expect(await res.json()).toMatchObject({ loan: { status: "settled", remainingSatang: 0, overpaidSatang: 0 } });
    expect((await loan()).installments.every((i) => i.status === "paid")).toBe(true);
  });

  test("money beyond the last instalment is kept as overpayment on the payment, and the loan settles", async () => {
    const { pay, loan } = await withLoan();

    const res = await pay({ amountSatang: 1_012_345 });

    expect(await res.json()).toMatchObject({ payment: { amountSatang: 1_012_345, overpaidSatang: 12_345 } });
    expect(await loan()).toMatchObject({ status: "settled", paidSatang: 1_000_000, overpaidSatang: 12_345 });
  });

  test("allocations add up to the amount applied, and the loan's history lists every payment newest first", async () => {
    const { pay, loan, advance } = await withLoan();

    await pay({ amountSatang: 100_000 });
    advance(60_000);
    await pay({ amountSatang: 900_100 });

    const { payments, installments } = await loan();
    expect(payments.map((p) => p.amountSatang)).toEqual([900_100, 100_000]);
    expect(payments[0]!.allocations.map((a) => [a.seq, a.amountSatang])).toEqual([
      [1, 233_300],
      [2, 333_300],
      [3, 333_400],
    ]);
    for (const p of payments) {
      expect(p.allocations.reduce((sum, a) => sum + a.amountSatang, 0) + p.overpaidSatang).toBe(p.amountSatang);
    }
    const allocated = payments.flatMap((p) => p.allocations).reduce((sum, a) => sum + a.amountSatang, 0);
    expect(allocated).toBe(installments.reduce((sum, i) => sum + i.paidSatang, 0));
    expect(payments[0]!.overpaidSatang).toBe(100);
  });

  test("writes a 'manual payment recorded' audit entry with the allocation", async () => {
    const { pay, db, admin, loanId } = await withLoan();

    const { payment } = (await (await pay({ amountSatang: 400_000 })).json()) as { payment: PaymentView };

    expect(listAuditEntries(db, { entity: "loan", entityId: loanId })[0]).toMatchObject({
      actorId: admin.id,
      action: "payment.manual_recorded",
      data: {
        paymentId: payment.id,
        amountSatang: 400_000,
        overpaidSatang: 0,
        allocations: [
          { seq: 1, amountSatang: 333_300 },
          { seq: 2, amountSatang: 66_700 },
        ],
        settled: false,
      },
    });
  });
});

describe("validation", () => {
  test("amount must be positive whole satang within the limit", async () => {
    const { pay, paid } = await withLoan();

    for (const amountSatang of [0, -100, 10.5, 100_000_000_01]) {
      const res = await pay({ amountSatang });
      expect(res.status).toBe(422);
      expect(await res.json()).toEqual({ error: "invalid_amount" });
    }
    expect((await paid()).every(([amount]) => amount === 0)).toBe(true);
  });

  test("transfer time must be a real time and not in the future", async () => {
    const { pay } = await withLoan();

    for (const transferredAt of ["yesterday", "2026-12-01T09:06:00+07:00"]) {
      const res = await pay({ amountSatang: 100_000, transferredAt });
      expect(res.status).toBe(422);
      expect(await res.json()).toEqual({ error: "invalid_transferred_at" });
    }
    expect((await pay({ amountSatang: 100_000, transferredAt: "2026-12-01T09:00:00+07:00" })).status).toBe(201);
  });

  test("only active loans take payments; a rejected payment writes nothing", async () => {
    const { pay, loan, db, loanId } = await withLoan();
    await pay({ amountSatang: 1_000_000 });
    const before = listAuditEntries(db, { entity: "loan", entityId: loanId }).length;

    const res = await pay({ amountSatang: 5_000 });

    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "loan_not_active" });
    expect((await loan()).payments).toHaveLength(1);
    expect(listAuditEntries(db, { entity: "loan", entityId: loanId })).toHaveLength(before);
  });

  test("an unknown loan is 404", async () => {
    const { pay, cookie } = await withLoan();

    expect((await pay({ amountSatang: 100_000 }, cookie, 9999)).status).toBe(404);
  });
});

describe("access control", () => {
  test("a borrower cannot record a payment; signed out is 401", async () => {
    const { pay, sessionCookie, paid } = await withLoan();
    const borrowerCookie = await sessionCookie(BORROWER.phone, BORROWER.password);

    expect((await pay({ amountSatang: 100_000 }, borrowerCookie)).status).toBe(403);
    expect((await pay({ amountSatang: 100_000 }, "")).status).toBe(401);
    expect((await paid()).every(([amount]) => amount === 0)).toBe(true);
  });

  test("the borrower sees the payment on their own loan", async () => {
    const { pay, sessionCookie, request, loanId } = await withLoan();
    await pay({ amountSatang: 333_300 });
    const borrowerCookie = await sessionCookie(BORROWER.phone, BORROWER.password);

    const mine = await (await request(`/api/me/loans/${loanId}`, { cookie: borrowerCookie })).json();

    expect(mine).toMatchObject({ paidSatang: 333_300, installments: [{ seq: 1, status: "paid" }, {}, {}] });
  });
});

describe("applyPayment (shared with slip approval)", () => {
  const insertPayment = (ctx: Awaited<ReturnType<typeof withLoan>>, status: "approved" | "pending") =>
    ctx.db
      .insert(payments)
      .values({
        loanId: ctx.loanId,
        submittedBy: ctx.borrower.id,
        amountSatang: 1_000_000,
        transferredAt: new Date(),
        status,
        // Approval always stamps the review time (`applyPayment` settles the loan at that instant).
        reviewedAt: status === "approved" ? new Date() : null,
        source: "slip",
        createdAt: new Date(),
      })
      .returning()
      .get();

  test("refuses a payment that is not approved", async () => {
    const ctx = await withLoan();
    const pending = insertPayment(ctx, "pending");

    expect(() => ctx.db.transaction((tx) => applyPayment(tx, pending))).toThrow("not approved");
    expect((await ctx.paid()).every(([amount]) => amount === 0)).toBe(true);
  });

  test("a written-off loan paid in full keeps its status; only active loans settle", async () => {
    const ctx = await withLoan();
    ctx.db.update(loans).set({ status: "written_off" }).where(eq(loans.id, ctx.loanId)).run();
    const approved = insertPayment(ctx, "approved");

    const applied = ctx.db.transaction((tx) => applyPayment(tx, approved));

    expect(applied.settled).toBe(false);
    expect(await ctx.loan()).toMatchObject({ status: "written_off", remainingSatang: 0 });
  });
});

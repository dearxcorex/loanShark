import { describe, expect, test } from "bun:test";
import { listAuditEntries } from "../audit/audit";
import { setupSlips } from "../payments/slip-test-support";

type Installment = { id: number; seq: number; dueDate: string; amountSatang: number; paidSatang: number; status: string };
type LoanView = {
  id: number;
  status: string;
  closedAt: string | null;
  closedReason: string | null;
  totalSatang: number;
  scheduleTotalSatang: number;
  paidSatang: number;
  remainingSatang: number;
  installments: Installment[];
  payments: { id: number; amountSatang: number; source: string; status: string }[];
};

const PAID_AT = "2026-12-01T08:30:00+07:00";

/** Alice's active loan of 3 × 1,000 baht (due 2026-12-02, 2027-01-02, 2027-02-02), with helpers for every action. */
async function withLoan() {
  const ctx = await setupSlips();
  const cookie = ctx.admin.cookie;
  const loanId = ctx.aliceLoan;
  const post = (path: string, json: unknown, as = cookie) =>
    ctx.request(`/api/admin/loans/${loanId}${path}`, { method: "POST", cookie: as, json });

  const pay = (amountSatang: number) => post("/payments", { amountSatang, transferredAt: PAID_AT });
  const settle = (amountSatang: number, extra: object = {}) =>
    post("/settle", { amountSatang, transferredAt: PAID_AT, ...extra });
  const writeOff = (reason: string, as = cookie) => post("/write-off", { reason }, as);
  const cancel = (reason?: string) => post("/cancel", reason === undefined ? {} : { reason });
  const editSchedule = (installments: { id: number; dueDate: string; amountSatang: number }[]) =>
    ctx.request(`/api/admin/loans/${loanId}/installments`, { method: "PATCH", cookie, json: { installments } });
  const loan = async () => (await (await ctx.request(`/api/admin/loans/${loanId}`, { cookie })).json()) as LoanView;
  const audit = () => listAuditEntries(ctx.db, { entity: "loan", entityId: loanId });
  const errorOf = async (res: Response) => ({ status: res.status, body: await res.json() });

  return { ...ctx, loanId, pay, settle, writeOff, cancel, editSchedule, loan, audit, errorOf };
}

describe("settle early", () => {
  test("a discounted final amount is recorded as a payment, closes the rest of the schedule and settles the loan", async () => {
    const { pay, settle, loan, advance } = await withLoan();
    await pay(150_000);
    advance(1_000);

    const res = await settle(100_000, { note: "ลดให้ 500 บาท" });

    expect(res.status).toBe(200);
    const after = (await res.json()) as LoanView;
    expect(after).toMatchObject({ status: "settled", closedReason: "ลดให้ 500 บาท", paidSatang: 250_000, remainingSatang: 0 });
    expect(after.closedAt).not.toBeNull();
    expect(after.installments.map((i) => [i.paidSatang, i.status])).toEqual([
      [100_000, "paid"],
      [100_000, "paid"],
      [50_000, "closed"],
    ]);
    expect(after.payments[0]).toMatchObject({ amountSatang: 100_000, source: "settlement", status: "approved" });
    expect(await loan()).toEqual(after);
  });

  test("paying off the full remaining amount pays every instalment", async () => {
    const { settle } = await withLoan();

    const after = (await (await settle(300_000)).json()) as LoanView;

    expect(after.status).toBe("settled");
    expect(after.installments.every((i) => i.status === "paid")).toBe(true);
  });

  test("a zero final amount closes the schedule without recording a payment", async () => {
    const { settle } = await withLoan();

    const after = (await (await settle(0)).json()) as LoanView;

    expect(after.status).toBe("settled");
    expect(after.payments).toEqual([]);
    expect(after.installments.every((i) => i.status === "closed")).toBe(true);
  });

  test("the final amount cannot exceed what is still owed", async () => {
    const { settle, errorOf, loan } = await withLoan();

    expect(await errorOf(await settle(300_001))).toEqual({ status: 422, body: { error: "settlement_exceeds_remaining" } });
    expect(await errorOf(await settle(-1))).toEqual({ status: 422, body: { error: "invalid_amount" } });
    expect((await loan()).status).toBe("active");
  });

  test("writes an audit entry with the before and after state", async () => {
    const { settle, audit, admin } = await withLoan();
    await settle(250_000);

    expect(audit()[0]).toMatchObject({
      actorId: admin.user.id,
      action: "loan.settled",
      data: {
        before: { status: "active", remainingSatang: 300_000 },
        after: { status: "settled", remainingSatang: 0 },
        amountSatang: 250_000,
        discountSatang: 50_000,
        closedInstallments: [3],
      },
    });
  });
});

describe("write off", () => {
  test("marks the loan written off with its reason and keeps the unpaid schedule as the amount lost", async () => {
    const { pay, writeOff, audit } = await withLoan();
    await pay(100_000);

    const res = await writeOff("  ติดต่อไม่ได้  ");

    expect(res.status).toBe(200);
    const after = (await res.json()) as LoanView;
    expect(after).toMatchObject({ status: "written_off", closedReason: "ติดต่อไม่ได้", remainingSatang: 200_000 });
    expect(after.installments.map((i) => i.status)).toEqual(["paid", "unpaid", "unpaid"]);
    expect(audit()[0]).toMatchObject({
      action: "loan.written_off",
      data: {
        before: { status: "active", remainingSatang: 200_000 },
        after: { status: "written_off", reason: "ติดต่อไม่ได้", remainingSatang: 200_000 },
      },
    });
  });

  test("needs a reason", async () => {
    const { writeOff, errorOf } = await withLoan();

    expect(await errorOf(await writeOff("   "))).toEqual({ status: 422, body: { error: "reason_required" } });
  });
});

describe("cancel", () => {
  test("cancels a loan with no approved payments and closes its schedule; nothing is deleted", async () => {
    const { cancel, loan, audit, upload, alice, json } = await withLoan();
    // A pending or rejected slip is not an approved payment.
    expect((await json(await upload(alice.cookie))).status).toBe(201);

    const res = await cancel("สร้างผิด");

    expect(res.status).toBe(200);
    const after = await loan();
    expect(after).toMatchObject({ status: "cancelled", closedReason: "สร้างผิด", remainingSatang: 0 });
    expect(after.installments).toHaveLength(3);
    expect(after.installments.every((i) => i.status === "closed")).toBe(true);
    expect(after.payments).toHaveLength(1);
    expect(audit()[0]).toMatchObject({ action: "loan.cancelled", data: { before: { status: "active" }, after: { status: "cancelled" } } });
  });

  test("the reason is optional", async () => {
    const { cancel } = await withLoan();

    expect(((await (await cancel()).json()) as LoanView).closedReason).toBeNull();
  });

  test("is refused once any payment has been approved", async () => {
    const { pay, cancel, errorOf, loan } = await withLoan();
    await pay(1_00);

    expect(await errorOf(await cancel())).toEqual({ status: 422, body: { error: "loan_has_payments" } });
    expect((await loan()).status).toBe("active");
  });
});

describe("forbidden transitions", () => {
  const closers = {
    settle: (ctx: Awaited<ReturnType<typeof withLoan>>) => ctx.settle(0),
    writeOff: (ctx: Awaited<ReturnType<typeof withLoan>>) => ctx.writeOff("หนี้สูญ"),
    cancel: (ctx: Awaited<ReturnType<typeof withLoan>>) => ctx.cancel(),
    payInFull: (ctx: Awaited<ReturnType<typeof withLoan>>) => ctx.pay(300_000),
  };

  for (const [name, close] of Object.entries(closers)) {
    test(`after ${name}, no lifecycle action, schedule edit, manual payment or slip is accepted`, async () => {
      const ctx = await withLoan();
      expect((await close(ctx)).status).toBeLessThan(300);
      const before = await ctx.loan();
      const auditCount = ctx.audit().length;
      const third = before.installments[2]!;
      const notActive = { status: 422, body: { error: "loan_not_active" } };

      expect(await ctx.errorOf(await ctx.settle(0))).toEqual(notActive);
      expect(await ctx.errorOf(await ctx.writeOff("x"))).toEqual(notActive);
      expect(await ctx.errorOf(await ctx.cancel())).toEqual(notActive);
      expect(
        await ctx.errorOf(await ctx.editSchedule([{ id: third.id, dueDate: "2027-03-01", amountSatang: third.amountSatang }])),
      ).toEqual(notActive);
      expect(await ctx.errorOf(await ctx.pay(100))).toEqual(notActive);
      expect((await ctx.json(await ctx.upload(ctx.alice.cookie))).body).toEqual({ error: "loan_not_active" });

      expect(await ctx.loan()).toEqual(before);
      expect(ctx.audit()).toHaveLength(auditCount);
    });
  }

  test("lifecycle actions are admin-only and 404 for an unknown loan", async () => {
    const { writeOff, alice, request, admin } = await withLoan();

    expect((await writeOff("x", alice.cookie)).status).toBe(403);
    const missing = await request("/api/admin/loans/9999/write-off", { method: "POST", cookie: admin.cookie, json: { reason: "x" } });
    expect(missing.status).toBe(404);
  });
});

describe("edit schedule", () => {
  test("changes unpaid instalments, reports the new schedule total and audits before/after", async () => {
    const { loan, editSchedule, audit } = await withLoan();
    const [, second, third] = (await loan()).installments as [Installment, Installment, Installment];

    const res = await editSchedule([
      { id: second.id, dueDate: "2027-01-15", amountSatang: 120_000 },
      { id: third.id, dueDate: third.dueDate, amountSatang: third.amountSatang },
    ]);

    expect(res.status).toBe(200);
    const after = (await res.json()) as LoanView;
    expect(after.installments[1]).toMatchObject({ dueDate: "2027-01-15", amountSatang: 120_000, status: "unpaid" });
    expect(after).toMatchObject({ totalSatang: 300_000, scheduleTotalSatang: 320_000, remainingSatang: 320_000 });
    expect(audit()[0]).toMatchObject({
      action: "loan.schedule_edited",
      data: {
        totalBeforeSatang: 300_000,
        totalAfterSatang: 320_000,
        changes: [
          {
            seq: 2,
            before: { dueDate: "2027-01-02", amountSatang: 100_000 },
            after: { dueDate: "2027-01-15", amountSatang: 120_000 },
          },
        ],
      },
    });
  });

  test("a fully paid instalment's amount is locked; a part-paid one cannot go below what was paid", async () => {
    const { pay, loan, editSchedule, errorOf } = await withLoan();
    await pay(140_000);
    const [first, second] = (await loan()).installments as [Installment, Installment];

    expect(await errorOf(await editSchedule([{ id: first.id, dueDate: first.dueDate, amountSatang: 90_000 }]))).toEqual({
      status: 422,
      body: { error: "installment_locked" },
    });
    expect(await errorOf(await editSchedule([{ id: second.id, dueDate: second.dueDate, amountSatang: 39_999 }]))).toEqual({
      status: 422,
      body: { error: "amount_below_paid" },
    });
  });

  test("a fully paid instalment's due date can be corrected; it stays paid and the loan stays active", async () => {
    const { pay, loan, editSchedule } = await withLoan();
    await pay(100_000);
    const [first] = (await loan()).installments as [Installment];

    const res = await editSchedule([{ id: first.id, dueDate: "2026-12-10", amountSatang: 100_000 }]);

    expect(res.status).toBe(200);
    expect(await loan()).toMatchObject({
      status: "active",
      paidSatang: 100_000,
      installments: [{ id: first.id, dueDate: "2026-12-10", amountSatang: 100_000, paidSatang: 100_000, status: "paid" }, {}, {}],
    });
  });

  test("reducing every open instalment to what was paid settles the loan", async () => {
    const { pay, loan, editSchedule, audit } = await withLoan();
    await pay(240_000);
    const [, , third] = (await loan()).installments as [Installment, Installment, Installment];

    const after = (await (await editSchedule([{ id: third.id, dueDate: third.dueDate, amountSatang: 40_000 }])).json()) as LoanView;

    expect(after.status).toBe("settled");
    expect(after.closedAt).not.toBeNull();
    expect(audit().map((e) => e.action).slice(0, 2)).toEqual(expect.arrayContaining(["loan.settled", "loan.schedule_edited"]));
    expect(audit().find((e) => e.action === "loan.settled")?.data).toMatchObject({
      before: { remainingSatang: 60_000 },
      cause: "schedule_edited",
    });
  });

  test("an edit with no real changes writes no audit entry", async () => {
    const { loan, editSchedule, audit } = await withLoan();
    const [first] = (await loan()).installments as [Installment];
    const auditCount = audit().length;

    expect((await editSchedule([{ id: first.id, dueDate: first.dueDate, amountSatang: first.amountSatang }])).status).toBe(200);
    expect(audit()).toHaveLength(auditCount);
  });

  test("instalments of another loan are not found", async () => {
    const { editSchedule, request, admin, bobLoan, errorOf } = await withLoan();
    const bob = (await (await request(`/api/admin/loans/${bobLoan}`, { cookie: admin.cookie })).json()) as LoanView;

    expect(await errorOf(await editSchedule([{ id: bob.installments[0]!.id, dueDate: "2027-01-01", amountSatang: 1 }]))).toEqual({
      status: 422,
      body: { error: "installment_not_found" },
    });
  });
});

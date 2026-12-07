import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { listAuditEntries } from "../audit/audit";
import { installments, loans, payments } from "../db/schema";
import { setupSlips } from "./slip-test-support";

/** The slip setup plus helpers to review payments as the admin. */
async function setup() {
  const ctx = await setupSlips();
  const { request, json, admin } = ctx;

  /** Uploads a slip as Alice and returns its payment id. */
  const pendingSlip = async (fields: Parameters<typeof ctx.upload>[1] = {}) => {
    const res = await ctx.upload(ctx.alice.cookie, fields);
    expect(res.status).toBe(201);
    return ((await res.json()) as { id: number }).id;
  };
  const approve = (id: number, body: { amountSatang?: number } = {}, cookie = admin.cookie) =>
    request(`/api/admin/payments/${id}/approve`, { method: "POST", cookie, json: body });
  const reject = (id: number, reason: string, cookie = admin.cookie) =>
    request(`/api/admin/payments/${id}/reject`, { method: "POST", cookie, json: { reason } });
  const queue = async (cookie = admin.cookie) => json(await request("/api/admin/payments/pending", { cookie }));
  const schedule = (loanId: number) =>
    ctx.db.select().from(installments).where(eq(installments.loanId, loanId)).orderBy(installments.seq).all();

  return { ...ctx, pendingSlip, approve, reject, queue, schedule };
}

describe("review queue", () => {
  test("lists pending slips oldest first, with the borrower, loan, amount and transfer time", async () => {
    const { pendingSlip, queue, advance, alice, aliceLoan } = await setup();
    const first = await pendingSlip({ note: "งวดแรก" });
    advance(60_000);
    const second = await pendingSlip({ amountSatang: 50_000 });

    const { status, body } = await queue();

    expect(status).toBe(200);
    expect(body.map((p: { id: number }) => p.id)).toEqual([first, second]);
    expect(body[0]).toEqual({
      id: first,
      amountSatang: 100_000,
      transferredAt: "2026-12-01T01:30:00.000Z",
      note: "งวดแรก",
      createdAt: "2026-12-01T02:00:00.000Z",
      slipKind: "image",
      borrower: { id: alice.user.id, name: alice.user.name, phone: alice.user.phone },
      loan: expect.objectContaining({ id: aliceLoan, principalSatang: 300_000, status: "active" }),
    });
  });

  test("leaves out manual and already-reviewed payments, and gives a count for the navigation badge", async () => {
    const { pendingSlip, queue, reject, request, json, admin, bobLoan } = await setup();
    const rejected = await pendingSlip();
    expect((await reject(rejected, "ยอดไม่ตรง")).status).toBe(200);
    const waiting = await pendingSlip();
    await request(`/api/admin/loans/${bobLoan}/payments`, {
      method: "POST",
      cookie: admin.cookie,
      json: { amountSatang: 100_000, transferredAt: "2026-12-01T08:00:00+07:00" },
    });

    expect((await queue()).body.map((p: { id: number }) => p.id)).toEqual([waiting]);
    expect(await json(await request("/api/admin/payments/pending/count", { cookie: admin.cookie }))).toEqual({
      status: 200,
      body: { count: 1 },
    });
  });
});

describe("approve", () => {
  test("applies the payment to the instalments and marks it approved by the admin", async () => {
    const { pendingSlip, approve, json, schedule, db, admin, aliceLoan, advance } = await setup();
    const id = await pendingSlip({ amountSatang: 150_000 });
    advance(30_000);

    const { status, body } = await json(await approve(id));

    expect(status).toBe(200);
    expect(body).toEqual(
      expect.objectContaining({
        id,
        status: "approved",
        amountSatang: 150_000,
        originalAmountSatang: null,
        allocations: [
          expect.objectContaining({ seq: 1, amountSatang: 100_000 }),
          expect.objectContaining({ seq: 2, amountSatang: 50_000 }),
        ],
      }),
    );
    expect(schedule(aliceLoan).map((i) => [i.paidSatang, i.status])).toEqual([
      [100_000, "paid"],
      [50_000, "partial"],
      [0, "unpaid"],
    ]);
    const row = db.select().from(payments).where(eq(payments.id, id)).get()!;
    expect(row.reviewedBy).toBe(admin.user.id);
    expect(row.reviewedAt?.toISOString()).toBe("2026-12-01T02:00:30.000Z");
  });

  test("with a corrected amount, applies and stores the corrected amount and keeps the borrower's figure", async () => {
    const { pendingSlip, approve, json, schedule, aliceLoan, request, alice } = await setup();
    const id = await pendingSlip({ amountSatang: 100_000 });

    const { status, body } = await json(await approve(id, { amountSatang: 80_000 }));

    expect(status).toBe(200);
    expect(body).toEqual(expect.objectContaining({ amountSatang: 80_000, originalAmountSatang: 100_000 }));
    expect(schedule(aliceLoan)[0]).toEqual(expect.objectContaining({ paidSatang: 80_000, status: "partial" }));
    const mine = (await json(await request(`/api/me/payments/${id}`, { cookie: alice.cookie }))).body;
    expect(mine).toEqual(expect.objectContaining({ status: "approved", amountSatang: 80_000, originalAmountSatang: 100_000 }));
  });

  test("a corrected amount equal to the original is not recorded as a correction", async () => {
    const { pendingSlip, approve, json } = await setup();
    const id = await pendingSlip({ amountSatang: 100_000 });

    const { body } = await json(await approve(id, { amountSatang: 100_000 }));

    expect(body.originalAmountSatang).toBeNull();
  });

  test.each([0, -1, 10.5, 100_000_000_000])("rejects corrected amount %p and changes nothing", async (amountSatang) => {
    const { pendingSlip, approve, json, db } = await setup();
    const id = await pendingSlip();

    const { status, body } = await json(await approve(id, { amountSatang }));

    expect(status).toBe(422);
    expect(body).toEqual({ error: "invalid_amount" });
    expect(db.select().from(payments).where(eq(payments.id, id)).get()!.status).toBe("pending");
  });

  test("a slip on a loan that is no longer active cannot be approved, and stays pending", async () => {
    const { pendingSlip, approve, json, db, aliceLoan } = await setup();
    const id = await pendingSlip();
    db.update(loans).set({ status: "cancelled" }).where(eq(loans.id, aliceLoan)).run();

    expect(await json(await approve(id))).toEqual({ status: 422, body: { error: "loan_not_active" } });
    expect(db.select().from(payments).where(eq(payments.id, id)).get()!.status).toBe("pending");
  });

  test("paying the rest settles the loan", async () => {
    const { pendingSlip, approve, db, aliceLoan } = await setup();
    const id = await pendingSlip({ amountSatang: 300_000 });

    expect((await approve(id)).status).toBe(200);

    expect(db.select().from(loans).where(eq(loans.id, aliceLoan)).get()!.status).toBe("settled");
  });

  test("writes an audit entry with the original and corrected amounts and the allocation", async () => {
    const { pendingSlip, approve, db, admin, aliceLoan } = await setup();
    const id = await pendingSlip({ amountSatang: 100_000 });

    await approve(id, { amountSatang: 120_000 });

    const [entry] = listAuditEntries(db, { entity: "loan", entityId: aliceLoan });
    expect(entry).toEqual(
      expect.objectContaining({
        actorId: admin.user.id,
        action: "payment.approved",
        data: {
          paymentId: id,
          enteredAmountSatang: 100_000,
          amountSatang: 120_000,
          allocations: [
            { seq: 1, amountSatang: 100_000 },
            { seq: 2, amountSatang: 20_000 },
          ],
          overpaidSatang: 0,
          settled: false,
        },
      }),
    );
  });

  test("is all-or-nothing: if applying fails, the payment stays pending and nothing is written", async () => {
    const { pendingSlip, approve, db, schedule, aliceLoan } = await setup();
    const id = await pendingSlip();
    db.$client.exec(
      `CREATE TRIGGER fail_alloc BEFORE INSERT ON payment_allocations BEGIN SELECT RAISE(ABORT, 'boom'); END;`,
    );

    expect((await approve(id)).status).toBe(500);

    const row = db.select().from(payments).where(eq(payments.id, id)).get()!;
    expect([row.status, row.reviewedBy, row.amountSatang]).toEqual(["pending", null, 100_000]);
    expect(schedule(aliceLoan).every((i) => i.paidSatang === 0)).toBe(true);
    expect(listAuditEntries(db, { entity: "loan", entityId: aliceLoan }).map((e) => e.action)).toEqual(["loan.created"]);
  });
});

describe("reject", () => {
  test("marks the payment rejected with the reason and applies no money", async () => {
    const { pendingSlip, reject, json, schedule, db, admin, aliceLoan } = await setup();
    const id = await pendingSlip();

    const { status, body } = await json(await reject(id, "  ยอดในสลิปไม่ตรง  "));

    expect(status).toBe(200);
    expect(body).toEqual(expect.objectContaining({ id, status: "rejected", rejectReason: "ยอดในสลิปไม่ตรง", allocations: [] }));
    expect(schedule(aliceLoan).every((i) => i.paidSatang === 0 && i.status === "unpaid")).toBe(true);
    expect(db.select().from(payments).where(eq(payments.id, id)).get()!.reviewedBy).toBe(admin.user.id);
  });

  test.each(["", "   "])("requires a reason (%p)", async (reason) => {
    const { pendingSlip, reject, json, db } = await setup();
    const id = await pendingSlip();

    const { status, body } = await json(await reject(id, reason));

    expect(status).toBe(422);
    expect(body).toEqual({ error: "reason_required" });
    expect(db.select().from(payments).where(eq(payments.id, id)).get()!.status).toBe("pending");
  });

  test("writes an audit entry with the reason", async () => {
    const { pendingSlip, reject, db, admin, aliceLoan } = await setup();
    const id = await pendingSlip();

    await reject(id, "สลิปซ้ำกับรายการเดิม");

    const [entry] = listAuditEntries(db, { entity: "loan", entityId: aliceLoan });
    expect(entry).toEqual(
      expect.objectContaining({
        actorId: admin.user.id,
        action: "payment.rejected",
        data: { paymentId: id, amountSatang: 100_000, reason: "สลิปซ้ำกับรายการเดิม" },
      }),
    );
  });

  test("the borrower sees the rejection and its reason in their history", async () => {
    const { pendingSlip, reject, json, request, alice } = await setup();
    const id = await pendingSlip();
    await reject(id, "ไม่พบยอดเงินเข้า");

    const { body } = await json(await request("/api/me/payments", { cookie: alice.cookie }));

    expect(body[0]).toEqual(expect.objectContaining({ id, status: "rejected", rejectReason: "ไม่พบยอดเงินเข้า" }));
  });
});

describe("a payment is reviewed only once", () => {
  test("approving or rejecting an approved payment is 409 and changes nothing", async () => {
    const { pendingSlip, approve, reject, json, schedule, aliceLoan } = await setup();
    const id = await pendingSlip();
    await approve(id);

    expect(await json(await approve(id))).toEqual({ status: 409, body: { error: "already_reviewed" } });
    expect(await json(await reject(id, "เปลี่ยนใจ"))).toEqual({ status: 409, body: { error: "already_reviewed" } });
    expect(schedule(aliceLoan)[0]!.paidSatang).toBe(100_000);
  });

  test("approving a rejected payment is 409", async () => {
    const { pendingSlip, approve, reject } = await setup();
    const id = await pendingSlip();
    await reject(id, "ยอดไม่ตรง");

    expect((await approve(id)).status).toBe(409);
  });

  test("a manual payment cannot be reviewed", async () => {
    const { request, approve, admin, aliceLoan } = await setup();
    const res = await request(`/api/admin/loans/${aliceLoan}/payments`, {
      method: "POST",
      cookie: admin.cookie,
      json: { amountSatang: 100_000, transferredAt: "2026-12-01T08:00:00+07:00" },
    });
    const { payment } = (await res.json()) as { payment: { id: number } };

    expect((await approve(payment.id)).status).toBe(409);
  });

  test("an unknown payment is 404", async () => {
    const { approve, reject } = await setup();

    expect((await approve(999)).status).toBe(404);
    expect((await reject(999, "x")).status).toBe(404);
  });
});

describe("the borrower's view after approval", () => {
  test("their schedule and next-due banner reflect the approved payment", async () => {
    const { pendingSlip, approve, json, request, alice, aliceLoan } = await setup();
    const id = await pendingSlip({ amountSatang: 130_000 });

    await approve(id);

    const loan = (await json(await request(`/api/me/loans/${aliceLoan}`, { cookie: alice.cookie }))).body;
    expect(loan.installments.map((i: { paidSatang: number; status: string }) => [i.paidSatang, i.status])).toEqual([
      [100_000, "paid"],
      [30_000, "partial"],
      [0, "unpaid"],
    ]);
    expect(loan).toEqual(
      expect.objectContaining({ paidSatang: 130_000, nextInstallment: expect.objectContaining({ seq: 2, owedSatang: 70_000 }) }),
    );
  });
});

describe("authorization", () => {
  test("a borrower cannot see the queue, approve or reject — even their own slip", async () => {
    const { pendingSlip, approve, reject, queue, request, alice, db } = await setup();
    const id = await pendingSlip();

    expect((await queue(alice.cookie)).status).toBe(403);
    expect((await request("/api/admin/payments/pending/count", { cookie: alice.cookie })).status).toBe(403);
    expect((await approve(id, {}, alice.cookie)).status).toBe(403);
    expect((await reject(id, "x", alice.cookie)).status).toBe(403);
    expect(db.select().from(payments).where(eq(payments.id, id)).get()!.status).toBe("pending");
  });

  test("signed out is 401", async () => {
    const { pendingSlip, approve, reject, queue } = await setup();
    const id = await pendingSlip();

    expect((await queue("")).status).toBe(401);
    expect((await approve(id, {}, "")).status).toBe(401);
    expect((await reject(id, "x", "")).status).toBe(401);
  });
});

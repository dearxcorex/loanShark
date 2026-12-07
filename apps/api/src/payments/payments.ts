import { allocatePayment, installmentStatus, isValidPaymentAmount, type PaidEvent } from "@loanshark/shared";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { writeAudit } from "../audit/audit";
import type { Db, Tx } from "../db/client";
import { installments, loans, type Payment, paymentAllocations, payments, users } from "../db/schema";

/** How far ahead of the server clock a transfer time may be, to allow for a slightly fast phone or PC clock. */
const CLOCK_SKEW_MS = 5 * 60_000;

export type PaymentInputErrorCode = "invalid_amount" | "invalid_transferred_at" | "loan_not_active";

/**
 * The amount and transfer time every payment needs, checked the same way for manual payments and slips.
 * Returns the transfer time in epoch ms.
 */
export function checkPaymentInput(amountSatang: number, transferredAtIso: string, nowMs: number): number {
  if (!isValidPaymentAmount(amountSatang)) throw new PaymentInputError("invalid_amount");
  const transferredAt = Date.parse(transferredAtIso);
  if (Number.isNaN(transferredAt) || transferredAt > nowMs + CLOCK_SKEW_MS) {
    throw new PaymentInputError("invalid_transferred_at");
  }
  return transferredAt;
}

export class PaymentInputError extends Error {
  constructor(readonly code: PaymentInputErrorCode) {
    super(code);
  }
}

export class PaymentLoanNotFoundError extends Error {}

export type ManualPayment = {
  amountSatang: number;
  /** ISO 8601 with an offset, e.g. `2026-12-01T08:30:00+07:00`. */
  transferredAt: string;
  note?: string | null;
};

const recorder = alias(users, "recorder");

/** A loan's payments, newest first, each with the instalments it paid. */
export function listLoanPayments(db: Db | Tx, loanId: number) {
  const rows = db
    .select({ payment: payments, recordedBy: { id: recorder.id, name: recorder.name } })
    .from(payments)
    .innerJoin(recorder, eq(recorder.id, payments.submittedBy))
    .where(eq(payments.loanId, loanId))
    .orderBy(desc(payments.createdAt), desc(payments.id))
    .all();
  if (rows.length === 0) return [];

  const allocations = db
    .select({
      paymentId: paymentAllocations.paymentId,
      installmentId: paymentAllocations.installmentId,
      seq: installments.seq,
      amountSatang: paymentAllocations.amountSatang,
    })
    .from(paymentAllocations)
    .innerJoin(installments, eq(installments.id, paymentAllocations.installmentId))
    .where(
      inArray(
        paymentAllocations.paymentId,
        rows.map((r) => r.payment.id),
      ),
    )
    .orderBy(asc(installments.seq))
    .all();

  return rows.map(({ payment, recordedBy }) => ({
    id: payment.id,
    amountSatang: payment.amountSatang,
    originalAmountSatang: payment.originalAmountSatang,
    overpaidSatang: payment.overpaidSatang,
    transferredAt: payment.transferredAt.toISOString(),
    source: payment.source,
    status: payment.status,
    note: payment.note,
    rejectReason: payment.rejectReason,
    hasSlip: payment.slipPath !== null,
    recordedBy,
    createdAt: payment.createdAt.toISOString(),
    allocations: allocations
      .filter((a) => a.paymentId === payment.id)
      .map(({ installmentId, seq, amountSatang }) => ({ installmentId, seq, amountSatang })),
  }));
}

export type PaymentView = ReturnType<typeof listLoanPayments>[number];

/** Every approved payment's allocations to a loan's instalments, with the transfer time, for `paymentPunctuality`. */
export function loanPaidEvents(db: Db | Tx, loanId: number): PaidEvent[] {
  return db
    .select({
      installmentId: paymentAllocations.installmentId,
      amountSatang: paymentAllocations.amountSatang,
      transferredAt: payments.transferredAt,
    })
    .from(paymentAllocations)
    .innerJoin(payments, eq(payments.id, paymentAllocations.paymentId))
    .where(and(eq(payments.loanId, loanId), eq(payments.status, "approved")))
    .all()
    .map(({ installmentId, amountSatang, transferredAt }) => ({
      installmentId,
      amountSatang,
      transferredAtMs: transferredAt.getTime(),
    }));
}

/**
 * Applies an approved payment to its loan inside `tx`: allocates it oldest instalment first, records the allocations,
 * updates the instalments, and settles an active loan once nothing is owed. Slip approval (ticket 09) reuses this.
 */
export function applyPayment(
  tx: Tx,
  payment: Pick<Payment, "id" | "loanId" | "amountSatang" | "status" | "reviewedAt">,
) {
  if (payment.status !== "approved") throw new Error(`payment ${payment.id} is ${payment.status}, not approved`);
  // Approval stamps `reviewedAt` with the app clock; settling the loan uses the same instant.
  const { reviewedAt } = payment;
  if (!reviewedAt) throw new Error(`approved payment ${payment.id} has no reviewedAt`);
  const { loanId } = payment;
  const schedule = tx.select().from(installments).where(eq(installments.loanId, loanId)).all();
  const { allocations, overpaidSatang } = allocatePayment(schedule, payment.amountSatang);

  for (const a of allocations) {
    const row = schedule.find((i) => i.id === a.installmentId)!;
    const paidSatang = row.paidSatang + a.amountSatang;
    tx.update(installments)
      .set({ paidSatang, status: installmentStatus(row.amountSatang, paidSatang) })
      .where(eq(installments.id, row.id))
      .run();
  }
  if (allocations.length > 0) {
    tx.insert(paymentAllocations)
      .values(allocations.map(({ installmentId, amountSatang }) => ({ paymentId: payment.id, installmentId, amountSatang })))
      .run();
  }
  tx.update(payments).set({ overpaidSatang }).where(eq(payments.id, payment.id)).run();

  // Only an active loan settles: a written-off or cancelled one keeps its status even if later paid in full.
  const stillOwed = tx
    .select({ id: installments.id })
    .from(installments)
    .where(and(eq(installments.loanId, loanId), inArray(installments.status, ["unpaid", "partial"])))
    .get();
  const settled =
    !stillOwed &&
    tx
      .update(loans)
      .set({ status: "settled", closedAt: reviewedAt })
      .where(and(eq(loans.id, loanId), eq(loans.status, "active")))
      .returning({ id: loans.id })
      .all().length > 0;

  return {
    allocations: allocations.map(({ seq, amountSatang }) => ({ seq, amountSatang })),
    overpaidSatang,
    settled,
  };
}

/** Payments the admin enters by hand (cash, or a transfer without a slip). */
export function paymentService(db: Db, now: () => number) {
  return {
    /** Records a manual payment, approved at once and applied in the same transaction. Returns the payment id. */
    recordManual(actorId: number, loanId: number, input: ManualPayment): number {
      const { amountSatang } = input;
      const transferredAt = checkPaymentInput(amountSatang, input.transferredAt, now());
      const note = input.note?.trim() || null;

      return db.transaction((tx) => {
        const loan = tx.select({ status: loans.status }).from(loans).where(eq(loans.id, loanId)).get();
        if (!loan) throw new PaymentLoanNotFoundError(`no loan ${loanId}`);
        if (loan.status !== "active") throw new PaymentInputError("loan_not_active");

        const at = new Date(now());
        const payment = tx
          .insert(payments)
          .values({
            loanId,
            submittedBy: actorId,
            amountSatang,
            transferredAt: new Date(transferredAt),
            status: "approved",
            reviewedBy: actorId,
            reviewedAt: at,
            source: "manual",
            note,
            createdAt: at,
          })
          .returning()
          .get();
        const applied = applyPayment(tx, payment);

        writeAudit(tx, {
          actorId,
          action: "payment.manual_recorded",
          entity: "loan",
          entityId: loanId,
          data: { paymentId: payment.id, amountSatang, transferredAt: new Date(transferredAt).toISOString(), ...applied },
          at: now(),
        });
        return payment.id;
      });
    },
  };
}

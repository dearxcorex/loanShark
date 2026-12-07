import { isValidPaymentAmount } from "@loanshark/shared";
import { and, asc, count, eq } from "drizzle-orm";
import { writeAudit } from "../audit/audit";
import type { Db, Tx } from "../db/client";
import { loans, type Payment, payments, users } from "../db/schema";
import { applyPayment, listLoanPayments, PaymentInputError } from "./payments";

/** The payment exists but is not pending: it was already approved or rejected, or was entered by hand (409). */
export class AlreadyReviewedError extends Error {}

/** How the review page should preview a stored slip: inline image, or embedded PDF. */
const slipKind = (slipPath: string | null) => (slipPath === null ? null : slipPath.endsWith(".pdf") ? "pdf" : "image");

/** No such payment (404). */
export class ReviewPaymentNotFoundError extends Error {}

/** A rejection needs a reason the borrower can read (422). */
export class RejectReasonRequiredError extends Error {}

export type ApproveInput = {
  /** The amount actually received, when it differs from what the borrower entered. */
  amountSatang?: number;
};

/**
 * The admin's review of slips borrowers uploaded. Approving applies the money with `applyPayment`; rejecting
 * records why. Either way the payment is reviewed once: the status flips from `pending` in the same transaction
 * as the rest of the change, so a second review (or two at once) finds it no longer pending.
 */
export function slipReviewService(db: Db, now: () => number) {
  /** Locks in the review: the payment, if it was still pending, now with `changes` applied. */
  const claimPending = (tx: Tx, paymentId: number, changes: Partial<Payment>) => {
    const updated = tx
      .update(payments)
      .set({ ...changes, reviewedAt: new Date(now()) })
      .where(and(eq(payments.id, paymentId), eq(payments.status, "pending")))
      .returning()
      .get();
    if (updated) return updated;
    const exists = tx.select({ id: payments.id }).from(payments).where(eq(payments.id, paymentId)).get();
    if (!exists) throw new ReviewPaymentNotFoundError(`no payment ${paymentId}`);
    throw new AlreadyReviewedError(`payment ${paymentId} is not pending`);
  };

  /** The payment as the loan's history shows it (with its allocations). */
  const view = (tx: Db | Tx, payment: Payment) => listLoanPayments(tx, payment.loanId).find((p) => p.id === payment.id)!;

  return {
    /** Pending slips, oldest first, each with who sent it and for which loan. */
    queue() {
      return db
        .select({
          payment: payments,
          borrower: { id: users.id, name: users.name, phone: users.phone },
          loan: {
            id: loans.id,
            principalSatang: loans.principalSatang,
            totalInterestSatang: loans.totalInterestSatang,
            installmentCount: loans.installmentCount,
            frequency: loans.frequency,
            startDate: loans.startDate,
            status: loans.status,
          },
        })
        .from(payments)
        .innerJoin(loans, eq(loans.id, payments.loanId))
        .innerJoin(users, eq(users.id, loans.borrowerId))
        .where(eq(payments.status, "pending"))
        .orderBy(asc(payments.createdAt), asc(payments.id))
        .all()
        .map(({ payment, borrower, loan }) => ({
          id: payment.id,
          amountSatang: payment.amountSatang,
          transferredAt: payment.transferredAt.toISOString(),
          note: payment.note,
          createdAt: payment.createdAt.toISOString(),
          slipKind: slipKind(payment.slipPath),
          borrower,
          loan,
        }));
    },

    pendingCount(): number {
      return db.select({ n: count() }).from(payments).where(eq(payments.status, "pending")).get()?.n ?? 0;
    },

    /** Approves a pending slip, optionally for a corrected amount, and applies it to the loan. */
    approve(actorId: number, paymentId: number, input: ApproveInput = {}) {
      const corrected = input.amountSatang;
      if (corrected !== undefined && !isValidPaymentAmount(corrected)) throw new PaymentInputError("invalid_amount");

      return db.transaction((tx) => {
        const before = tx
          .select({ amountSatang: payments.amountSatang, status: payments.status, loanStatus: loans.status })
          .from(payments)
          .innerJoin(loans, eq(loans.id, payments.loanId))
          .where(eq(payments.id, paymentId))
          .get();
        if (!before) throw new ReviewPaymentNotFoundError(`no payment ${paymentId}`);
        // Same rule as manual payments: money is only applied to an active loan. The admin can reject it instead.
        if (before.status === "pending" && before.loanStatus !== "active") throw new PaymentInputError("loan_not_active");
        const enteredAmountSatang = before.amountSatang;
        const amountSatang = corrected ?? enteredAmountSatang;
        const isCorrection = amountSatang !== enteredAmountSatang;

        const payment = claimPending(tx, paymentId, {
          status: "approved",
          reviewedBy: actorId,
          amountSatang,
          originalAmountSatang: isCorrection ? enteredAmountSatang : null,
        });
        const applied = applyPayment(tx, payment);

        writeAudit(tx, {
          actorId,
          action: "payment.approved",
          entity: "loan",
          entityId: payment.loanId,
          data: { paymentId, enteredAmountSatang, amountSatang, ...applied },
          at: now(),
        });
        return view(tx, payment);
      });
    },

    /** Rejects a pending slip with a reason the borrower will see. No money is applied. */
    reject(actorId: number, paymentId: number, reason: string) {
      const rejectReason = reason.trim();
      if (!rejectReason) throw new RejectReasonRequiredError();

      return db.transaction((tx) => {
        const payment = claimPending(tx, paymentId, { status: "rejected", reviewedBy: actorId, rejectReason });
        writeAudit(tx, {
          actorId,
          action: "payment.rejected",
          entity: "loan",
          entityId: payment.loanId,
          data: { paymentId, amountSatang: payment.amountSatang, reason: rejectReason },
          at: now(),
        });
        return view(tx, payment);
      });
    },
  };
}

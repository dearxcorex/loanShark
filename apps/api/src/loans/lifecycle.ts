import {
  type InstallmentEdit,
  isValidPaymentAmount,
  openOwedSatang,
  planScheduleEdit,
  type ScheduleEditErrorCode,
} from "@loanshark/shared";
import { and, asc, eq, inArray } from "drizzle-orm";
import { type AuditAction, writeAudit } from "../audit/audit";
import type { Db, Tx } from "../db/client";
import { installments, type Loan, loans, payments } from "../db/schema";
import { applyPayment, checkPaymentInput, PaymentInputError } from "../payments/payments";
import { LoanNotFoundError } from "./loans";

export type LoanActionErrorCode =
  | ScheduleEditErrorCode
  | "loan_not_active"
  | "loan_has_payments"
  | "settlement_exceeds_remaining"
  | "reason_required";

/** A lifecycle action the loan's current state does not allow, or bad input for it (422). */
export class LoanActionError extends Error {
  constructor(readonly code: LoanActionErrorCode) {
    super(code);
  }
}

export type Settlement = {
  /** The final amount accepted: anything from 0 up to what is still owed. 0 records no payment. */
  amountSatang: number;
  /** ISO 8601 with an offset. Only checked when money changes hands (`amountSatang` > 0). */
  transferredAt: string;
  note?: string | null;
};

/**
 * Ending or reshaping an active loan: settle early, write off, cancel, and edit the unpaid part of its schedule.
 * Only an `active` loan can be changed; settled, written-off and cancelled are final. Each action runs in one
 * transaction with an audit entry recording the state before and after.
 */
export function loanLifecycleService(db: Db, now: () => number) {
  /** The loan and its schedule, checked to be active, inside `tx`. */
  const activeLoan = (tx: Tx, loanId: number) => {
    const loan = tx.select().from(loans).where(eq(loans.id, loanId)).get();
    if (!loan) throw new LoanNotFoundError(`no loan ${loanId}`);
    if (loan.status !== "active") throw new LoanActionError("loan_not_active");
    const schedule = tx.select().from(installments).where(eq(installments.loanId, loanId)).orderBy(asc(installments.seq)).all();
    return { loan, schedule };
  };

  /** Marks every instalment still owed as `closed`. Returns their `seq`s. */
  const closeOpenInstallments = (tx: Tx, loanId: number) =>
    tx
      .update(installments)
      .set({ status: "closed" })
      .where(and(eq(installments.loanId, loanId), inArray(installments.status, ["unpaid", "partial"])))
      .returning({ seq: installments.seq })
      .all()
      .map((r) => r.seq)
      .sort((a, b) => a - b);

  const closeLoan = (tx: Tx, loanId: number, status: Exclude<Loan["status"], "active">, reason: string | null) =>
    tx.update(loans).set({ status, closedAt: new Date(now()), closedReason: reason }).where(eq(loans.id, loanId)).run();

  const remainingOf = (tx: Tx, loanId: number) =>
    openOwedSatang(tx.select().from(installments).where(eq(installments.loanId, loanId)).all());

  const audit = (tx: Tx, actorId: number, action: AuditAction, loanId: number, data: Record<string, unknown>) =>
    writeAudit(tx, { actorId, action, entity: "loan", entityId: loanId, data, at: now() });

  return {
    /**
     * Settles the loan for a final amount, which may be less than what is owed (a discount) or all of it.
     * The amount is recorded as an approved `settlement` payment and applied oldest instalment first;
     * whatever is still owed after that is closed.
     */
    settle(actorId: number, loanId: number, input: Settlement) {
      const { amountSatang } = input;
      if (amountSatang !== 0 && !isValidPaymentAmount(amountSatang)) throw new PaymentInputError("invalid_amount");
      const transferredAt = amountSatang > 0 ? checkPaymentInput(amountSatang, input.transferredAt, now()) : null;
      const note = input.note?.trim() || null;

      db.transaction((tx) => {
        const { schedule } = activeLoan(tx, loanId);
        const remainingBefore = openOwedSatang(schedule);
        if (amountSatang > remainingBefore) throw new LoanActionError("settlement_exceeds_remaining");

        let paymentId: number | null = null;
        if (transferredAt !== null) {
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
              source: "settlement",
              note,
              createdAt: at,
            })
            .returning()
            .get();
          applyPayment(tx, payment);
          paymentId = payment.id;
        }
        const closedInstallments = closeOpenInstallments(tx, loanId);
        closeLoan(tx, loanId, "settled", note);

        audit(tx, actorId, "loan.settled", loanId, {
          before: { status: "active", remainingSatang: remainingBefore },
          after: { status: "settled", remainingSatang: remainingOf(tx, loanId), note },
          paymentId,
          amountSatang,
          discountSatang: remainingBefore - amountSatang,
          closedInstallments,
        });
      });
    },

    /** Gives up on what is still owed. The schedule is kept as it is, so the unpaid part shows what was lost. */
    writeOff(actorId: number, loanId: number, rawReason: string) {
      const reason = rawReason.trim();
      if (!reason) throw new LoanActionError("reason_required");

      db.transaction((tx) => {
        const { schedule } = activeLoan(tx, loanId);
        closeLoan(tx, loanId, "written_off", reason);
        const remainingSatang = openOwedSatang(schedule);
        audit(tx, actorId, "loan.written_off", loanId, {
          before: { status: "active", remainingSatang },
          after: { status: "written_off", reason, remainingSatang },
        });
      });
    },

    /**
     * Cancels (archives) a loan that never took money: refused once any payment is approved. Nothing is deleted;
     * the schedule is closed and the loan stays in history. Pending slips stay pending for the admin to reject.
     */
    cancel(actorId: number, loanId: number, rawReason?: string | null) {
      const reason = rawReason?.trim() || null;

      db.transaction((tx) => {
        activeLoan(tx, loanId);
        const approved = tx
          .select({ id: payments.id })
          .from(payments)
          .where(and(eq(payments.loanId, loanId), eq(payments.status, "approved")))
          .get();
        if (approved) throw new LoanActionError("loan_has_payments");

        const closedInstallments = closeOpenInstallments(tx, loanId);
        closeLoan(tx, loanId, "cancelled", reason);
        audit(tx, actorId, "loan.cancelled", loanId, {
          before: { status: "active" },
          after: { status: "cancelled", reason },
          closedInstallments,
        });
      });
    },

    /**
     * Changes due dates and amounts of instalments not yet fully paid (rules in `planScheduleEdit`). Edits that
     * change nothing are ignored and write no audit entry. If nothing is owed afterwards, the loan settles.
     */
    editSchedule(actorId: number, loanId: number, edits: InstallmentEdit[]) {
      db.transaction((tx) => {
        const { schedule } = activeLoan(tx, loanId);
        const plan = planScheduleEdit(schedule, edits);
        if ("error" in plan) throw new LoanActionError(plan.error);
        if (plan.changes.length === 0) return;

        for (const { id, after } of plan.changes) {
          tx.update(installments).set(after).where(eq(installments.id, id)).run();
        }
        const settled = remainingOf(tx, loanId) === 0;
        if (settled) closeLoan(tx, loanId, "settled", null);

        audit(tx, actorId, "loan.schedule_edited", loanId, {
          changes: plan.changes.map(({ seq, before, after }) => ({ seq, before, after })),
          totalBeforeSatang: plan.totalBeforeSatang,
          totalAfterSatang: plan.totalAfterSatang,
          settled,
        });
        // Every way a loan settles leaves a `loan.settled` entry, so the audit log can be filtered on it.
        if (settled) {
          audit(tx, actorId, "loan.settled", loanId, {
            before: { status: "active", remainingSatang: openOwedSatang(schedule) },
            after: { status: "settled", remainingSatang: 0 },
            cause: "schedule_edited",
          });
        }
      });
    },
  };
}

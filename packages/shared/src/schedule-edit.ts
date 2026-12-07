import { installmentStatus } from "./allocate.ts";
import { isIsoDate } from "./dates.ts";
import { owedSatang } from "./due.ts";
import { type InstallmentStatus, MAX_PRINCIPAL_SATANG } from "./schedule.ts";

/** What schedule editing needs to know about a saved instalment. */
export type EditableInstallment = {
  id: number;
  seq: number;
  dueDate: string;
  amountSatang: number;
  paidSatang: number;
  status: InstallmentStatus;
};

/** The admin's new due date and amount for one instalment. */
export type InstallmentEdit = { id: number; dueDate: string; amountSatang: number };

export type ScheduleEditErrorCode =
  | "installment_not_found"
  | "installment_locked"
  | "invalid_installment_amount"
  | "amount_below_paid"
  | "invalid_due_date"
  | "due_dates_out_of_order";

type InstallmentTerms = { dueDate: string; amountSatang: number; status: InstallmentStatus };

export type ScheduleChange = { id: number; seq: number; before: InstallmentTerms; after: InstallmentTerms };

export type ScheduleEditPlan = {
  /** Only the instalments that actually change, in schedule order. */
  changes: ScheduleChange[];
  totalBeforeSatang: number;
  totalAfterSatang: number;
};

/**
 * Paid and closed instalments are locked: their amount can no longer change. A paid one's due date can still be
 * corrected (see `isDueDateLocked`).
 */
export const isLockedInstallment = (i: Pick<EditableInstallment, "status">) => i.status === "paid" || i.status === "closed";

/** Only closed instalments (written off, cancelled or settled early) have a fixed due date. */
export const isDueDateLocked = (i: Pick<EditableInstallment, "status">) => i.status === "closed";

/** Unpaid and part-paid instalments: the ones still owed. */
export const isOpenInstallment = (i: Pick<EditableInstallment, "status">) => i.status === "unpaid" || i.status === "partial";

/**
 * Checks the admin's edits to a loan's schedule and works out what changes. Pure: the caller writes the changes.
 * An edit that repeats an instalment's current values is ignored, so the whole schedule can be sent back. A part-paid
 * instalment can go down to what was paid (it becomes paid) but not below. A paid instalment can only have its due
 * date corrected. Due dates must stay in schedule order.
 */
export function planScheduleEdit(
  schedule: readonly EditableInstallment[],
  edits: readonly InstallmentEdit[],
): ScheduleEditPlan | { error: ScheduleEditErrorCode } {
  const byId = new Map(schedule.map((i) => [i.id, i]));
  const seen = new Set<number>();
  const next = new Map<number, InstallmentTerms>();

  for (const edit of edits) {
    const row = byId.get(edit.id);
    if (!row || seen.has(edit.id)) return { error: "installment_not_found" };
    seen.add(edit.id);
    if (edit.dueDate === row.dueDate && edit.amountSatang === row.amountSatang) continue;
    if (isDueDateLocked(row)) return { error: "installment_locked" };
    if (isLockedInstallment(row) && edit.amountSatang !== row.amountSatang) return { error: "installment_locked" };
    const amount = edit.amountSatang;
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_PRINCIPAL_SATANG) {
      return { error: "invalid_installment_amount" };
    }
    if (amount < row.paidSatang) return { error: "amount_below_paid" };
    if (!isIsoDate(edit.dueDate)) return { error: "invalid_due_date" };
    next.set(row.id, { dueDate: edit.dueDate, amountSatang: amount, status: installmentStatus(amount, row.paidSatang) });
  }

  const ordered = [...schedule].sort((a, b) => a.seq - b.seq);
  const after = ordered.map((row) => ({ row, terms: next.get(row.id) ?? row }));
  for (let k = 1; k < after.length; k++) {
    if (after[k]!.terms.dueDate < after[k - 1]!.terms.dueDate) return { error: "due_dates_out_of_order" };
  }

  return {
    changes: after
      .filter(({ row }) => next.has(row.id))
      .map(({ row, terms }) => ({
        id: row.id,
        seq: row.seq,
        before: { dueDate: row.dueDate, amountSatang: row.amountSatang, status: row.status },
        after: terms,
      })),
    totalBeforeSatang: ordered.reduce((sum, r) => sum + r.amountSatang, 0),
    totalAfterSatang: after.reduce((sum, a) => sum + a.terms.amountSatang, 0),
  };
}

/** What is still owed across a schedule: unpaid and part-paid instalments only. Closed ones are no longer owed. */
export function openOwedSatang(schedule: readonly Pick<EditableInstallment, "amountSatang" | "paidSatang" | "status">[]) {
  return schedule
    .filter(isOpenInstallment)
    .reduce((sum, i) => sum + owedSatang(i), 0);
}

/** One choice for "pay N instalments": the amount that clears the first `count` open instalments. */
export type PayInstallmentsOption = { count: number; throughSeq: number; amountSatang: number };

/**
 * The amounts that pay off 1, 2, … open instalments. Payments go to the oldest open instalment first, so paying N
 * means everything still owed on the first N open ones (a part-paid one only needs its balance).
 */
export function payInstallmentsOptions(
  schedule: readonly Pick<EditableInstallment, "seq" | "amountSatang" | "paidSatang" | "status">[],
): PayInstallmentsOption[] {
  let amountSatang = 0;
  return schedule
    .filter(isOpenInstallment)
    .sort((a, b) => a.seq - b.seq)
    .map((row, i) => {
      amountSatang += owedSatang(row);
      return { count: i + 1, throughSeq: row.seq, amountSatang };
    });
}

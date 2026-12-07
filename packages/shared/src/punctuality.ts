import { bangkokDate } from "./dates.ts";
import { daysBetween } from "./due.ts";
import type { InstallmentStatus } from "./schedule.ts";

export type PunctualityInput = {
  id: number;
  /** Bangkok calendar date, `YYYY-MM-DD`. */
  dueDate: string;
  amountSatang: number;
  paidSatang: number;
  status: InstallmentStatus;
};

/** Part of an approved payment applied to one instalment, stamped with when the money was transferred. */
export type PaidEvent = { installmentId: number; amountSatang: number; transferredAtMs: number };

/** When a fully paid instalment was paid off, and how many days after its due date (0 when on time or early). */
export type InstallmentTiming = { paidOn: string; daysLate: number };

export type PunctualityStats = {
  /** Paid in full on or before the due date. */
  onTimeCount: number;
  /** Paid in full after the due date. */
  lateCount: number;
  /** Mean days late over the late instalments, to one decimal; 0 when none was late. */
  averageDaysLate: number;
  maxDaysLate: number;
  /** Unpaid or part-paid instalments whose due date has passed. */
  overdueCount: number;
  /** Days the longest-overdue open instalment is past due; 0 when none is. */
  maxOverdueDays: number;
};

/**
 * How punctually a loan's instalments were paid. A paid instalment counts as paid on the Bangkok date of the
 * transfer that brought it to its full amount, so lateness comes from real payment dates and the schedule's due
 * dates stay as agreed. Closed instalments are ignored; a paid instalment with no recorded payment has no timing.
 */
export function paymentPunctuality(
  installments: readonly PunctualityInput[],
  events: readonly PaidEvent[],
  nowMs: number,
): { timing: Map<number, InstallmentTiming>; stats: PunctualityStats } {
  const today = bangkokDate(nowMs);
  const timing = new Map<number, InstallmentTiming>();
  const stats: PunctualityStats = {
    onTimeCount: 0,
    lateCount: 0,
    averageDaysLate: 0,
    maxDaysLate: 0,
    overdueCount: 0,
    maxOverdueDays: 0,
  };
  let totalDaysLate = 0;

  for (const row of installments) {
    if (row.status === "paid") {
      const paidOn = paidOffDate(row, events);
      if (!paidOn) continue;
      const daysLate = Math.max(0, daysBetween(row.dueDate, paidOn));
      timing.set(row.id, { paidOn, daysLate });
      if (daysLate === 0) {
        stats.onTimeCount++;
      } else {
        stats.lateCount++;
        totalDaysLate += daysLate;
        stats.maxDaysLate = Math.max(stats.maxDaysLate, daysLate);
      }
    } else if (row.status === "unpaid" || row.status === "partial") {
      const overdueDays = daysBetween(row.dueDate, today);
      if (overdueDays > 0) {
        stats.overdueCount++;
        stats.maxOverdueDays = Math.max(stats.maxOverdueDays, overdueDays);
      }
    }
  }
  if (stats.lateCount > 0) stats.averageDaysLate = Math.round((totalDaysLate / stats.lateCount) * 10) / 10;
  return { timing, stats };
}

/** The Bangkok date the running total of `row`'s payments first reached its amount, or the last payment's date. */
function paidOffDate(row: PunctualityInput, events: readonly PaidEvent[]): string | null {
  const mine = events.filter((e) => e.installmentId === row.id).sort((a, b) => a.transferredAtMs - b.transferredAtMs);
  let paid = 0;
  for (const e of mine) {
    paid += e.amountSatang;
    if (paid >= row.amountSatang) return bangkokDate(e.transferredAtMs);
  }
  const last = mine.at(-1);
  return last ? bangkokDate(last.transferredAtMs) : null;
}

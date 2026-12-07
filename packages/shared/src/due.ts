import { bangkokDate } from "./dates.ts";

/** What an instalment needs for its due state. Dates are Bangkok calendar dates, `YYYY-MM-DD`. */
export type DueInput = { dueDate: string; amountSatang: number; paidSatang: number };

/** How many days ahead an instalment starts to alert as "due soon". */
export const DUE_SOON_DAYS = 3;

/** How many days ahead the admin dashboard lists instalments as coming due. */
export const DASHBOARD_DUE_DAYS = 7;

export type DueState =
  | { kind: "paid" }
  | { kind: "upcoming"; days: number; owedSatang: number }
  | { kind: "due_soon"; days: number; owedSatang: number }
  | { kind: "due_today"; owedSatang: number }
  | { kind: "overdue"; days: number; owedSatang: number };

const DAY_MS = 86_400_000;

/** Whole calendar days from `from` to `to` (both `YYYY-MM-DD`); negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** What is still owed on an instalment; never negative. */
export function owedSatang(installment: Pick<DueInput, "amountSatang" | "paidSatang">): number {
  return Math.max(0, installment.amountSatang - installment.paidSatang);
}

/** Where an instalment stands at instant `nowMs`, judged by the Bangkok calendar date. */
export function dueState(installment: DueInput, nowMs: number): DueState {
  const owed = owedSatang(installment);
  if (owed === 0) return { kind: "paid" };
  const days = daysBetween(bangkokDate(nowMs), installment.dueDate);
  if (days < 0) return { kind: "overdue", days: -days, owedSatang: owed };
  if (days === 0) return { kind: "due_today", owedSatang: owed };
  if (days <= DUE_SOON_DAYS) return { kind: "due_soon", days, owedSatang: owed };
  return { kind: "upcoming", days, owedSatang: owed };
}

/** The states that raise an alert for the borrower. */
export type AlertState = Extract<DueState, { kind: "due_soon" | "due_today" | "overdue" }>;

export type DueAlert<T extends DueInput> = { installment: T; state: AlertState };

function isAlert(state: DueState): state is AlertState {
  return state.kind === "due_soon" || state.kind === "due_today" || state.kind === "overdue";
}

/**
 * The single most urgent alert among `installments` at `nowMs`, or null if none is overdue or due within
 * `DUE_SOON_DAYS`. Urgency follows the due date: the longest overdue, then due today, then the soonest due.
 */
export function dueAlert<T extends DueInput>(installments: readonly T[], nowMs: number): DueAlert<T> | null {
  let best: DueAlert<T> | null = null;
  for (const installment of installments) {
    const state = dueState(installment, nowMs);
    if (!isAlert(state)) continue;
    if (!best || installment.dueDate < best.installment.dueDate) best = { installment, state };
  }
  return best;
}

/** Days until an unpaid instalment is due if that is today or within `days` days; null otherwise (paid, overdue, later). */
export function daysUntilDue(state: DueState, days: number): number | null {
  if (state.kind === "due_today") return 0;
  if ((state.kind === "due_soon" || state.kind === "upcoming") && state.days <= days) return state.days;
  return null;
}

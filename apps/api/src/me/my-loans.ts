import {
  type DueState,
  dueAlert,
  dueState,
  type InstallmentTiming,
  openOwedSatang,
  owedSatang,
  paymentPunctuality,
  payInstallmentsOptions,
} from "@loanshark/shared";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "../db/client";
import { type Installment, type Loan, installments, loans } from "../db/schema";
import { loanPaidEvents } from "../payments/payments";

export class MyLoanNotFoundError extends Error {}

/** The alert banner for one instalment: where it stands and how much is still owed on it. */
function alertView(loanId: number, alert: ReturnType<typeof dueAlert<Installment>>) {
  if (!alert) return null;
  const { installment, state } = alert;
  return {
    loanId,
    installmentId: installment.id,
    seq: installment.seq,
    dueDate: installment.dueDate,
    kind: state.kind,
    /** Days until due (`due_soon`) or days overdue (`overdue`); 0 when due today. */
    days: state.kind === "due_today" ? 0 : state.days,
    owedSatang: state.owedSatang,
  };
}

/**
 * A loan as its borrower sees it. Only active loans get alerts and a next instalment; settled, written-off and
 * cancelled loans are history. The admin's private note is not included.
 */
function myLoanSummary(loan: Loan, schedule: Installment[], nowMs: number) {
  const active = loan.status === "active";
  const totalSatang = loan.principalSatang + loan.totalInterestSatang;
  const paidSatang = schedule.reduce((sum, i) => sum + i.paidSatang, 0);
  const next = active ? schedule.find((i) => owedSatang(i) > 0) : undefined;
  return {
    id: loan.id,
    principalSatang: loan.principalSatang,
    interestBp: loan.interestBp,
    interestPeriod: loan.interestPeriod,
    totalInterestSatang: loan.totalInterestSatang,
    totalSatang,
    frequency: loan.frequency,
    installmentCount: loan.installmentCount,
    startDate: loan.startDate,
    status: loan.status,
    paidSatang,
    /**
     * Still owed on unpaid and part-paid instalments. For a written-off loan, what was never paid; 0 once settled
     * or cancelled (their leftover instalments are closed).
     */
    remainingSatang: openOwedSatang(schedule),
    nextInstallment: next
      ? { id: next.id, seq: next.seq, dueDate: next.dueDate, amountSatang: next.amountSatang, owedSatang: owedSatang(next) }
      : null,
    alert: active ? alertView(loan.id, dueAlert(schedule, nowMs)) : null,
    /** What paying the next 1, 2, … open instalments would cost, for the slip form. Empty unless active. */
    payOptions: active ? payInstallmentsOptions(schedule) : [],
  };
}
export type MyLoanSummary = ReturnType<typeof myLoanSummary>;

/**
 * An instalment with its due state; `due` is null for history loans, which never alert. `paidOn`/`daysLate` say
 * when a paid instalment was paid off and how late.
 */
function myInstallmentView(row: Installment, due: DueState | null, timing: InstallmentTiming | undefined) {
  return {
    id: row.id,
    seq: row.seq,
    dueDate: row.dueDate,
    amountSatang: row.amountSatang,
    paidSatang: row.paidSatang,
    status: row.status,
    due,
    paidOn: timing?.paidOn ?? null,
    daysLate: timing?.daysLate ?? null,
  };
}

/**
 * Read-only loan views for one signed-in borrower. Every query is scoped to `borrowerId`, so another borrower's
 * loan is indistinguishable from one that does not exist. Due states and alerts are worked out at request time.
 */
export function myLoanService(db: Db, now: () => number) {
  const scheduleOf = (loanIds: number[]) => {
    const byLoan = new Map<number, Installment[]>(loanIds.map((id) => [id, []]));
    if (loanIds.length === 0) return byLoan;
    const rows = db
      .select()
      .from(installments)
      .where(inArray(installments.loanId, loanIds))
      .orderBy(asc(installments.loanId), asc(installments.seq))
      .all();
    for (const row of rows) byLoan.get(row.loanId)?.push(row);
    return byLoan;
  };

  return {
    /** Active loans (oldest first) and history (newest first), plus the single most urgent alert across loans. */
    overview(borrowerId: number) {
      const nowMs = now();
      const rows = db.select().from(loans).where(eq(loans.borrowerId, borrowerId)).orderBy(desc(loans.createdAt), desc(loans.id)).all();
      const schedules = scheduleOf(rows.map((l) => l.id));
      const summaries = rows.map((loan) => myLoanSummary(loan, schedules.get(loan.id) ?? [], nowMs));
      const active = summaries.filter((l) => l.status === "active").reverse();
      const history = summaries.filter((l) => l.status !== "active");
      // Most urgent across loans: the alert with the earliest due date (oldest loan wins a tie).
      const alert =
        active
          .map((l) => l.alert)
          .filter((a) => a !== null)
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0] ?? null;
      return { alert, active, history };
    },

    /** One of the borrower's own loans with its schedule. Someone else's loan is "not found". */
    get(borrowerId: number, loanId: number) {
      const nowMs = now();
      const loan = db
        .select()
        .from(loans)
        .where(and(eq(loans.id, loanId), eq(loans.borrowerId, borrowerId)))
        .get();
      if (!loan) throw new MyLoanNotFoundError(`no loan ${loanId} for borrower ${borrowerId}`);
      const schedule = scheduleOf([loan.id]).get(loan.id) ?? [];
      const active = loan.status === "active";
      const { timing, stats } = paymentPunctuality(schedule, loanPaidEvents(db, loan.id), nowMs);
      return {
        ...myLoanSummary(loan, schedule, nowMs),
        punctuality: stats,
        installments: schedule.map((row) =>
          myInstallmentView(row, active ? dueState(row, nowMs) : null, timing.get(row.id)),
        ),
      };
    },
  };
}

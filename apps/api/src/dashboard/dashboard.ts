import { bangkokDate, DASHBOARD_DUE_DAYS, daysUntilDue, dueState, owedSatang } from "@loanshark/shared";
import { and, asc, count, eq, gte, lt, sum } from "drizzle-orm";
import type { Db } from "../db/client";
import { installments, loans, payments, users } from "../db/schema";

/** How many of the oldest pending slips the dashboard previews; the rest are in the review queue. */
const PENDING_PREVIEW = 5;

/** The Bangkok calendar month containing `nowMs`, as a half-open range of epoch ms. Bangkok has no DST. */
export function bangkokMonthRange(nowMs: number): { startMs: number; endMs: number } {
  const [year, month] = bangkokDate(nowMs).split("-").map(Number) as [number, number];
  const start = (y: number, m: number) => Date.parse(`${y}-${String(m).padStart(2, "0")}-01T00:00:00+07:00`);
  return { startMs: start(year, month), endMs: month === 12 ? start(year + 1, 1) : start(year, month + 1) };
}

/**
 * The admin's picture of the day, worked out at request time. All amounts are satang.
 * Only active loans count towards what is lent out, owed, overdue or coming due: a settled loan is done, and a
 * written-off or cancelled loan is no longer expected to be paid. Money collected counts every approved payment
 * whose transfer time falls in the current Bangkok month, whatever has happened to its loan since.
 * Overdue and coming-due use the same `dueState` as the borrower's alerts.
 */
export function dashboardService(db: Db, now: () => number) {
  return {
    summary() {
      const nowMs = now();

      const rows = db
        .select({
          loanId: loans.id,
          principalSatang: loans.principalSatang,
          installmentCount: loans.installmentCount,
          borrower: { id: users.id, name: users.name },
          installment: installments,
        })
        .from(loans)
        .innerJoin(users, eq(users.id, loans.borrowerId))
        .innerJoin(installments, eq(installments.loanId, loans.id))
        .where(eq(loans.status, "active"))
        .orderBy(asc(loans.id), asc(installments.seq))
        .all();

      const principalByLoan = new Map<number, number>();
      const overdueByLoan = new Map<
        number,
        { loanId: number; borrower: { id: number; name: string }; daysLate: number; overdueCount: number; owedSatang: number; oldestDueDate: string }
      >();
      const dueSoon: {
        loanId: number;
        installmentId: number;
        seq: number;
        installmentCount: number;
        borrower: { id: number; name: string };
        dueDate: string;
        days: number;
        owedSatang: number;
      }[] = [];
      let stillOwedSatang = 0;
      let overdueSatang = 0;

      for (const { loanId, principalSatang, installmentCount, borrower, installment } of rows) {
        principalByLoan.set(loanId, principalSatang);
        stillOwedSatang += owedSatang(installment);
        const state = dueState(installment, nowMs);

        if (state.kind === "overdue") {
          overdueSatang += state.owedSatang;
          const entry = overdueByLoan.get(loanId);
          // Instalments come in schedule order, so the first overdue one is the oldest and the most days late.
          if (entry) {
            entry.overdueCount += 1;
            entry.owedSatang += state.owedSatang;
          } else {
            overdueByLoan.set(loanId, {
              loanId,
              borrower,
              daysLate: state.days,
              overdueCount: 1,
              owedSatang: state.owedSatang,
              oldestDueDate: installment.dueDate,
            });
          }
          continue;
        }

        const days = daysUntilDue(state, DASHBOARD_DUE_DAYS);
        if (days !== null) {
          dueSoon.push({
            loanId,
            installmentId: installment.id,
            seq: installment.seq,
            installmentCount,
            borrower,
            dueDate: installment.dueDate,
            days,
            owedSatang: owedSatang(installment),
          });
        }
      }

      const { startMs, endMs } = bangkokMonthRange(nowMs);
      const collected = db
        .select({ total: sum(payments.amountSatang) })
        .from(payments)
        .where(
          and(
            eq(payments.status, "approved"),
            gte(payments.transferredAt, new Date(startMs)),
            lt(payments.transferredAt, new Date(endMs)),
          ),
        )
        .get();

      const pendingCount = db.select({ n: count() }).from(payments).where(eq(payments.status, "pending")).get()?.n ?? 0;
      const pendingOldest = db
        .select({
          id: payments.id,
          amountSatang: payments.amountSatang,
          createdAt: payments.createdAt,
          loanId: payments.loanId,
          borrower: { id: users.id, name: users.name },
        })
        .from(payments)
        .innerJoin(loans, eq(loans.id, payments.loanId))
        .innerJoin(users, eq(users.id, loans.borrowerId))
        .where(eq(payments.status, "pending"))
        .orderBy(asc(payments.createdAt), asc(payments.id))
        .limit(PENDING_PREVIEW)
        .all()
        .map((p) => ({ ...p, createdAt: p.createdAt.toISOString() }));

      return {
        /** Bangkok date the figures were worked out for. */
        today: bangkokDate(nowMs),
        totals: {
          /** Principal of active loans. */
          lentOutSatang: [...principalByLoan.values()].reduce((a, b) => a + b, 0),
          /** Unpaid instalment amounts on active loans (principal and interest). */
          stillOwedSatang,
          /** Approved payments transferred this Bangkok month. */
          collectedThisMonthSatang: Number(collected?.total ?? 0),
          /** Unpaid amounts on instalments past their due date, on active loans. */
          overdueSatang,
        },
        pendingSlips: { count: pendingCount, oldest: pendingOldest },
        /** One row per loan, most days late first. */
        overdue: [...overdueByLoan.values()].sort((a, b) => b.daysLate - a.daysLate || a.loanId - b.loanId),
        /** Instalments due today or within `dueWindowDays`, soonest first. */
        dueSoon: dueSoon.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.loanId - b.loanId),
        dueWindowDays: DASHBOARD_DUE_DAYS,
      };
    },
  };
}

export type DashboardSummary = ReturnType<ReturnType<typeof dashboardService>["summary"]>;

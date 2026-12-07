import {
  type InstallmentTiming,
  type LoanStatus,
  type LoanTerms,
  type LoanTermsErrorCode,
  loanTermsError,
  openOwedSatang,
  paymentPunctuality,
  planLoan,
} from "@loanshark/shared";
import { and, asc, desc, eq, type SQL } from "drizzle-orm";
import { writeAudit } from "../audit/audit";
import type { Db } from "../db/client";
import { type Installment, type Loan, installments, loans, users } from "../db/schema";
import { listLoanPayments, loanPaidEvents } from "../payments/payments";

export type LoanInputErrorCode = LoanTermsErrorCode | "borrower_not_found" | "borrower_inactive";

/** A loan that cannot be created as asked. `code` is what the API sends back. */
export class LoanInputError extends Error {
  constructor(readonly code: LoanInputErrorCode) {
    super(code);
  }
}

export class LoanNotFoundError extends Error {}

export type NewLoan = LoanTerms & { borrowerId: number; note?: string | null };

type BorrowerRef = { id: number; name: string; phone: string };

/** A loan as the admin sees it in a list. */
function loanSummary(loan: Loan, borrower: BorrowerRef) {
  return {
    id: loan.id,
    borrower,
    principalSatang: loan.principalSatang,
    interestBp: loan.interestBp,
    interestPeriod: loan.interestPeriod,
    totalInterestSatang: loan.totalInterestSatang,
    totalSatang: loan.principalSatang + loan.totalInterestSatang,
    frequency: loan.frequency,
    installmentCount: loan.installmentCount,
    startDate: loan.startDate,
    status: loan.status,
    note: loan.note,
    createdAt: loan.createdAt.toISOString(),
    /** When the loan was settled, written off or cancelled. Null while active. */
    closedAt: loan.closedAt?.toISOString() ?? null,
    /** The write-off or cancel reason, or the note on an early settlement. */
    closedReason: loan.closedReason,
  };
}
export type LoanSummary = ReturnType<typeof loanSummary>;

/** An instalment; `paidOn`/`daysLate` say when a paid one was paid off and how late (null if not paid). */
function installmentView(row: Installment, timing: InstallmentTiming | undefined) {
  return {
    id: row.id,
    seq: row.seq,
    dueDate: row.dueDate,
    amountSatang: row.amountSatang,
    paidSatang: row.paidSatang,
    status: row.status,
    paidOn: timing?.paidOn ?? null,
    daysLate: timing?.daysLate ?? null,
  };
}

/** Loan operations on behalf of an admin. Every change writes an audit entry in the same transaction. */
export function loanService(db: Db, now: () => number) {
  /** Loans joined to the borrower fields every view shows. */
  const loansWithBorrower = () =>
    db
      .select({ loan: loans, borrower: { id: users.id, name: users.name, phone: users.phone } })
      .from(loans)
      .innerJoin(users, eq(users.id, loans.borrowerId));

  const get = (id: number) => {
    const row = loansWithBorrower().where(eq(loans.id, id)).get();
    if (!row) throw new LoanNotFoundError(`no loan ${id}`);
    const schedule = db.select().from(installments).where(eq(installments.loanId, id)).orderBy(asc(installments.seq)).all();
    const summary = loanSummary(row.loan, row.borrower);
    const history = listLoanPayments(db, id);
    const paidSatang = schedule.reduce((sum, i) => sum + i.paidSatang, 0);
    const { timing, stats } = paymentPunctuality(schedule, loanPaidEvents(db, id), now());
    return {
      ...summary,
      /** The schedule's total today. Differs from `totalSatang` (the contract) once the admin edits instalments. */
      scheduleTotalSatang: schedule.reduce((sum, i) => sum + i.amountSatang, 0),
      paidSatang,
      /** Still owed on unpaid and part-paid instalments. For a written-off loan, the amount lost. */
      remainingSatang: openOwedSatang(schedule),
      /** Money received beyond the last instalment, across all payments. The admin has to refund or reassign it. */
      overpaidSatang: history.reduce((sum, p) => sum + p.overpaidSatang, 0),
      /** On-time vs late payments and what is overdue now. */
      punctuality: stats,
      installments: schedule.map((row) => installmentView(row, timing.get(row.id))),
      payments: history,
    };
  };

  return {
    get,

    /** Newest first, optionally for one borrower and/or in one status. */
    list(filter: { borrowerId?: number; status?: LoanStatus } = {}): LoanSummary[] {
      const conditions: SQL[] = [];
      if (filter.borrowerId !== undefined) conditions.push(eq(loans.borrowerId, filter.borrowerId));
      if (filter.status) conditions.push(eq(loans.status, filter.status));
      return loansWithBorrower()
        .where(and(...conditions))
        .orderBy(desc(loans.createdAt), desc(loans.id))
        .all()
        .map((row) => loanSummary(row.loan, row.borrower));
    },

    /** Creates a loan and its whole schedule in one transaction. The borrower must be active. */
    create(actorId: number, { borrowerId, note: rawNote, ...terms }: NewLoan) {
      const termsError = loanTermsError(terms);
      if (termsError) throw new LoanInputError(termsError);
      const plan = planLoan(terms);
      const note = rawNote?.trim() || null;

      const loanId = db.transaction((tx) => {
        // Checked inside the transaction, so a borrower deactivated at the same moment cannot slip through.
        const borrower = tx
          .select({ active: users.active })
          .from(users)
          .where(and(eq(users.id, borrowerId), eq(users.role, "borrower")))
          .get();
        if (!borrower) throw new LoanInputError("borrower_not_found");
        if (!borrower.active) throw new LoanInputError("borrower_inactive");

        const loan = tx
          .insert(loans)
          .values({
            ...terms,
            borrowerId,
            totalInterestSatang: plan.totalInterestSatang,
            status: "active",
            note,
            createdAt: new Date(now()),
          })
          .returning()
          .get();
        tx.insert(installments)
          .values(plan.installments.map((i) => ({ ...i, loanId: loan.id, paidSatang: 0, status: "unpaid" as const })))
          .run();
        writeAudit(tx, {
          actorId,
          action: "loan.created",
          entity: "loan",
          entityId: loan.id,
          data: { borrowerId, ...terms, totalInterestSatang: plan.totalInterestSatang },
          at: now(),
        });
        return loan.id;
      });
      return get(loanId);
    },
  };
}

export type LoanService = ReturnType<typeof loanService>;

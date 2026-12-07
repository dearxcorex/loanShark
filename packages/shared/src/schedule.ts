import { isIsoDate } from "./dates.ts";

export const INTEREST_PERIODS = ["month", "year"] as const;
export type InterestPeriod = (typeof INTEREST_PERIODS)[number];

export const FREQUENCIES = ["daily", "weekly", "monthly"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

/** A loan starts `active`; later it is settled, written off or cancelled. */
export const LOAN_STATUSES = ["active", "settled", "written_off", "cancelled"] as const;
export type LoanStatus = (typeof LOAN_STATUSES)[number];

/**
 * An instalment starts `unpaid`; payments make it `partial`, then `paid`. `closed`: no longer owed, because the loan
 * was settled early for less or cancelled. Paid and closed instalments are locked.
 */
export const INSTALLMENT_STATUSES = ["unpaid", "partial", "paid", "closed"] as const;
export type InstallmentStatus = (typeof INSTALLMENT_STATUSES)[number];

/** Only `approved` payments count towards a loan. Manual payments are approved when recorded. */
export const PAYMENT_STATUSES = ["pending", "approved", "rejected"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/**
 * `slip`: the borrower uploaded a transfer slip. `manual`: the admin recorded cash or another payment.
 * `settlement`: the final amount the admin accepted when settling a loan early.
 */
export const PAYMENT_SOURCES = ["slip", "manual", "settlement"] as const;
export type PaymentSource = (typeof PAYMENT_SOURCES)[number];

/** What the admin chooses when creating a loan. Dates are Bangkok calendar dates, `YYYY-MM-DD`. */
export type LoanTerms = {
  principalSatang: number;
  /** Flat interest rate per `interestPeriod`, in basis points (100 bp = 1%). 0 = no interest. */
  interestBp: number;
  interestPeriod: InterestPeriod;
  frequency: Frequency;
  installmentCount: number;
  startDate: string;
};

export type PlannedInstallment = { seq: number; dueDate: string; amountSatang: number };

export type LoanPlan = {
  totalInterestSatang: number;
  /** Principal + interest: what the borrower repays in total. */
  totalSatang: number;
  installments: PlannedInstallment[];
};

/** Longest schedule allowed (e.g. a daily loan for most of three years). */
export const MAX_INSTALLMENTS = 1_000;
/** Largest principal: 100 million baht. With the rate cap, every total stays an exact safe integer. */
export const MAX_PRINCIPAL_SATANG = 100_000_000_00;
/** Highest rate: 1,000% per period. */
export const MAX_INTEREST_BP = 100_000;

export type LoanTermsErrorCode =
  | "invalid_principal"
  | "invalid_interest"
  | "invalid_installment_count"
  | "invalid_start_date";

/** The first problem with the terms, or null if a loan can be created from them. */
export function loanTermsError(terms: LoanTerms): LoanTermsErrorCode | null {
  const principal = terms.principalSatang;
  if (!Number.isSafeInteger(principal) || principal <= 0 || principal > MAX_PRINCIPAL_SATANG) return "invalid_principal";
  if (!Number.isSafeInteger(terms.interestBp) || terms.interestBp < 0 || terms.interestBp > MAX_INTEREST_BP) {
    return "invalid_interest";
  }
  const n = terms.installmentCount;
  if (!Number.isInteger(n) || n < 1 || n > MAX_INSTALLMENTS) return "invalid_installment_count";
  if (!isIsoDate(terms.startDate)) return "invalid_start_date";
  return null;
}

/**
 * Works out a loan's frozen interest and its instalment schedule. Pure: same terms, same plan.
 * Throws RangeError for terms `loanTermsError` rejects.
 */
export function planLoan(terms: LoanTerms): LoanPlan {
  const error = loanTermsError(terms);
  if (error) throw new RangeError(`${error}: ${JSON.stringify(terms)}`);
  const totalInterestSatang = flatInterest(terms);
  const totalSatang = terms.principalSatang + totalInterestSatang;
  const n = terms.installmentCount;
  // Equal instalments rounded up to whole baht, the last taking what is left. If rounding up would leave the last
  // nothing (100 over 30: 4 × 29 > 100), round down instead. Totals too small for a baht each split in satang.
  const unit = totalSatang >= n * 100 ? 100 : 1;
  const up = Math.ceil(totalSatang / n / unit) * unit;
  const base = totalSatang - up * (n - 1) > 0 ? up : Math.floor(totalSatang / n / unit) * unit;
  const installments = Array.from({ length: n }, (_, i) => ({
    seq: i + 1,
    dueDate: dueDate(terms.startDate, terms.frequency, i + 1),
    amountSatang: i === n - 1 ? totalSatang - base * (n - 1) : base,
  }));
  return { totalInterestSatang, totalSatang, installments };
}

/** Days in a month and in a year when converting a loan's duration into its interest period. */
const DAYS_PER_MONTH = 30;
const DAYS_PER_YEAR = 365;

/**
 * principal × rate × duration (in interest periods), rounded half-up to whole satang. Computed exactly with
 * BigInt as one fraction, so large loans do not lose precision and the result never depends on float rounding.
 */
function flatInterest({ principalSatang, interestBp, interestPeriod, frequency, installmentCount }: LoanTerms): number {
  // Duration in interest periods, as numerator / denominator.
  const [durationNum, durationDen] =
    frequency === "monthly"
      ? [installmentCount, interestPeriod === "month" ? 1 : 12]
      : [installmentCount * (frequency === "weekly" ? 7 : 1), interestPeriod === "month" ? DAYS_PER_MONTH : DAYS_PER_YEAR];
  const num = BigInt(principalSatang) * BigInt(interestBp) * BigInt(durationNum);
  const den = 10_000n * BigInt(durationDen);
  return Number((2n * num + den) / (2n * den));
}

/** The date `steps` instalments after the start date. */
function dueDate(startDate: string, frequency: Frequency, steps: number): string {
  if (frequency === "monthly") return addMonths(startDate, steps);
  return addDays(startDate, frequency === "weekly" ? steps * 7 : steps);
}

function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** `months` after the date, on the same day of the month, or that month's last day if it has no such day. */
function addMonths(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.split("-").map(Number) as [number, number, number];
  const lastDay = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

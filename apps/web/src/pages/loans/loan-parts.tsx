import type { Frequency, InstallmentStatus, InterestPeriod, LoanStatus } from "@loanshark/shared";
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router";
import type { api } from "@/api";
import { Money } from "@/components/money";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatThaiDay } from "@/lib/dates";
import { t } from "@/strings";

const copy = t.loans;

export type LoanSummary = NonNullable<Awaited<ReturnType<typeof api.admin.loans.get>>["data"]>[number];
/** One loan as the admin detail page loads it: summary, schedule, totals paid and payment history. */
export type AdminLoan = NonNullable<Awaited<ReturnType<ReturnType<typeof api.admin.loans>["get"]>>["data"]>;

/**
 * Loan state. Settled is green (done, good); written off is error red; cancelled is neutral grey.
 * Active is the plain outline badge: the normal, ongoing state, not an alert (and not "partial", which
 * means a part-paid instalment).
 */
const loanVariant = {
  active: "outline",
  settled: "success",
  written_off: "destructive",
  cancelled: "neutral",
} as const satisfies Record<LoanStatus, string>;

export function LoanStatusBadge({ status }: { status: LoanStatus }) {
  return (
    <Badge variant={loanVariant[status]} data-status={status}>
      {copy.status[status]}
    </Badge>
  );
}

/** "12 งวด รายเดือน" */
export function termsSummary(count: number, frequency: Frequency) {
  return copy.termsSummary(count, copy.frequency[frequency]);
}

/** Basis points as a percentage with its period, e.g. "1.5% ต่อเดือน", or "ไม่มีดอกเบี้ย". */
export function rateLabel(interestBp: number, period: InterestPeriod) {
  if (interestBp === 0) return copy.noInterest;
  return copy.rate((interestBp / 100).toLocaleString("en-US", { maximumFractionDigits: 2 }), copy.period[period]);
}

type ScheduleRow = {
  seq: number;
  dueDate: string;
  amountSatang: number;
  /** Absent for a preview, where nothing has been paid yet. */
  paidSatang?: number;
  status?: InstallmentStatus;
};

/** The instalment schedule. With statuses (a saved loan) it also shows what has been paid. */
export function ScheduleTable({ rows }: { rows: ScheduleRow[] }) {
  const saved = rows.some((r) => r.status !== undefined);
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-16">{copy.colSeq}</TableHead>
          <TableHead>{copy.colDue}</TableHead>
          <TableHead className="text-right">{copy.colAmount}</TableHead>
          {saved && <TableHead className="text-right">{copy.colPaid}</TableHead>}
          {saved && <TableHead>{copy.colStatus}</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.seq}>
            <TableCell className="font-mono tabular-nums">{row.seq}</TableCell>
            <TableCell>{formatThaiDay(row.dueDate)}</TableCell>
            <TableCell className="text-right">
              <Money satang={row.amountSatang} />
            </TableCell>
            {saved && (
              <TableCell className="text-right">
                <Money satang={row.paidSatang ?? 0} className="text-muted-foreground" />
              </TableCell>
            )}
            {saved && <TableCell>{row.status && <StatusBadge status={row.status} />}</TableCell>}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Principal, interest and total, as label/amount pairs. */
export function LoanTotals({
  principalSatang,
  totalInterestSatang,
  totalSatang,
}: {
  principalSatang: number;
  totalInterestSatang: number;
  totalSatang: number;
}) {
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 text-sm">
      <dt className="text-muted-foreground">{copy.principalAmount}</dt>
      <dd className="text-right">
        <Money satang={principalSatang} />
      </dd>
      <dt className="text-muted-foreground">{copy.totalInterest}</dt>
      <dd className="text-right">
        <Money satang={totalInterestSatang} />
      </dd>
      <dt className="font-medium">{copy.totalAmount}</dt>
      <dd className="text-right">
        <Money satang={totalSatang} className="font-semibold" />
      </dd>
    </dl>
  );
}

export function BackToLoans() {
  return (
    <Button asChild variant="ghost" size="sm" className="-ml-2.5 self-start">
      <Link to="/admin/loans">
        <ArrowLeft aria-hidden />
        {copy.back}
      </Link>
    </Button>
  );
}

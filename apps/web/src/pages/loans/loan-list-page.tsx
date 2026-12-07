import { isOpenInstallment, LOAN_STATUSES, type LoanStatus } from "@loanshark/shared";
import { ChevronRight, Plus } from "lucide-react";
import { type MouseEvent, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "@/api";
import { Money } from "@/components/money";
import { PunctualitySummary } from "@/components/punctuality";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatThaiDay } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { t } from "@/strings";
import type { Borrower } from "../borrowers/borrower-status";
import { type AdminLoan, LoanStatusBadge, type LoanSummary, ScheduleTable, termsSummary } from "./loan-parts";
import { EditScheduleDialog } from "./edit-schedule-dialog";
import { PayInstallmentButton, RecordPaymentRowAction } from "./record-payment-dialog";

const copy = t.loans;

/** Radix Select has no empty value, so "no filter" is this sentinel. */
const ALL = "all";
const isLoanStatus = (value: string | null): value is LoanStatus => (LOAN_STATUSES as readonly (string | null)[]).includes(value);

type ListState = { status: "loading" } | { status: "error" } | { status: "ready"; loans: LoanSummary[] };

export function LoanListPage() {
  const [params, setParams] = useSearchParams();
  const borrowerParam = Number(params.get("borrowerId"));
  const borrowerId = Number.isInteger(borrowerParam) && borrowerParam > 0 ? borrowerParam : undefined;
  const statusParam = params.get("status");
  const status = isLoanStatus(statusParam) ? statusParam : undefined;
  const [state, setState] = useState<ListState>({ status: "loading" });
  const [borrowers, setBorrowers] = useState<Borrower[]>([]);

  useEffect(() => {
    let current = true;
    api.admin.borrowers
      .get({ query: {} })
      .then(({ data }) => current && data && setBorrowers(data))
      .catch(() => {}); // The filter just stays empty; the list itself still works.
    return () => {
      current = false;
    };
  }, []);

  useEffect(() => {
    let current = true;
    setState({ status: "loading" });
    api.admin.loans
      .get({ query: { ...(borrowerId && { borrowerId }), ...(status && { status }) } })
      .then(({ data }) => current && setState(data ? { status: "ready", loans: data } : { status: "error" }))
      .catch(() => current && setState({ status: "error" }));
    return () => {
      current = false;
    };
  }, [borrowerId, status]);

  const setFilter = (key: "borrowerId" | "status", value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === ALL) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );

  /** Updates one row in place after a payment. Filters are left alone, so a loan that just settled stays in view. */
  const replaceLoan = (updated: AdminLoan) =>
    setState((prev) =>
      prev.status === "ready"
        ? { ...prev, loans: prev.loans.map((loan) => (loan.id === updated.id ? updated : loan)) }
        : prev,
    );

  const filtered = borrowerId !== undefined || status !== undefined;

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl">{copy.title}</h1>
        <Button asChild>
          <Link to={borrowerId ? `/admin/loans/new?borrowerId=${borrowerId}` : "/admin/loans/new"}>
            <Plus aria-hidden />
            {copy.add}
          </Link>
        </Button>
      </div>

      <div className="flex flex-wrap gap-4">
        <Field className="w-60">
          <FieldLabel htmlFor="filter-borrower">{copy.filterBorrower}</FieldLabel>
          <Select value={borrowerId ? String(borrowerId) : ALL} onValueChange={(v) => setFilter("borrowerId", v)}>
            <SelectTrigger id="filter-borrower" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{copy.allBorrowers}</SelectItem>
              {borrowers.map((b) => (
                <SelectItem key={b.id} value={String(b.id)}>
                  {b.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field className="w-48">
          <FieldLabel htmlFor="filter-status">{copy.filterStatus}</FieldLabel>
          <Select value={status ?? ALL} onValueChange={(v) => setFilter("status", v)}>
            <SelectTrigger id="filter-status" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{copy.allStatuses}</SelectItem>
              {LOAN_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {copy.status[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      <Card className="p-0">
        {state.status === "loading" && <p className="p-6 text-sm text-muted-foreground">{t.common.loading}</p>}
        {state.status === "error" && (
          <p role="alert" className="p-6 text-sm text-destructive">
            {copy.loadFailed}
          </p>
        )}
        {state.status === "ready" && state.loans.length === 0 && (
          <p className="p-6 text-sm text-muted-foreground">{filtered ? copy.noMatch : copy.empty}</p>
        )}
        {state.status === "ready" && state.loans.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <span className="sr-only">{copy.colExpand}</span>
                </TableHead>
                <TableHead>{copy.colLoan}</TableHead>
                <TableHead>{copy.colBorrower}</TableHead>
                <TableHead className="text-right">{copy.colPrincipal}</TableHead>
                <TableHead className="text-right">{copy.colTotal}</TableHead>
                <TableHead>{copy.colTerms}</TableHead>
                <TableHead>{copy.colStart}</TableHead>
                <TableHead>{copy.colStatus}</TableHead>
                <TableHead>
                  <span className="sr-only">{copy.colActions}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {state.loans.map((loan) => (
                <LoanRow key={loan.id} loan={loan} onChange={replaceLoan} />
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </section>
  );
}

/** Columns in a loan row, so the expanded schedule can span them all. */
const COLUMN_COUNT = 9;

type ScheduleState = { status: "loading" } | { status: "error" } | { status: "ready"; loan: AdminLoan };

/**
 * One loan in the list. Clicking the row (or its chevron) shows the instalment schedule underneath. The list
 * only has summaries, so the schedule loads the first time the row opens; a payment recorded from the row
 * refreshes it.
 */
function LoanRow({ loan, onChange }: { loan: LoanSummary; onChange: (loan: AdminLoan) => void }) {
  const [expanded, setExpanded] = useState(false);
  const [schedule, setSchedule] = useState<ScheduleState | null>(null);

  const load = () => {
    setSchedule({ status: "loading" });
    api.admin
      .loans({ id: loan.id })
      .get()
      .then(({ data }) => setSchedule(data ? { status: "ready", loan: data } : { status: "error" }))
      .catch(() => setSchedule({ status: "error" }));
  };

  const toggle = () => {
    if (!expanded && schedule?.status !== "ready") load();
    setExpanded(!expanded);
  };

  /**
   * The whole row toggles, except its links and buttons, which do their own thing. Clicks from the payment
   * dialog bubble here through React's portal, so only clicks inside the row's own DOM count.
   */
  const onRowClick = (event: MouseEvent<HTMLTableRowElement>) => {
    const target = event.target as HTMLElement;
    if (!event.currentTarget.contains(target) || target.closest("a, button")) return;
    if (window.getSelection()?.toString()) return; // Selecting text, not clicking.
    toggle();
  };

  const changed = (updated: AdminLoan) => {
    setSchedule({ status: "ready", loan: updated });
    onChange(updated);
  };

  const scheduleId = `loan-${loan.id}-schedule`;
  return (
    <>
      <TableRow onClick={onRowClick} className="cursor-pointer">
        <TableCell className="pr-0">
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            aria-expanded={expanded}
            aria-controls={expanded ? scheduleId : undefined}
            aria-label={expanded ? copy.hideSchedule(loan.id) : copy.showSchedule(loan.id)}
            onClick={toggle}
          >
            <ChevronRight aria-hidden className={cn("transition-transform", expanded && "rotate-90")} />
          </Button>
        </TableCell>
        <TableCell>
          <Link to={`/admin/loans/${loan.id}`} className="font-mono font-medium tabular-nums hover:underline">
            {copy.loanNo(loan.id)}
          </Link>
        </TableCell>
        <TableCell>
          <Link to={`/admin/borrowers/${loan.borrower.id}`} className="hover:underline">
            {loan.borrower.name}
          </Link>
        </TableCell>
        <TableCell className="text-right">
          <Money satang={loan.principalSatang} />
        </TableCell>
        <TableCell className="text-right">
          <Money satang={loan.totalSatang} />
        </TableCell>
        <TableCell>{termsSummary(loan.installmentCount, loan.frequency)}</TableCell>
        <TableCell>{formatThaiDay(loan.startDate)}</TableCell>
        <TableCell>
          <LoanStatusBadge status={loan.status} />
        </TableCell>
        <TableCell className="text-right">
          {loan.status === "active" && <RecordPaymentRowAction loanId={loan.id} onChange={changed} />}
        </TableCell>
      </TableRow>
      {expanded && (
        <TableRow id={scheduleId} className="bg-muted/30 hover:bg-muted/30">
          <TableCell colSpan={COLUMN_COUNT} className="p-0">
            <ExpandedSchedule state={schedule} onRetry={load} onChange={changed} />
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

/** The schedule under an expanded row. An active loan's instalments can be edited from here, as on the detail page. */
function ExpandedSchedule({
  state,
  onRetry,
  onChange,
}: {
  state: ScheduleState | null;
  onRetry: () => void;
  onChange: (loan: AdminLoan) => void;
}) {
  if (!state || state.status === "loading") {
    return <p className="px-6 py-4 text-sm text-muted-foreground">{t.common.loading}</p>;
  }
  if (state.status === "error") {
    return (
      <div className="flex items-center gap-3 px-6 py-4 text-sm">
        <p role="alert" className="text-destructive">
          {copy.scheduleLoadFailed}
        </p>
        <Button variant="outline" size="sm" onClick={onRetry}>
          {copy.retry}
        </Button>
      </div>
    );
  }
  const { loan } = state;
  return (
    <div className="flex flex-col gap-2 py-3 pl-12">
      <div className="flex flex-wrap items-center justify-between gap-2 px-2">
        <p className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <span>
            <span className="text-muted-foreground">{copy.colPaid} </span>
            <Money satang={loan.paidSatang} />
          </span>
          <span>
            <span className="text-muted-foreground">{copy.remaining} </span>
            <Money satang={loan.remainingSatang} className="font-semibold" />
          </span>
        </p>
        {loan.status === "active" && <EditScheduleDialog loan={loan} onDone={onChange} />}
      </div>
      <div className="px-2">
        <PunctualitySummary stats={loan.punctuality} />
      </div>
      <ScheduleTable
        rows={loan.installments}
        action={
          loan.status === "active"
            ? (row) =>
                isOpenInstallment(row) && (
                  <PayInstallmentButton loan={loan} seq={row.seq} onRecorded={onChange} />
                )
            : undefined
        }
      />
    </div>
  );
}

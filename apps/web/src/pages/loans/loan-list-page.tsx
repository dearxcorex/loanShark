import { LOAN_STATUSES, type LoanStatus } from "@loanshark/shared";
import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "@/api";
import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatThaiDay } from "@/lib/dates";
import { t } from "@/strings";
import type { Borrower } from "../borrowers/borrower-status";
import { type AdminLoan, LoanStatusBadge, type LoanSummary, termsSummary } from "./loan-parts";
import { RecordPaymentRowAction } from "./record-payment-dialog";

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
                <TableRow key={loan.id}>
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
                    {loan.status === "active" && <RecordPaymentRowAction loanId={loan.id} onChange={replaceLoan} />}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </section>
  );
}

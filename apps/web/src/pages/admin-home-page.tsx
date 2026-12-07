import { ArrowRight, CircleCheck, ReceiptText } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "@/api";
import { useSignedInUser } from "@/auth/session";
import { FormAlert } from "@/components/form-alert";
import { Money } from "@/components/money";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatThaiDateTime, formatThaiDay } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { t } from "@/strings";

const copy = t.adminHome;

type Dashboard = NonNullable<Awaited<ReturnType<typeof api.admin.dashboard.get>>["data"]>;
type PageState = { status: "loading" } | { status: "error" } | { status: "ready"; dashboard: Dashboard };

/** Admin landing page: money totals, slips waiting for review, overdue loans and what comes due this week. */
export function AdminHomePage() {
  const user = useSignedInUser();
  const [state, setState] = useState<PageState>({ status: "loading" });

  const load = useCallback(() => {
    let current = true;
    setState({ status: "loading" });
    api.admin.dashboard
      .get()
      .then(({ data }) => current && setState(data ? { status: "ready", dashboard: data } : { status: "error" }))
      .catch(() => current && setState({ status: "error" }));
    return () => {
      current = false;
    };
  }, []);

  useEffect(load, [load]);

  return (
    <section className="flex flex-col gap-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl">{copy.greeting(user.name)}</h1>
        <p className="text-muted-foreground">
          {state.status === "ready" ? copy.asOf(formatThaiDay(state.dashboard.today)) : t.admin.nav.dashboard}
        </p>
      </div>
      {state.status === "loading" && <p className="text-sm text-muted-foreground">{t.common.loading}</p>}
      {state.status === "error" && (
        <div className="flex flex-col items-start gap-3">
          <FormAlert message={copy.loadFailed} />
          <Button variant="outline" onClick={load}>
            {copy.retry}
          </Button>
        </div>
      )}
      {state.status === "ready" && <DashboardView dashboard={state.dashboard} />}
    </section>
  );
}

function DashboardView({ dashboard }: { dashboard: Dashboard }) {
  const { totals, pendingSlips, overdue, dueSoon, dueWindowDays } = dashboard;
  return (
    <>
      <PendingSlips slips={pendingSlips} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <TotalCard label={copy.totals.lentOut} hint={copy.totals.lentOutHint} satang={totals.lentOutSatang} />
        <TotalCard label={copy.totals.stillOwed} hint={copy.totals.stillOwedHint} satang={totals.stillOwedSatang} />
        <TotalCard
          label={copy.totals.collected}
          hint={copy.totals.collectedHint}
          satang={totals.collectedThisMonthSatang}
          className={totals.collectedThisMonthSatang > 0 ? "text-success" : undefined}
        />
        <TotalCard
          label={copy.totals.overdue}
          hint={copy.totals.overdueHint}
          satang={totals.overdueSatang}
          className={totals.overdueSatang > 0 ? "text-destructive" : undefined}
        />
      </div>

      <DashboardSection title={copy.overdueTitle} count={overdue.length}>
        {overdue.length === 0 ? (
          <EmptyRow message={copy.overdueEmpty} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{copy.colBorrower}</TableHead>
                <TableHead>{copy.colLoan}</TableHead>
                <TableHead>{copy.colDaysLate}</TableHead>
                <TableHead>{copy.colOverdueInstallments}</TableHead>
                <TableHead className="text-right">{copy.colOwed}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {overdue.map((row) => (
                <TableRow key={row.loanId}>
                  <TableCell>
                    <Link to={`/admin/borrowers/${row.borrower.id}`} className="hover:underline">
                      {row.borrower.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <LoanLink id={row.loanId} />
                  </TableCell>
                  <TableCell>
                    <StatusBadge status="overdue" label={copy.daysLate(row.daysLate)} className="tabular-nums" />
                  </TableCell>
                  <TableCell className="tabular-nums">{copy.installments(row.overdueCount)}</TableCell>
                  <TableCell className="text-right">
                    <Money satang={row.owedSatang} className="font-medium" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </DashboardSection>

      <DashboardSection title={copy.dueSoonTitle(dueWindowDays)} count={dueSoon.length}>
        {dueSoon.length === 0 ? (
          <EmptyRow message={copy.dueSoonEmpty(dueWindowDays)} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{copy.colBorrower}</TableHead>
                <TableHead>{copy.colLoan}</TableHead>
                <TableHead>{copy.colInstallment}</TableHead>
                <TableHead>{copy.colDue}</TableHead>
                <TableHead>{copy.colWhen}</TableHead>
                <TableHead className="text-right">{copy.colOwed}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {dueSoon.map((row) => (
                <TableRow key={row.installmentId}>
                  <TableCell>
                    <Link to={`/admin/borrowers/${row.borrower.id}`} className="hover:underline">
                      {row.borrower.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <LoanLink id={row.loanId} />
                  </TableCell>
                  <TableCell className="tabular-nums">{copy.installmentNo(row.seq, row.installmentCount)}</TableCell>
                  <TableCell>{formatThaiDay(row.dueDate)}</TableCell>
                  <TableCell className={cn("tabular-nums", row.days === 0 && "font-medium text-foreground")}>
                    {row.days === 0 ? copy.today : copy.inDays(row.days)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Money satang={row.owedSatang} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </DashboardSection>
    </>
  );
}

function TotalCard({ label, hint, satang, className }: { label: string; hint: string; satang: number; className?: string }) {
  return (
    <Card className="gap-2">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle>
          <Money satang={satang} className={cn("text-2xl font-semibold", className)} />
        </CardTitle>
      </CardHeader>
      <CardContent className="text-xs text-muted-foreground">{hint}</CardContent>
    </Card>
  );
}

/** Slips waiting for review, at the top so they are dealt with first. Links into the review queue. */
function PendingSlips({ slips }: { slips: Dashboard["pendingSlips"] }) {
  if (slips.count === 0) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-success">
        <CircleCheck aria-hidden className="size-4" />
        {copy.slipsEmpty}
      </p>
    );
  }
  const more = slips.count - slips.oldest.length;
  return (
    <Card className="gap-4 border-primary/40">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ReceiptText aria-hidden className="size-4" />
          {copy.slipsWaiting(slips.count)}
        </CardTitle>
        <CardAction>
          <Button asChild size="sm">
            <Link to="/admin/slips">
              {copy.reviewSlips}
              <ArrowRight aria-hidden />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col divide-y divide-border">
        {slips.oldest.map((slip) => (
          <div key={slip.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 first:pt-0 last:pb-0">
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-medium">{slip.borrower.name}</span>
              <LoanLink id={slip.loanId} />
              <span className="text-xs text-muted-foreground">{copy.submittedAt(formatThaiDateTime(new Date(slip.createdAt)))}</span>
            </span>
            <Money satang={slip.amountSatang} />
          </div>
        ))}
        {more > 0 && <p className="pt-2 text-xs text-muted-foreground">{copy.slipsMore(more)}</p>}
      </CardContent>
    </Card>
  );
}

function DashboardSection({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-baseline gap-2 text-lg">
        {title}
        {count > 0 && <span className="font-mono text-sm text-muted-foreground tabular-nums">{count}</span>}
      </h2>
      <Card className="p-0">{children}</Card>
    </section>
  );
}

function EmptyRow({ message }: { message: string }) {
  return <p className="p-6 text-sm text-muted-foreground">{message}</p>;
}

function LoanLink({ id }: { id: number }) {
  return (
    <Link to={`/admin/loans/${id}`} className="font-mono font-medium tabular-nums hover:underline">
      {t.loans.loanNo(id)}
    </Link>
  );
}

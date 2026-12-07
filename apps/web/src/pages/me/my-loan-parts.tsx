import type { InstallmentStatus } from "@loanshark/shared";
import { AlarmClock, ChevronRight, CircleAlert } from "lucide-react";
import { Link } from "react-router";
import type { api } from "@/api";
import { Money } from "@/components/money";
import { StatusBadge } from "@/components/status-badge";
import { Card, CardContent } from "@/components/ui/card";
import { formatThaiDay } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { t } from "@/strings";
import { LoanStatusBadge, termsSummary } from "../loans/loan-parts";

const copy = t.borrowerHome;

export type MyOverview = NonNullable<Awaited<ReturnType<typeof api.me.loans.get>>["data"]>;
export type MyLoanSummary = MyOverview["active"][number];
export type MyAlert = NonNullable<MyOverview["alert"]>;

export function alertHeadline(alert: Pick<MyAlert, "kind" | "days">): string {
  switch (alert.kind) {
    case "due_soon":
      return copy.alert.due_soon(alert.days);
    case "due_today":
      return copy.alert.due_today;
    case "overdue":
      return copy.alert.overdue(alert.days);
  }
}

/**
 * The borrower's most urgent instalment: overdue in error red, due today / due soon as a tangerine highlight.
 * `role="alert"` only for overdue, so screen readers interrupt for what actually needs action.
 */
export function DueAlertBanner({ alert, installmentCount }: { alert: MyAlert; installmentCount?: number }) {
  const overdue = alert.kind === "overdue";
  const Icon = overdue ? CircleAlert : AlarmClock;
  return (
    <Link
      to={`/me/loans/${alert.loanId}`}
      role={overdue ? "alert" : "status"}
      data-kind={alert.kind}
      className={cn(
        "flex items-start gap-3 rounded-card p-4 shadow-card transition-colors",
        overdue ? "bg-destructive-soft text-destructive" : "bg-accent text-accent-foreground",
      )}
    >
      <Icon aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="font-display text-lg font-semibold tracking-display">{alertHeadline(alert)}</p>
        <p className="text-sm text-foreground">
          {copy.alertDetail(
            copy.loanNo(alert.loanId),
            installmentCount ? copy.installmentNo(alert.seq, installmentCount) : copy.dueOn(formatThaiDay(alert.dueDate)),
          )}
        </p>
        <p className="text-sm text-foreground">
          {copy.owed} <Money satang={alert.owedSatang} className="text-base font-semibold" />
        </p>
      </div>
      <ChevronRight aria-hidden className="mt-0.5 size-5 shrink-0 opacity-60" />
    </Link>
  );
}

/**
 * An instalment's badge: "overdue" when the API's due state says so (it is judged by the amount still owed, the same
 * as the banner), otherwise the stored status.
 */
export function InstallmentBadge({ status, due }: { status: InstallmentStatus; due: { kind: string } | null }) {
  return <StatusBadge status={due?.kind === "overdue" ? "overdue" : status} />;
}

/** One loan in the borrower's list. Tapping it opens the schedule. */
export function MyLoanCard({ loan }: { loan: MyLoanSummary }) {
  const active = loan.status === "active";
  return (
    <Link to={`/me/loans/${loan.id}`} className="block rounded-card focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <Card className="gap-3 py-4 transition-colors hover:bg-muted/40">
        <CardContent className="flex flex-col gap-3 px-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">{copy.loanNo(loan.id)}</span>
            <LoanStatusBadge status={loan.status} />
          </div>
          <p className="text-sm text-muted-foreground">{termsSummary(loan.installmentCount, loan.frequency)}</p>
          {loan.alert && (
            <p className={cn("text-sm font-medium", loan.alert.kind === "overdue" ? "text-destructive" : "text-foreground")}>
              {alertHeadline(loan.alert)}
            </p>
          )}
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
            {active ? (
              <>
                <dt className="text-muted-foreground">{copy.remaining}</dt>
                <dd className="text-right">
                  <Money satang={loan.remainingSatang} className="font-semibold" />
                </dd>
                {loan.nextInstallment && (
                  <>
                    <dt className="text-muted-foreground">{copy.nextInstallment}</dt>
                    <dd className="text-right">{formatThaiDay(loan.nextInstallment.dueDate)}</dd>
                  </>
                )}
              </>
            ) : (
              <>
                <dt className="text-muted-foreground">{copy.total}</dt>
                <dd className="text-right">
                  <Money satang={loan.totalSatang} />
                </dd>
              </>
            )}
          </dl>
        </CardContent>
      </Card>
    </Link>
  );
}

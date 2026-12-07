import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "@/api";
import { FormAlert } from "@/components/form-alert";
import { Money } from "@/components/money";
import { LatenessBadge, PunctualitySummary } from "@/components/punctuality";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatThaiDay } from "@/lib/dates";
import { t } from "@/strings";
import { LoanStatusBadge, LoanTotals, rateLabel, termsSummary } from "../loans/loan-parts";
import { DueAlertBanner, InstallmentBadge } from "./my-loan-parts";

const copy = t.borrowerHome;

type MyLoan = NonNullable<Awaited<ReturnType<ReturnType<typeof api.me.loans>["get"]>>["data"]>;
type PageState = { status: "loading" } | { status: "notFound" } | { status: "error" } | { status: "ready"; loan: MyLoan };

/** One of the borrower's loans: alert, totals and the schedule as a phone-friendly list. */
export function MyLoanPage() {
  const id = Number(useParams().id);
  const [state, setState] = useState<PageState>({ status: "loading" });

  useEffect(() => {
    let current = true;
    setState({ status: "loading" });
    if (!Number.isInteger(id) || id < 1) {
      setState({ status: "notFound" });
      return;
    }
    api.me
      .loans({ id })
      .get()
      .then(({ data, error }) => {
        if (!current) return;
        if (data) setState({ status: "ready", loan: data });
        else setState({ status: error?.status === 404 ? "notFound" : "error" });
      })
      .catch(() => current && setState({ status: "error" }));
    return () => {
      current = false;
    };
  }, [id]);

  return (
    <section className="flex flex-col gap-6">
      <Button asChild variant="ghost" size="sm" className="-ml-2.5 self-start">
        <Link to="/me">
          <ArrowLeft aria-hidden />
          {copy.back}
        </Link>
      </Button>
      {state.status === "loading" && <p className="text-sm text-muted-foreground">{t.common.loading}</p>}
      {state.status === "notFound" && <h1 className="text-2xl">{copy.notFound}</h1>}
      {state.status === "error" && <FormAlert message={t.errors.generic} />}
      {state.status === "ready" && <MyLoanDetail loan={state.loan} />}
    </section>
  );
}

function MyLoanDetail({ loan }: { loan: MyLoan }) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl">{copy.loanNo(loan.id)}</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <LoanStatusBadge status={loan.status} />
          <span>{termsSummary(loan.installmentCount, loan.frequency)}</span>
          <span>· {rateLabel(loan.interestBp, loan.interestPeriod)}</span>
        </div>
      </div>

      {loan.alert && <DueAlertBanner alert={loan.alert} installmentCount={loan.installmentCount} />}

      <Card>
        <CardContent className="flex flex-col gap-3">
          <LoanTotals
            principalSatang={loan.principalSatang}
            totalInterestSatang={loan.totalInterestSatang}
            totalSatang={loan.totalSatang}
          />
          {loan.status === "active" && (
            <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 border-t border-border pt-3 text-sm">
              <dt className="text-muted-foreground">{copy.paidOf}</dt>
              <dd className="text-right">
                <Money satang={loan.paidSatang} />
              </dd>
              <dt className="font-medium">{copy.remaining}</dt>
              <dd className="text-right">
                <Money satang={loan.remainingSatang} className="font-semibold" />
              </dd>
            </dl>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t.punctuality.title}</CardTitle>
        </CardHeader>
        <CardContent>
          <PunctualitySummary stats={loan.punctuality} />
        </CardContent>
      </Card>

      <Card className="gap-0 pb-0">
        <CardHeader className="pb-3">
          <CardTitle>{copy.schedule}</CardTitle>
        </CardHeader>
        <ol className="divide-y divide-border border-t border-border">
          {loan.installments.map((row) => (
            <li
              key={row.id}
              className="flex items-center gap-3 px-6 py-3 data-[alert=true]:bg-muted/50"
              data-alert={loan.alert?.installmentId === row.id}
            >
              <span className="w-8 shrink-0 font-mono text-sm tabular-nums text-muted-foreground">{row.seq}</span>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm">{formatThaiDay(row.dueDate)}</span>
                {row.paidSatang > 0 && row.paidSatang < row.amountSatang && (
                  <span className="text-xs text-muted-foreground">
                    {copy.paidOf} <Money satang={row.paidSatang} />
                  </span>
                )}
                {row.paidOn && (
                  <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {t.punctuality.paidOn(formatThaiDay(row.paidOn))}
                    <LatenessBadge daysLate={row.daysLate ?? 0} />
                  </span>
                )}
              </div>
              <div className="flex flex-col items-end gap-1">
                <Money satang={row.amountSatang} className="text-sm" />
                <InstallmentBadge status={row.status} due={row.due} />
              </div>
            </li>
          ))}
        </ol>
      </Card>
    </>
  );
}

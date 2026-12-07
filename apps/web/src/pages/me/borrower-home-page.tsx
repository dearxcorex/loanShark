import { CircleCheck, Upload } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "@/api";
import { useSignedInUser } from "@/auth/session";
import { FormAlert } from "@/components/form-alert";
import { Money } from "@/components/money";
import { PaymentDetailsCard } from "@/components/payment-details-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatThaiDay } from "@/lib/dates";
import { t } from "@/strings";
import { DueAlertBanner, type MyLoanSummary, MyLoanCard, type MyOverview } from "./my-loan-parts";

const copy = t.borrowerHome;

type PageState = { status: "loading" } | { status: "error" } | { status: "ready"; overview: MyOverview };

/** Borrower landing page: the most urgent due alert, the next instalment, active loans, then history. */
export function BorrowerHomePage() {
  const user = useSignedInUser();
  const [state, setState] = useState<PageState>({ status: "loading" });

  const load = useCallback(() => {
    let current = true;
    setState({ status: "loading" });
    api.me.loans
      .get()
      .then(({ data }) => current && setState(data ? { status: "ready", overview: data } : { status: "error" }))
      .catch(() => current && setState({ status: "error" }));
    return () => {
      current = false;
    };
  }, []);

  useEffect(load, [load]);

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-2xl">{copy.greeting(user.name)}</h1>
      {state.status === "loading" && <p className="text-sm text-muted-foreground">{t.common.loading}</p>}
      {state.status === "error" && (
        <div className="flex flex-col items-start gap-3">
          <FormAlert message={copy.loadFailed} />
          <Button variant="outline" onClick={load}>
            {copy.retry}
          </Button>
        </div>
      )}
      {state.status === "ready" && <Overview overview={state.overview} />}
    </section>
  );
}

function Overview({ overview: { alert, active, history } }: { overview: MyOverview }) {
  if (active.length === 0 && history.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{copy.noLoans}</CardTitle>
          <CardDescription>{copy.noLoansDetail}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const alertLoan = alert ? active.find((l) => l.id === alert.loanId) : undefined;
  const next = nextAcrossLoans(active);

  return (
    <>
      {alert ? (
        <DueAlertBanner alert={alert} installmentCount={alertLoan?.installmentCount} />
      ) : (
        active.length > 0 && (
          <p role="status" className="flex items-center gap-2 text-sm text-success">
            <CircleCheck aria-hidden className="size-4" />
            {copy.allClear}
          </p>
        )
      )}

      {next && (
        <Card className="gap-3">
          <CardHeader>
            <CardDescription>{copy.nextInstallment}</CardDescription>
            <CardTitle>
              <Money satang={next.installment.owedSatang} className="text-3xl font-semibold" />
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-1 text-sm text-muted-foreground">
            <span>{copy.dueOn(formatThaiDay(next.installment.dueDate))}</span>
            <Link to={`/me/loans/${next.loan.id}`} className="font-medium text-foreground hover:underline">
              {copy.alertDetail(copy.loanNo(next.loan.id), copy.installmentNo(next.installment.seq, next.loan.installmentCount))}
            </Link>
            <Button asChild size="lg" className="mt-3">
              <Link to={`/me/upload?loan=${next.loan.id}`}>
                <Upload aria-hidden />
                {copy.uploadSlip}
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {active.length > 0 && <PaymentDetailsCard />}

      {active.length > 0 && (
        <LoanSection title={copy.activeLoans}>
          {active.map((loan) => (
            <MyLoanCard key={loan.id} loan={loan} />
          ))}
        </LoanSection>
      )}

      {history.length > 0 && (
        <LoanSection title={copy.history}>
          {history.map((loan) => (
            <MyLoanCard key={loan.id} loan={loan} />
          ))}
        </LoanSection>
      )}
    </>
  );
}

/** The instalment due soonest across all active loans. */
function nextAcrossLoans(active: MyLoanSummary[]) {
  let best: { loan: MyLoanSummary; installment: NonNullable<MyLoanSummary["nextInstallment"]> } | undefined;
  for (const loan of active) {
    const installment = loan.nextInstallment;
    if (installment && (!best || installment.dueDate < best.installment.dueDate)) best = { loan, installment };
  }
  return best;
}

function LoanSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg">{title}</h2>
      {children}
    </section>
  );
}

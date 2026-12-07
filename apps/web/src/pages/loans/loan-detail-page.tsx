import { formatSatang } from "@loanshark/shared";
import { CircleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "@/api";
import { FormAlert } from "@/components/form-alert";
import { Money } from "@/components/money";
import { PunctualitySummary } from "@/components/punctuality";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatThaiDate, formatThaiDay } from "@/lib/dates";
import { t } from "@/strings";
import {
  type AdminLoan,
  BackToLoans,
  LoanStatusBadge,
  LoanTotals,
  rateLabel,
  ScheduleTable,
  termsSummary,
} from "./loan-parts";
import { EditScheduleDialog } from "./edit-schedule-dialog";
import { CancelLoanDialog, SettleDialog, WriteOffDialog } from "./lifecycle-dialogs";
import { PaymentHistory } from "./payment-history";
import { RecordPaymentDialog } from "./record-payment-dialog";

const copy = t.loans;

type PageState = { status: "loading" } | { status: "notFound" } | { status: "error" } | { status: "ready"; loan: AdminLoan };

export function LoanDetailPage() {
  const id = Number(useParams().id);
  const [state, setState] = useState<PageState>({ status: "loading" });

  useEffect(() => {
    let current = true;
    setState({ status: "loading" });
    if (!Number.isInteger(id) || id < 1) {
      setState({ status: "notFound" });
      return;
    }
    api.admin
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
      <BackToLoans />
      {state.status === "loading" && <p className="text-sm text-muted-foreground">{t.common.loading}</p>}
      {state.status === "notFound" && <h1 className="text-2xl">{copy.notFound}</h1>}
      {state.status === "error" && <FormAlert message={t.errors.generic} />}
      {state.status === "ready" && (
        <LoanDetail loan={state.loan} onChange={(loan) => setState({ status: "ready", loan })} />
      )}
    </section>
  );
}

function LoanDetail({ loan, onChange }: { loan: AdminLoan; onChange: (loan: AdminLoan) => void }) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl">
          {copy.title} {copy.loanNo(loan.id)}
        </h1>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <LoanStatusBadge status={loan.status} />
          <Link to={`/admin/borrowers/${loan.borrower.id}`} className="font-medium text-foreground hover:underline">
            {loan.borrower.name}
          </Link>
          <span>{copy.createdOn(formatThaiDate(new Date(loan.createdAt)))}</span>
        </div>
        {loan.status === "active" && <LoanActions loan={loan} onChange={onChange} />}
      </div>

      {loan.status !== "active" && <ClosedNotice loan={loan} />}

      {loan.overpaidSatang > 0 && (
        <p role="alert" className="flex items-start gap-2 rounded-card bg-destructive-soft p-4 text-sm text-destructive">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t.payments.overpaidLoan(formatSatang(loan.overpaidSatang))}
        </p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>{copy.terms}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 text-sm">
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
              <dt className="text-muted-foreground">{copy.interestRate}</dt>
              <dd>{rateLabel(loan.interestBp, loan.interestPeriod)}</dd>
              <dt className="text-muted-foreground">{copy.colTerms}</dt>
              <dd>{termsSummary(loan.installmentCount, loan.frequency)}</dd>
              <dt className="text-muted-foreground">{copy.startDate}</dt>
              <dd>{formatThaiDay(loan.startDate)}</dd>
              {loan.note && (
                <>
                  <dt className="text-muted-foreground">{copy.noteLabel}</dt>
                  <dd className="whitespace-pre-wrap">{loan.note}</dd>
                </>
              )}
            </dl>
            <LoanTotals
              principalSatang={loan.principalSatang}
              totalInterestSatang={loan.totalInterestSatang}
              totalSatang={loan.totalSatang}
            />
            <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 border-t border-border pt-3">
              <dt className="text-muted-foreground">{copy.colPaid}</dt>
              <dd className="text-right">
                <Money satang={loan.paidSatang} />
              </dd>
              {loan.scheduleTotalSatang !== loan.totalSatang && (
                <>
                  <dt className="text-muted-foreground">{copy.scheduleTotal}</dt>
                  <dd className="text-right">
                    <Money satang={loan.scheduleTotalSatang} />
                  </dd>
                </>
              )}
              <dt className="font-medium">{copy.remaining}</dt>
              <dd className="text-right">
                <Money satang={loan.remainingSatang} className="font-semibold" />
              </dd>
            </dl>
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

        <Card className="pb-0">
          <CardHeader>
            <CardTitle>{copy.schedule}</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            <ScheduleTable rows={loan.installments} />
          </CardContent>
        </Card>
      </div>

      <PaymentHistory payments={loan.payments} />
    </>
  );
}

/** What the admin can do with an active loan. Cancel is only offered while no payment has been approved. */
function LoanActions({ loan, onChange }: { loan: AdminLoan; onChange: (loan: AdminLoan) => void }) {
  const hasApprovedPayment = loan.payments.some((p) => p.status === "approved");
  return (
    <div role="group" aria-label={t.lifecycle.actions} className="flex flex-wrap items-center gap-2 pt-2">
      <RecordPaymentDialog loan={loan} onRecorded={onChange} />
      {/* Keyed so its validation (at most what is still owed) follows the latest remaining amount. */}
      <SettleDialog key={loan.remainingSatang} loan={loan} onDone={onChange} />
      <EditScheduleDialog loan={loan} onDone={onChange} />
      <WriteOffDialog loan={loan} onDone={onChange} />
      {!hasApprovedPayment && <CancelLoanDialog loan={loan} onDone={onChange} />}
    </div>
  );
}

/** When and why a settled, written-off or cancelled loan was closed. */
function ClosedNotice({ loan }: { loan: AdminLoan }) {
  const reason = loan.closedReason;
  return (
    <div className="flex flex-col gap-1 rounded-card bg-muted/60 p-4 text-sm">
      {loan.closedAt && (
        <p className="font-medium">
          {t.lifecycle.closedOn(copy.status[loan.status], formatThaiDate(new Date(loan.closedAt)))}
        </p>
      )}
      {reason && (
        <p className="whitespace-pre-wrap text-muted-foreground">
          {loan.status === "settled" ? t.lifecycle.settledNote(reason) : t.lifecycle.closedReason(reason)}
        </p>
      )}
    </div>
  );
}

import { formatSatang } from "@loanshark/shared";
import { ExternalLink, Upload } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "@/api";
import { FormAlert } from "@/components/form-alert";
import { Money } from "@/components/money";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatThaiDateTime } from "@/lib/dates";
import { slipUrl } from "@/lib/slips";
import { t } from "@/strings";

const copy = t.myPayments;

type MyPayment = NonNullable<Awaited<ReturnType<typeof api.me.payments.get>>["data"]>[number];
type PageState = { status: "loading" } | { status: "error" } | { status: "ready"; payments: MyPayment[] };

/** Every payment on the borrower's loans, newest first: slips waiting for review, approved, and rejected with why. */
export function MyPaymentsPage() {
  const [state, setState] = useState<PageState>({ status: "loading" });

  const load = useCallback(() => {
    let current = true;
    setState({ status: "loading" });
    api.me.payments
      .get()
      .then(({ data }) => current && setState(data ? { status: "ready", payments: data } : { status: "error" }))
      .catch(() => current && setState({ status: "error" }));
    return () => {
      current = false;
    };
  }, []);

  useEffect(load, [load]);

  return (
    <section className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl">{copy.title}</h1>
        <Button asChild size="sm">
          <Link to="/me/upload">
            <Upload aria-hidden />
            {t.borrowerHome.uploadSlip}
          </Link>
        </Button>
      </div>
      {state.status === "loading" && <p className="text-sm text-muted-foreground">{t.common.loading}</p>}
      {state.status === "error" && (
        <div className="flex flex-col items-start gap-3">
          <FormAlert message={copy.loadFailed} />
          <Button variant="outline" onClick={load}>
            {t.borrowerHome.retry}
          </Button>
        </div>
      )}
      {state.status === "ready" && state.payments.length === 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{copy.empty}</CardTitle>
            <CardDescription>{copy.emptyDetail}</CardDescription>
          </CardHeader>
        </Card>
      )}
      {state.status === "ready" && state.payments.length > 0 && (
        <ol className="flex flex-col gap-3">
          {state.payments.map((p) => (
            <li key={p.id}>
              <PaymentCard payment={p} />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function PaymentCard({ payment: p }: { payment: MyPayment }) {
  return (
    <Card className="gap-2 px-4 py-4 text-sm">
      <div className="flex items-center justify-between gap-2">
        <Money satang={p.amountSatang} className="text-base font-semibold" />
        <StatusBadge status={p.status} label={p.status === "pending" ? copy.pendingReview : undefined} />
      </div>
      <p className="text-muted-foreground">
        <Link to={`/me/loans/${p.loanId}`} className="font-medium text-foreground hover:underline">
          {t.borrowerHome.loanNo(p.loanId)}
        </Link>{" "}
        · {t.payments.source[p.source]}
      </p>
      <p className="text-muted-foreground">{copy.transferredAt(formatThaiDateTime(new Date(p.transferredAt)))}</p>
      {p.originalAmountSatang !== null && (
        <p className="text-muted-foreground">{copy.corrected(formatSatang(p.originalAmountSatang))}</p>
      )}
      {p.note && <p className="whitespace-pre-wrap">{p.note}</p>}
      {p.status === "rejected" && p.rejectReason && <p className="text-destructive">{copy.rejectReason(p.rejectReason)}</p>}
      {p.hasSlip && (
        <a
          href={slipUrl(p.id)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 self-start font-medium text-foreground hover:underline"
        >
          {copy.viewSlip}
          <ExternalLink aria-hidden className="size-3.5" />
        </a>
      )}
    </Card>
  );
}

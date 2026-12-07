import { ExternalLink } from "lucide-react";
import { formatSatang } from "@loanshark/shared";
import { StatusBadge } from "@/components/status-badge";
import { Money } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatThaiDateTime } from "@/lib/dates";
import { slipUrl } from "@/lib/slips";
import { t } from "@/strings";
import type { AdminLoan } from "./loan-parts";

const copy = t.payments;

/** Every payment on a loan, newest first, with the instalments each one paid and any overpayment flagged. */
export function PaymentHistory({ payments }: { payments: AdminLoan["payments"] }) {
  return (
    <Card className="gap-0 pb-0">
      <CardHeader className="pb-4">
        <CardTitle>{copy.history}</CardTitle>
      </CardHeader>
      {payments.length === 0 ? (
        <CardContent className="pb-6 text-sm text-muted-foreground">{copy.noPayments}</CardContent>
      ) : (
        <ol className="divide-y divide-border border-t border-border">
          {payments.map((p) => (
            <li key={p.id} className="flex flex-col gap-2 px-6 py-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Money satang={p.amountSatang} className="text-base font-semibold" />
                <div className="flex flex-wrap items-center gap-2">
                  {p.overpaidSatang > 0 && (
                    <Badge variant="destructive">{copy.overpaid(formatSatang(p.overpaidSatang))}</Badge>
                  )}
                  <StatusBadge status={p.status} />
                </div>
              </div>
              <p className="text-muted-foreground">
                {formatThaiDateTime(new Date(p.transferredAt))} · {copy.source[p.source]} ·{" "}
                {copy.recordedBy(p.recordedBy.name)}
              </p>
              {p.originalAmountSatang !== null && (
                <p className="text-muted-foreground">{copy.corrected(formatSatang(p.originalAmountSatang))}</p>
              )}
              {p.note && <p className="whitespace-pre-wrap">{p.note}</p>}
              {p.status === "rejected" && p.rejectReason && (
                <p className="text-destructive">{copy.rejectReason(p.rejectReason)}</p>
              )}
              {p.hasSlip && (
                <a
                  href={slipUrl(p.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 self-start font-medium hover:underline"
                >
                  {copy.viewSlip}
                  <ExternalLink aria-hidden className="size-3.5" />
                </a>
              )}
              {p.allocations.length > 0 && (
                <ul className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                  {p.allocations.map((a) => (
                    <li key={a.installmentId}>
                      {copy.installment(a.seq)} <Money satang={a.amountSatang} className="text-foreground" />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

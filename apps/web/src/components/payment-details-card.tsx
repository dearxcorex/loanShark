import { digitsOnly } from "@loanshark/shared";
import { Copy, FileText } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "@/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { type PaymentDetails, paymentQrUrl } from "@/lib/payment-details";
import { t } from "@/strings";

const copy = t.paymentDetails;

/**
 * Where the borrower should transfer money, read-only, with copy buttons for the numbers. Shows nothing while
 * loading, if it cannot load, or if the admin has not set any details yet.
 */
export function PaymentDetailsCard() {
  const [details, setDetails] = useState<PaymentDetails | null>(null);

  useEffect(() => {
    let current = true;
    api["payment-details"]
      .get()
      .then(({ data }) => current && setDetails(data ?? null))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, []);

  if (!details) return null;
  const { bankName, accountName, accountNumber, promptPayId, hasQr, qrMime } = details;
  if (!bankName && !accountName && !accountNumber && !promptPayId && !hasQr) return null;

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle className="text-lg">{copy.title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <dl className="flex flex-col gap-3">
          {bankName && <Row label={copy.bank} value={bankName} />}
          {accountName && <Row label={copy.accountName} value={accountName} />}
          {accountNumber && <Row label={copy.accountNumber} value={accountNumber} copyable />}
          {promptPayId && <Row label={copy.promptPay} value={promptPayId} copyable />}
        </dl>
        {hasQr &&
          (qrMime === "application/pdf" ? (
            <a
              href={paymentQrUrl()}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 font-medium hover:underline"
            >
              <FileText aria-hidden className="size-4" />
              {copy.openQr}
            </a>
          ) : (
            <img
              src={paymentQrUrl()}
              alt={copy.qr}
              className="mx-auto max-h-72 w-full max-w-72 rounded-card border border-border bg-white object-contain"
            />
          ))}
      </CardContent>
    </Card>
  );
}

function Row({ label, value, copyable = false }: { label: string; value: string; copyable?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 flex-col">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className={copyable ? "font-mono text-base tabular-nums" : "text-base"}>{value}</dd>
      </div>
      {copyable && <CopyButton label={label} value={value} />}
    </div>
  );
}

/** Copies just the digits, so it pastes cleanly into a banking app. */
function CopyButton({ label, value }: { label: string; value: string }) {
  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(digitsOnly(value));
      toast.success(copy.copied(label));
    } catch {
      toast.error(copy.copyFailed);
    }
  };
  return (
    <Button type="button" variant="outline" size="sm" onClick={onCopy} aria-label={copy.copy(label)}>
      <Copy aria-hidden />
      {copy.copyButton}
    </Button>
  );
}

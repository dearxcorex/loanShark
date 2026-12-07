import { zodResolver } from "@hookform/resolvers/zod";
import { formatSatang, parseBaht, satangToBahtInput } from "@loanshark/shared";
import { Check, ExternalLink, X } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Link } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { api } from "@/api";
import { FormAlert } from "@/components/form-alert";
import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiErrorCode, apiErrorMessage } from "@/lib/api-errors";
import { formatThaiDateTime } from "@/lib/dates";
import { paymentAmountField } from "@/lib/form-fields";
import { notifyPendingSlipsChanged } from "@/lib/pending-slips";
import { slipUrl } from "@/lib/slips";
import { t } from "@/strings";

const copy = t.slipReview;

type PendingSlip = NonNullable<Awaited<ReturnType<typeof api.admin.payments.pending.get>>["data"]>[number];
type PageState = { status: "loading" } | { status: "error" } | { status: "ready"; slips: PendingSlip[] };

/** What happened to a review request: done, someone else already reviewed it, or a message to show. */
type ReviewOutcome = { kind: "done" } | { kind: "gone" } | { kind: "failed"; code: string | undefined };

const outcomeOf = (data: unknown, error: { status?: unknown; value?: unknown } | null): ReviewOutcome => {
  if (data) return { kind: "done" };
  const code = apiErrorCode(error);
  if (code === "already_reviewed" || error?.status === 404) return { kind: "gone" };
  return { kind: "failed", code };
};

/** The admin's queue of slips waiting for review, oldest first. Each can be approved (amount correctable) or rejected. */
export function SlipReviewPage() {
  const [state, setState] = useState<PageState>({ status: "loading" });

  const load = useCallback(() => {
    let current = true;
    api.admin.payments.pending
      .get()
      .then(({ data }) => current && setState(data ? { status: "ready", slips: data } : { status: "error" }))
      .catch(() => current && setState({ status: "error" }));
    return () => {
      current = false;
    };
  }, []);

  useEffect(load, [load]);

  /** After a review (or finding it already reviewed), drop the slip and refresh the navigation badge. */
  const onReviewed = (id: number, outcome: ReviewOutcome) => {
    if (outcome.kind === "gone") {
      toast.info(copy.alreadyReviewed);
      load();
    } else {
      setState((s) => (s.status === "ready" ? { status: "ready", slips: s.slips.filter((p) => p.id !== id) } : s));
    }
    notifyPendingSlipsChanged();
  };

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl">{copy.title}</h1>
        <p className="text-sm text-muted-foreground">{copy.subtitle}</p>
      </div>
      {state.status === "loading" && <p className="text-sm text-muted-foreground">{t.common.loading}</p>}
      {state.status === "error" && (
        <div className="flex flex-col items-start gap-3">
          <FormAlert message={copy.loadFailed} />
          <Button variant="outline" onClick={() => (setState({ status: "loading" }), load())}>
            {copy.retry}
          </Button>
        </div>
      )}
      {state.status === "ready" && state.slips.length === 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{copy.empty}</CardTitle>
            <CardDescription>{copy.emptyDetail}</CardDescription>
          </CardHeader>
        </Card>
      )}
      {state.status === "ready" && state.slips.length > 0 && (
        <>
          <p className="text-sm font-medium">{copy.pendingCount(state.slips.length)}</p>
          <ol className="flex flex-col gap-6">
            {state.slips.map((slip) => (
              <li key={slip.id}>
                <SlipCard slip={slip} onReviewed={(outcome) => onReviewed(slip.id, outcome)} />
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

function SlipCard({ slip, onReviewed }: { slip: PendingSlip; onReviewed: (outcome: ReviewOutcome) => void }) {
  return (
    <Card className="grid gap-6 p-4 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:p-6">
      <SlipPreview slip={slip} />
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <p className="text-lg font-semibold">{slip.borrower.name}</p>
          <p className="font-mono text-sm text-muted-foreground tabular-nums">{slip.borrower.phone}</p>
          <Link to={`/admin/loans/${slip.loan.id}`} className="self-start text-sm font-medium hover:underline">
            {copy.loan(slip.loan.id)} · <Money satang={slip.loan.principalSatang} />
          </Link>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">{copy.amountEntered}</dt>
          <dd>
            <Money satang={slip.amountSatang} className="text-base font-semibold" />
          </dd>
          <dt className="text-muted-foreground">{copy.transferredAt}</dt>
          <dd>{formatThaiDateTime(new Date(slip.transferredAt))}</dd>
          <dt className="text-muted-foreground">{copy.submittedAt}</dt>
          <dd>{formatThaiDateTime(new Date(slip.createdAt))}</dd>
          {slip.note && (
            <>
              <dt className="text-muted-foreground">{copy.note}</dt>
              <dd className="whitespace-pre-wrap">{slip.note}</dd>
            </>
          )}
        </dl>
        <ApproveForm slip={slip} onReviewed={onReviewed} />
        <RejectDialog slip={slip} onReviewed={onReviewed} />
      </div>
    </Card>
  );
}

/** The slip large enough to read the amount and reference: an image inline, or a PDF embedded. */
function SlipPreview({ slip }: { slip: PendingSlip }) {
  const url = slipUrl(slip.id);
  return (
    <div className="flex flex-col gap-2">
      {slip.slipKind === "pdf" ? (
        <object data={url} type="application/pdf" className="h-[36rem] w-full rounded-card bg-muted">
          <a href={url} target="_blank" rel="noreferrer" className="font-medium hover:underline">
            {copy.openSlip}
          </a>
        </object>
      ) : (
        <a href={url} target="_blank" rel="noreferrer" className="block">
          <img
            src={url}
            alt={copy.slipAlt(slip.borrower.name)}
            className="max-h-[36rem] w-full rounded-card bg-muted object-contain"
          />
        </a>
      )}
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 self-start text-sm font-medium hover:underline"
      >
        {copy.openSlip}
        <ExternalLink aria-hidden className="size-3.5" />
      </a>
    </div>
  );
}

const approveSchema = z.object({ amount: paymentAmountField() });
const rejectSchema = z.object({ reason: z.string().trim().min(1, t.errors.reason_required).max(500) });

/** Approve, with the amount pre-filled from what the borrower entered and editable if the slip says otherwise. */
function ApproveForm({ slip, onReviewed }: { slip: PendingSlip; onReviewed: (outcome: ReviewOutcome) => void }) {
  const inputId = useId();
  const [failure, setFailure] = useState<string | null>(null);
  const form = useForm<z.infer<typeof approveSchema>>({
    resolver: zodResolver(approveSchema),
    defaultValues: { amount: satangToBahtInput(slip.amountSatang) },
  });

  const onSubmit = form.handleSubmit(async ({ amount }) => {
    setFailure(null);
    const { data, error } = await api.admin
      .payments({ id: slip.id })
      .approve.post({ amountSatang: parseBaht(amount) ?? 0 })
      .catch(() => ({ data: null, error: null }));
    const outcome = outcomeOf(data, error);
    if (outcome.kind === "failed") {
      if (outcome.code === "invalid_amount") return form.setError("amount", { message: apiErrorMessage(outcome.code) });
      return setFailure(apiErrorMessage(outcome.code));
    }
    if (data) {
      toast.success(
        data.originalAmountSatang === null ? copy.approved : copy.approvedCorrected(formatSatang(data.amountSatang)),
      );
    }
    onReviewed(outcome);
  });

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-3">
      <FormAlert message={failure} />
      <Controller
        name="amount"
        control={form.control}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor={inputId}>{copy.approveAmount}</FieldLabel>
            <Input
              {...field}
              id={inputId}
              inputMode="decimal"
              autoComplete="off"
              aria-invalid={fieldState.invalid}
              className="font-mono tabular-nums"
            />
            {fieldState.invalid ? (
              <FieldError errors={[fieldState.error]} />
            ) : (
              <FieldDescription>{copy.approveAmountHint}</FieldDescription>
            )}
          </Field>
        )}
      />
      <Button type="submit" disabled={form.formState.isSubmitting}>
        <Check aria-hidden />
        {form.formState.isSubmitting ? copy.approving : copy.approve}
      </Button>
    </form>
  );
}

/** Reject, with a reason the borrower will read. The reason is required. */
function RejectDialog({ slip, onReviewed }: { slip: PendingSlip; onReviewed: (outcome: ReviewOutcome) => void }) {
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const form = useForm<z.infer<typeof rejectSchema>>({ resolver: zodResolver(rejectSchema), defaultValues: { reason: "" } });

  const onOpenChange = (next: boolean) => {
    if (next) {
      setFailure(null);
      form.reset({ reason: "" });
    }
    setOpen(next);
  };

  const onSubmit = form.handleSubmit(async ({ reason }) => {
    setFailure(null);
    const { data, error } = await api.admin
      .payments({ id: slip.id })
      .reject.post({ reason })
      .catch(() => ({ data: null, error: null }));
    const outcome = outcomeOf(data, error);
    if (outcome.kind === "failed") {
      if (outcome.code === "reason_required") return form.setError("reason", { message: apiErrorMessage(outcome.code) });
      return setFailure(apiErrorMessage(outcome.code));
    }
    setOpen(false);
    if (outcome.kind === "done") toast.success(copy.rejected);
    onReviewed(outcome);
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Button variant="outline" onClick={() => onOpenChange(true)}>
        <X aria-hidden />
        {copy.reject}
      </Button>
      <DialogContent>
        <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{copy.rejectTitle}</DialogTitle>
            <DialogDescription>{copy.rejectBody}</DialogDescription>
          </DialogHeader>
          <FormAlert message={failure} />
          <Controller
            name="reason"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={inputId}>{copy.rejectReason}</FieldLabel>
                <Textarea
                  {...field}
                  id={inputId}
                  maxLength={500}
                  rows={3}
                  placeholder={copy.rejectReasonPlaceholder}
                  aria-invalid={fieldState.invalid}
                />
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                {copy.cancel}
              </Button>
            </DialogClose>
            <Button type="submit" variant="destructive" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? copy.rejecting : copy.reject}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

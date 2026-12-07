import { zodResolver } from "@hookform/resolvers/zod";
import {
  allocatePayment,
  bangkokDate,
  formatSatang,
  isIsoDate,
  isValidPaymentAmount,
  openOwedSatang,
  parseBaht,
  payInstallmentsOptions,
  satangToBahtInput,
} from "@loanshark/shared";
import { Banknote } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { api } from "@/api";
import { DatePicker } from "@/components/date-picker";
import { FormAlert } from "@/components/form-alert";
import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiErrorCode, apiErrorMessage, fieldForError } from "@/lib/api-errors";
import { bangkokInstant, bangkokTime, dateToIsoDate, isoDateToDate } from "@/lib/dates";
import { paymentAmountField } from "@/lib/form-fields";
import { t } from "@/strings";
import type { AdminLoan } from "./loan-parts";

const copy = t.payments;

const schema = z.object({
  amount: paymentAmountField(),
  date: z.string().refine(isIsoDate, t.errors.invalid_transferred_at),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, t.errors.invalid_transferred_at),
  note: z.string().max(500),
});
type Form = z.infer<typeof schema>;

/**
 * Records a cash or other slip-less payment. Shows how it will be split across instalments (the same
 * `allocatePayment` the API runs), so the admin sees an overpayment before saving it.
 */
export function RecordPaymentDialog({ loan, onRecorded }: { loan: AdminLoan; onRecorded: (loan: AdminLoan) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <PaymentDialog open={open} setOpen={setOpen} loan={loan} onRecorded={onRecorded}>
      <Button size="sm" onClick={() => setOpen(true)}>
        <Banknote aria-hidden />
        {copy.record}
      </Button>
    </PaymentDialog>
  );
}

/**
 * The same dialog, opened from a row of the loan list. A list row only has the loan's summary, so the button
 * loads the full loan (schedule and what is still owed) first. `onChange` gets the loan after a payment, or the
 * fresh loan when it turns out to be closed already, so the row can catch up.
 */
export function RecordPaymentRowAction({ loanId, onChange }: { loanId: number; onChange: (loan: AdminLoan) => void }) {
  const [open, setOpen] = useState(false);
  const [loan, setLoan] = useState<AdminLoan | null>(null);
  const [loading, setLoading] = useState(false);

  const openForm = async () => {
    setLoading(true);
    const { data } = await api.admin
      .loans({ id: loanId })
      .get()
      .catch(() => ({ data: null, error: null }));
    setLoading(false);
    if (!data) {
      toast.error(copy.loadLoanFailed);
      return;
    }
    if (data.status !== "active") {
      onChange(data);
      toast.error(t.errors.loan_not_active);
      return;
    }
    setLoan(data);
    setOpen(true);
  };

  return (
    <PaymentDialog open={open} setOpen={setOpen} loan={loan} onRecorded={onChange}>
      <Button size="sm" variant="outline" disabled={loading} aria-label={copy.recordFor(loanId)} onClick={openForm}>
        <Banknote aria-hidden />
        {copy.record}
      </Button>
    </PaymentDialog>
  );
}

/**
 * Pays an open instalment from the schedule table. Payments always go to the oldest open instalment first, so
 * the amount filled in is everything still owed up to and including this one; the preview shows which it covers.
 */
export function PayInstallmentButton({
  loan,
  seq,
  onRecorded,
}: {
  loan: AdminLoan;
  seq: number;
  onRecorded: (loan: AdminLoan) => void;
}) {
  const [open, setOpen] = useState(false);
  const amountSatang = openOwedSatang(loan.installments.filter((i) => i.seq <= seq));
  return (
    <PaymentDialog open={open} setOpen={setOpen} loan={loan} onRecorded={onRecorded} amountSatang={amountSatang}>
      <Button
        size="sm"
        variant="outline"
        className="h-7"
        aria-label={copy.payInstallment(seq)}
        onClick={() => setOpen(true)}
      >
        {copy.pay}
      </Button>
    </PaymentDialog>
  );
}

/** The dialog around the form, with its trigger as `children`. Closes itself once the payment is saved. */
function PaymentDialog({
  open,
  setOpen,
  loan,
  onRecorded,
  amountSatang,
  children,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  loan: AdminLoan | null;
  onRecorded: (loan: AdminLoan) => void;
  /** Fills in the amount when the dialog opens. Empty otherwise. */
  amountSatang?: number;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {children}
      {loan && (
        <DialogContent>
          <RecordPaymentForm
            loan={loan}
            amountSatang={amountSatang}
            onRecorded={(updated) => {
              onRecorded(updated);
              setOpen(false);
            }}
          />
        </DialogContent>
      )}
    </Dialog>
  );
}

/** The form inside the dialog. Mounted each time the dialog opens, so it starts at the current time. */
function RecordPaymentForm({
  loan,
  amountSatang,
  onRecorded,
}: {
  loan: AdminLoan;
  amountSatang?: number;
  onRecorded: (loan: AdminLoan) => void;
}) {
  const [failure, setFailure] = useState<string | null>(null);
  const form = useForm<Form>({ resolver: zodResolver(schema), defaultValues: defaultsNow(amountSatang) });
  const amount = parseBaht(useWatch({ control: form.control, name: "amount" }) ?? "");
  const payOptions = payInstallmentsOptions(loan.installments);
  // The count shown follows the amount, so an amount typed by hand that clears exactly N instalments shows N.
  const payCount = payOptions.find((o) => o.amountSatang === amount)?.count;

  const onSubmit = form.handleSubmit(async (values) => {
    setFailure(null);
    const { data, error } = await api.admin
      .loans({ id: loan.id })
      .payments.post({
        amountSatang: parseBaht(values.amount) ?? 0,
        transferredAt: bangkokInstant(values.date, values.time),
        note: values.note.trim() || null,
      })
      .catch(() => ({ data: null, error: null }));
    if (!data) {
      const code = apiErrorCode(error);
      const field = code ? fieldForError[code] : undefined;
      if (field === "amount" || field === "date") form.setError(field, { message: apiErrorMessage(code) });
      else setFailure(apiErrorMessage(code));
      return;
    }
    onRecorded(data.loan);
    if (data.payment.overpaidSatang > 0) toast.warning(copy.savedOverpaid(formatSatang(data.payment.overpaidSatang)));
    else toast.success(data.loan.status === "settled" ? copy.savedSettled : copy.saved);
  });

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{copy.recordTitle}</DialogTitle>
        <DialogDescription>{copy.recordBody}</DialogDescription>
      </DialogHeader>
      <FormAlert message={failure} />
      <FieldGroup>
        {payOptions.length > 1 && (
          <Field>
            <FieldLabel htmlFor="payment-count">{copy.payCount}</FieldLabel>
            <Select
              value={payCount ? String(payCount) : ""}
              onValueChange={(v) => {
                const option = payOptions.find((o) => o.count === Number(v));
                if (option) form.setValue("amount", satangToBahtInput(option.amountSatang), { shouldValidate: true });
              }}
            >
              <SelectTrigger id="payment-count" className="w-full">
                <SelectValue placeholder={copy.payCountPlaceholder} />
              </SelectTrigger>
              <SelectContent>
                {payOptions.map((o) => (
                  <SelectItem key={o.count} value={String(o.count)}>
                    {copy.payCountOption(o.count, o.throughSeq, formatSatang(o.amountSatang))}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        <Controller
          name="amount"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor="payment-amount">{copy.amount}</FieldLabel>
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-auto p-0"
                  onClick={() =>
                    form.setValue("amount", satangToBahtInput(loan.remainingSatang), { shouldValidate: true })
                  }
                >
                  {copy.payRemaining}
                </Button>
              </div>
              <Input
                {...field}
                id="payment-amount"
                inputMode="decimal"
                autoComplete="off"
                placeholder={copy.amountPlaceholder(formatSatang(loan.remainingSatang))}
                aria-invalid={fieldState.invalid}
                className="font-mono tabular-nums"
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <div className="grid grid-cols-[minmax(0,1fr)_8rem] gap-4">
          <Controller
            name="date"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="payment-date">{copy.date}</FieldLabel>
                <DatePicker
                  id="payment-date"
                  value={field.value ? isoDateToDate(field.value) : undefined}
                  onChange={(date) => field.onChange(date ? dateToIsoDate(date) : "")}
                />
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />
          <Controller
            name="time"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="payment-time">{copy.time}</FieldLabel>
                <Input
                  {...field}
                  id="payment-time"
                  type="time"
                  aria-invalid={fieldState.invalid}
                  className="font-mono tabular-nums"
                />
              </Field>
            )}
          />
        </div>
        <Controller
          name="note"
          control={form.control}
          render={({ field }) => (
            <Field>
              <FieldLabel htmlFor="payment-note">{copy.note}</FieldLabel>
              <Input
                {...field}
                id="payment-note"
                maxLength={500}
                autoComplete="off"
                placeholder={copy.notePlaceholder}
              />
            </Field>
          )}
        />
        {amount !== null && isValidPaymentAmount(amount) && (
          <AllocationPreview loan={loan} amountSatang={amount} />
        )}
      </FieldGroup>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            {copy.cancel}
          </Button>
        </DialogClose>
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? copy.saving : copy.save}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Now, in Bangkok, as the form's starting values, with the amount filled in if one is given. */
function defaultsNow(amountSatang?: number): Form {
  const now = Date.now();
  const amount = amountSatang === undefined ? "" : satangToBahtInput(amountSatang);
  return { amount, date: bangkokDate(now), time: bangkokTime(now), note: "" };
}

function AllocationPreview({ loan, amountSatang }: { loan: AdminLoan; amountSatang: number }) {
  const { allocations, overpaidSatang } = allocatePayment(loan.installments, amountSatang);
  const settles = amountSatang >= loan.remainingSatang;
  return (
    <div aria-live="polite" className="flex flex-col gap-2 rounded-card bg-muted/60 p-3 text-sm">
      <p className="font-medium">{copy.allocationPreview}</p>
      {allocations.length > 0 && (
        <ul className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1">
          {allocations.map((a) => (
            <li key={a.installmentId} className="contents">
              <span className="text-muted-foreground">{copy.installment(a.seq)}</span>
              <Money satang={a.amountSatang} className="text-right" />
            </li>
          ))}
        </ul>
      )}
      {settles && <p className="text-success">{copy.settlesLoan}</p>}
      {overpaidSatang > 0 && <p className="text-destructive">{copy.overpaidPreview(formatSatang(overpaidSatang))}</p>}
    </div>
  );
}

import { zodResolver } from "@hookform/resolvers/zod";
import { bangkokDate, formatSatang, isIsoDate, parseBaht, satangToBahtInput } from "@loanshark/shared";
import { Ban, CircleCheckBig, FileX2 } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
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
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiErrorCode, apiErrorMessage, fieldForError } from "@/lib/api-errors";
import { bangkokInstant, bangkokTime, dateToIsoDate, isoDateToDate } from "@/lib/dates";
import { t } from "@/strings";
import type { AdminLoan } from "./loan-parts";

const copy = t.lifecycle;

type Props = { loan: AdminLoan; onDone: (loan: AdminLoan) => void };

type Outcome = { loan: AdminLoan } | { code: string | undefined; message: string };

/** An API call's outcome: the updated loan, or the Thai message to show. */
async function attempt<T extends { data: AdminLoan | null; error: unknown }>(call: Promise<T>): Promise<Outcome> {
  const { data, error } = await call.catch(() => ({ data: null, error: null }));
  if (data) return { loan: data };
  const code = apiErrorCode(error as { value?: unknown } | null);
  return { code, message: apiErrorMessage(code) };
}

/** The shared frame of the lifecycle dialogs: trigger button, title and description. */
function ActionDialog({
  trigger,
  title,
  description,
  open,
  onOpenChange,
  children,
}: {
  trigger: ReactNode;
  title: string;
  description: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {trigger}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

function Footer({ submitting, confirm, destructive }: { submitting: boolean; confirm: string; destructive?: boolean }) {
  return (
    <DialogFooter>
      <DialogClose asChild>
        <Button type="button" variant="outline">
          {copy.cancel}
        </Button>
      </DialogClose>
      <Button type="submit" variant={destructive ? "destructive" : "default"} disabled={submitting}>
        {submitting ? copy.saving : confirm}
      </Button>
    </DialogFooter>
  );
}

const settleSchema = (remainingSatang: number) =>
  z.object({
    amount: z.string().refine((v) => {
      const satang = parseBaht(v);
      return satang !== null && satang <= remainingSatang;
    }, copy.settleAmountInvalid(formatSatang(remainingSatang))),
    date: z.string().refine(isIsoDate, t.errors.invalid_transferred_at),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, t.errors.invalid_transferred_at),
    note: z.string().max(500),
  });
type SettleForm = z.infer<ReturnType<typeof settleSchema>>;

const settleDefaults = (loan: AdminLoan): SettleForm => {
  const now = Date.now();
  return { amount: satangToBahtInput(loan.remainingSatang), date: bangkokDate(now), time: bangkokTime(now), note: "" };
};

/** Settle early: the admin enters the final amount received, sees the discount, and confirms. */
export function SettleDialog({ loan, onDone }: Props) {
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const form = useForm<SettleForm>({ resolver: zodResolver(settleSchema(loan.remainingSatang)), defaultValues: settleDefaults(loan) });
  const amount = parseBaht(useWatch({ control: form.control, name: "amount" }) ?? "");

  const onOpenChange = (next: boolean) => {
    if (next) {
      setFailure(null);
      form.reset(settleDefaults(loan));
    }
    setOpen(next);
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setFailure(null);
    const result = await attempt(
      api.admin.loans({ id: loan.id }).settle.post({
        amountSatang: parseBaht(values.amount) ?? 0,
        transferredAt: bangkokInstant(values.date, values.time),
        note: values.note.trim() || null,
      }),
    );
    if ("message" in result) {
      const field = result.code ? fieldForError[result.code] : undefined;
      if (field === "amount" || field === "date") return form.setError(field, { message: result.message });
      return setFailure(result.message);
    }
    onDone(result.loan);
    setOpen(false);
    toast.success(copy.settled);
  });

  return (
    <ActionDialog
      open={open}
      onOpenChange={onOpenChange}
      title={copy.settleTitle}
      description={copy.settleBody}
      trigger={
        <Button size="sm" variant="outline" onClick={() => onOpenChange(true)}>
          <CircleCheckBig aria-hidden />
          {copy.settle}
        </Button>
      }
    >
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormAlert message={failure} />
        <FieldGroup>
          <Controller
            name="amount"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel htmlFor="settle-amount">{copy.settleAmount}</FieldLabel>
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="h-auto p-0"
                    onClick={() => form.setValue("amount", satangToBahtInput(loan.remainingSatang), { shouldValidate: true })}
                  >
                    {copy.settleFull}
                  </Button>
                </div>
                <Input
                  {...field}
                  id="settle-amount"
                  inputMode="decimal"
                  autoComplete="off"
                  aria-invalid={fieldState.invalid}
                  className="font-mono tabular-nums"
                />
                <FieldDescription>{copy.settleAmountHint}</FieldDescription>
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />
          {amount !== null && amount > 0 && (
            <div className="grid grid-cols-[minmax(0,1fr)_8rem] gap-4">
              <Controller
                name="date"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="settle-date">{t.payments.date}</FieldLabel>
                    <DatePicker
                      id="settle-date"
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
                    <FieldLabel htmlFor="settle-time">{t.payments.time}</FieldLabel>
                    <Input {...field} id="settle-time" type="time" aria-invalid={fieldState.invalid} className="font-mono tabular-nums" />
                  </Field>
                )}
              />
            </div>
          )}
          <Controller
            name="note"
            control={form.control}
            render={({ field }) => (
              <Field>
                <FieldLabel htmlFor="settle-note">{copy.settleNote}</FieldLabel>
                <Input {...field} id="settle-note" maxLength={500} autoComplete="off" placeholder={copy.settleNotePlaceholder} />
              </Field>
            )}
          />
          {amount !== null && amount <= loan.remainingSatang && (
            <dl aria-live="polite" className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 rounded-card bg-muted/60 p-3 text-sm">
              <dt className="text-muted-foreground">{copy.settleSummaryRemaining}</dt>
              <dd className="text-right">
                <Money satang={loan.remainingSatang} />
              </dd>
              <dt className="text-muted-foreground">{copy.settleSummaryAmount}</dt>
              <dd className="text-right">
                <Money satang={amount} />
              </dd>
              <dt className="font-medium">{copy.settleSummaryDiscount}</dt>
              <dd className="text-right">
                <Money satang={loan.remainingSatang - amount} className="font-semibold" />
              </dd>
            </dl>
          )}
        </FieldGroup>
        <Footer submitting={form.formState.isSubmitting} confirm={copy.settleConfirm} />
      </form>
    </ActionDialog>
  );
}

/** A dialog that confirms an action with a free-text reason (required for a write-off, optional to cancel). */
function ReasonDialog({
  trigger,
  title,
  description,
  label,
  placeholder,
  required,
  confirm,
  submit,
  onSuccess,
}: {
  trigger: (open: () => void) => ReactNode;
  title: string;
  description: string;
  label: string;
  placeholder: string;
  /** The message shown when a required reason is blank; omit when the reason is optional. */
  required?: string;
  confirm: string;
  submit: (reason: string) => Promise<Outcome>;
  onSuccess: (loan: AdminLoan) => void;
}) {
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const schema = z.object({
    reason: required ? z.string().trim().min(1, required).max(500) : z.string().max(500),
  });
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { reason: "" } });

  const onOpenChange = (next: boolean) => {
    if (next) {
      setFailure(null);
      form.reset({ reason: "" });
    }
    setOpen(next);
  };

  const onSubmit = form.handleSubmit(async ({ reason }) => {
    setFailure(null);
    const result = await submit(reason.trim());
    if ("message" in result) {
      if (result.code === "reason_required" && required) return form.setError("reason", { message: required });
      return setFailure(result.message);
    }
    setOpen(false);
    onSuccess(result.loan);
  });

  return (
    <ActionDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      trigger={trigger(() => onOpenChange(true))}
    >
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormAlert message={failure} />
        <Controller
          name="reason"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={inputId}>{label}</FieldLabel>
              <Textarea
                {...field}
                id={inputId}
                maxLength={500}
                rows={3}
                placeholder={placeholder}
                aria-invalid={fieldState.invalid}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Footer submitting={form.formState.isSubmitting} confirm={confirm} destructive />
      </form>
    </ActionDialog>
  );
}

export function WriteOffDialog({ loan, onDone }: Props) {
  return (
    <ReasonDialog
      trigger={(open) => (
        <Button size="sm" variant="destructive" onClick={open}>
          <FileX2 aria-hidden />
          {copy.writeOff}
        </Button>
      )}
      title={copy.writeOffTitle}
      description={copy.writeOffBody(formatSatang(loan.remainingSatang))}
      label={copy.writeOffReason}
      placeholder={copy.writeOffReasonPlaceholder}
      required={copy.writeOffReasonRequired}
      confirm={copy.writeOffConfirm}
      submit={(reason) => attempt(api.admin.loans({ id: loan.id })["write-off"].post({ reason }))}
      onSuccess={(updated) => {
        onDone(updated);
        toast.success(copy.writtenOff);
      }}
    />
  );
}

/** Only offered while the loan has no approved payments: the API refuses otherwise. */
export function CancelLoanDialog({ loan, onDone }: Props) {
  return (
    <ReasonDialog
      trigger={(open) => (
        <Button size="sm" variant="ghost" onClick={open}>
          <Ban aria-hidden />
          {copy.cancelLoan}
        </Button>
      )}
      title={copy.cancelTitle}
      description={copy.cancelBody}
      label={copy.cancelReason}
      placeholder={copy.cancelReasonPlaceholder}
      confirm={copy.cancelConfirm}
      submit={(reason) => attempt(api.admin.loans({ id: loan.id }).cancel.post({ reason: reason || null }))}
      onSuccess={(updated) => {
        onDone(updated);
        toast.success(copy.cancelled);
      }}
    />
  );
}

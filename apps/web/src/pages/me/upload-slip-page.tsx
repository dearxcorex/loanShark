import { zodResolver } from "@hookform/resolvers/zod";
import {
  bangkokDate,
  formatSatang,
  isIsoDate,
  MAX_UPLOAD_MB,
  parseBaht,
  UPLOAD_ACCEPT,
  satangToBahtInput,
} from "@loanshark/shared";
import { ArrowLeft, Camera, FileText } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { Link, useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { api } from "@/api";
import { DatePicker } from "@/components/date-picker";
import { FormAlert } from "@/components/form-alert";
import { PaymentDetailsCard } from "@/components/payment-details-card";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiErrorCode, apiErrorMessage, fieldForError } from "@/lib/api-errors";
import { bangkokInstant, bangkokTime, dateToIsoDate, isoDateToDate } from "@/lib/dates";
import { paymentAmountField } from "@/lib/form-fields";
import { checkUploadFile } from "@/lib/upload-check";
import { t } from "@/strings";
import type { MyLoanSummary } from "./my-loan-parts";

const copy = t.slipUpload;

const schema = z.object({
  loanId: z.string().min(1, copy.noActiveLoans),
  slip: z.custom<File>((v) => v instanceof File, copy.slipRequired).superRefine(async (file, ctx) => {
    const problem = await checkUploadFile(file);
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  }),
  amount: paymentAmountField(),
  date: z.string().refine(isIsoDate, copy.invalidTransferredAt),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, copy.invalidTransferredAt),
  note: z.string().max(500),
});
type Form = z.infer<typeof schema>;

/** The amount to pre-fill: what is still owed on the loan's next instalment. */
const owedOn = (loan: MyLoanSummary | undefined) =>
  loan?.nextInstallment ? satangToBahtInput(loan.nextInstallment.owedSatang) : "";

type LoansState = { status: "loading" } | { status: "error" } | { status: "ready"; active: MyLoanSummary[] };

/**
 * Borrower sends a transfer slip: pick an active loan, attach the slip (camera or gallery), confirm the amount
 * (pre-filled with the next amount due) and when it was sent. It is saved as pending until the admin reviews it.
 */
export function UploadSlipPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [loans, setLoans] = useState<LoansState>({ status: "loading" });
  const [failure, setFailure] = useState<string | null>(null);
  const form = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { loanId: "", amount: "", note: "", ...nowInBangkok() },
  });

  const loanId = useWatch({ control: form.control, name: "loanId" });
  const amount = parseBaht(useWatch({ control: form.control, name: "amount" }) ?? "");
  const payOptions =
    (loans.status === "ready" ? loans.active.find((l) => String(l.id) === loanId)?.payOptions : undefined) ?? [];
  // The count shown follows the amount, so an amount typed by hand that clears exactly N instalments shows N.
  const payCount = payOptions.find((o) => o.amountSatang === amount)?.count;

  const load = useCallback(() => {
    let current = true;
    setLoans({ status: "loading" });
    api.me.loans
      .get()
      .then(({ data }) => {
        if (!current) return;
        if (!data) return setLoans({ status: "error" });
        setLoans({ status: "ready", active: data.active });
        const wanted = Number(params.get("loan"));
        const loan = data.active.find((l) => l.id === wanted) ?? data.active[0];
        form.setValue("loanId", loan ? String(loan.id) : "");
        form.setValue("amount", owedOn(loan));
      })
      .catch(() => current && setLoans({ status: "error" }));
    return () => {
      current = false;
    };
  }, [form, params]);

  useEffect(load, [load]);

  const onSubmit = form.handleSubmit(async (values) => {
    setFailure(null);
    const { data, error } = await api.me.payments
      .post({
        loanId: Number(values.loanId),
        amountSatang: parseBaht(values.amount) ?? 0,
        transferredAt: bangkokInstant(values.date, values.time),
        slip: values.slip,
        // Omit an empty note: Eden would send `undefined` as the text "undefined" in multipart form data.
        ...(values.note.trim() ? { note: values.note.trim() } : {}),
      })
      .catch(() => ({ data: null, error: null }));
    if (!data) {
      const code = apiErrorCode(error);
      if (code === "not_found" || code === "loan_not_active") {
        setFailure(copy.loanUnavailable);
        load();
        return;
      }
      if (code === "invalid_transferred_at") {
        form.setError("date", { message: copy.invalidTransferredAt });
        return;
      }
      const field = code ? fieldForError[code] : undefined;
      if (field === "amount" || field === "slip") form.setError(field, { message: apiErrorMessage(code) });
      else setFailure(apiErrorMessage(code));
      return;
    }
    toast.success(copy.submitted);
    navigate("/me/history");
  });

  return (
    <section className="flex flex-col gap-6">
      <Button asChild variant="ghost" size="sm" className="-ml-2.5 self-start">
        <Link to="/me">
          <ArrowLeft aria-hidden />
          {t.borrowerHome.back}
        </Link>
      </Button>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl">{copy.title}</h1>
        <p className="text-sm text-muted-foreground">{copy.intro}</p>
      </div>

      {loans.status === "loading" && <p className="text-sm text-muted-foreground">{t.common.loading}</p>}
      {loans.status === "error" && (
        <div className="flex flex-col items-start gap-3">
          <FormAlert message={t.borrowerHome.loadFailed} />
          <Button variant="outline" onClick={load}>
            {t.borrowerHome.retry}
          </Button>
        </div>
      )}
      {loans.status === "ready" && loans.active.length === 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{copy.noActiveLoans}</CardTitle>
            <CardDescription>{t.borrowerHome.noLoansDetail}</CardDescription>
          </CardHeader>
        </Card>
      )}
      {loans.status === "ready" && loans.active.length > 0 && <PaymentDetailsCard />}
      {loans.status === "ready" && loans.active.length > 0 && (
        <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
          <FormAlert message={failure} />
          <FieldGroup>
            <Controller
              name="loanId"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="slip-loan">{copy.loan}</FieldLabel>
                  <Select
                    value={field.value}
                    onValueChange={(value) => {
                      field.onChange(value);
                      const loan = loans.active.find((l) => String(l.id) === value);
                      form.setValue("amount", owedOn(loan), { shouldValidate: true });
                    }}
                  >
                    <SelectTrigger id="slip-loan" className="w-full" aria-invalid={fieldState.invalid}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {loans.active.map((l) => (
                        <SelectItem key={l.id} value={String(l.id)}>
                          {copy.loanOption(t.borrowerHome.loanNo(l.id), formatSatang(l.remainingSatang))}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />

            <Controller
              name="slip"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="slip-file">{copy.slip}</FieldLabel>
                  <SlipPicker
                    file={field.value}
                    invalid={fieldState.invalid}
                    onPick={async (file) => {
                      field.onChange(file);
                      const problem = await checkUploadFile(file);
                      if (problem) form.setError("slip", { message: problem });
                      else form.clearErrors("slip");
                    }}
                  />
                  {fieldState.invalid ? (
                    <FieldError errors={[fieldState.error]} />
                  ) : (
                    <FieldDescription>{copy.slipHint(MAX_UPLOAD_MB)}</FieldDescription>
                  )}
                </Field>
              )}
            />

            {payOptions.length > 1 && (
              <Field>
                <FieldLabel htmlFor="slip-count">{copy.payCount}</FieldLabel>
                <Select
                  value={payCount ? String(payCount) : ""}
                  onValueChange={(v) => {
                    const option = payOptions.find((o) => o.count === Number(v));
                    if (option) form.setValue("amount", satangToBahtInput(option.amountSatang), { shouldValidate: true });
                  }}
                >
                  <SelectTrigger id="slip-count" className="w-full">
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
                  <FieldLabel htmlFor="slip-amount">{copy.amount}</FieldLabel>
                  <Input
                    {...field}
                    id="slip-amount"
                    inputMode="decimal"
                    autoComplete="off"
                    aria-invalid={fieldState.invalid}
                    className="font-mono tabular-nums"
                  />
                  {fieldState.invalid ? (
                    <FieldError errors={[fieldState.error]} />
                  ) : (
                    <FieldDescription>{copy.amountHint}</FieldDescription>
                  )}
                </Field>
              )}
            />

            <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-4">
              <Controller
                name="date"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="slip-date">{copy.date}</FieldLabel>
                    <DatePicker
                      id="slip-date"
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
                    <FieldLabel htmlFor="slip-time">{copy.time}</FieldLabel>
                    <Input {...field} id="slip-time" type="time" aria-invalid={fieldState.invalid} className="font-mono tabular-nums" />
                  </Field>
                )}
              />
            </div>

            <Controller
              name="note"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="slip-note">{copy.note}</FieldLabel>
                  <Input {...field} id="slip-note" maxLength={500} autoComplete="off" placeholder={copy.notePlaceholder} />
                </Field>
              )}
            />
          </FieldGroup>
          <Button type="submit" size="lg" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? copy.submitting : copy.submit}
          </Button>
        </form>
      )}
    </section>
  );
}

function nowInBangkok() {
  const now = Date.now();
  return { date: bangkokDate(now), time: bangkokTime(now) };
}


/**
 * A big tap target that opens the phone's camera/gallery picker, then shows the chosen slip: an image preview,
 * or the file name for a PDF.
 */
function SlipPicker({ file, invalid, onPick }: { file: File | undefined; invalid: boolean; onPick: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) return setPreviewUrl(null);
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <div className="flex flex-col gap-3">
      <input
        ref={input}
        id="slip-file"
        type="file"
        accept={UPLOAD_ACCEPT}
        aria-invalid={invalid}
        className="sr-only"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          if (picked) onPick(picked);
          e.target.value = "";
        }}
      />
      {file && previewUrl && (
        <img
          src={previewUrl}
          alt={copy.slipPreview}
          className="max-h-96 w-full rounded-card border border-border bg-muted object-contain"
        />
      )}
      {file && !previewUrl && (
        <p className="flex items-center gap-2 rounded-card border border-border bg-muted/60 p-3 text-sm">
          <FileText aria-hidden className="size-5 shrink-0 text-muted-foreground" />
          <span className="truncate">{file.name}</span>
        </p>
      )}
      <Button type="button" variant={file ? "outline" : "secondary"} size="lg" onClick={() => input.current?.click()}>
        <Camera aria-hidden />
        {file ? copy.changeSlip : copy.pickSlip}
      </Button>
    </div>
  );
}

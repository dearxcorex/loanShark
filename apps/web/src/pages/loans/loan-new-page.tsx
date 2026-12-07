import { zodResolver } from "@hookform/resolvers/zod";
import {
  bangkokDate,
  FREQUENCIES,
  INTEREST_PERIODS,
  isIsoDate,
  type LoanTerms,
  loanTermsError,
  MAX_INSTALLMENTS,
  MAX_INTEREST_BP,
  MAX_PRINCIPAL_SATANG,
  formatSatang,
  parseBaht,
  parsePercentToBp,
  planLoan,
} from "@loanshark/shared";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { api } from "@/api";
import { DatePicker } from "@/components/date-picker";
import { FormAlert } from "@/components/form-alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiErrorCode, apiErrorMessage, fieldForError } from "@/lib/api-errors";
import { dateToIsoDate, isoDateToDate } from "@/lib/dates";
import { t } from "@/strings";
import type { Borrower } from "../borrowers/borrower-status";
import { BackToLoans, LoanTotals, ScheduleTable } from "./loan-parts";

const copy = t.loans;

/** Mirrors the API's rules (`loanTermsError`), so most mistakes are caught before submitting. */
const schema = z.object({
  borrowerId: z.string().min(1, t.errors.borrower_not_found),
  principal: z.string().refine((v) => {
    const satang = parseBaht(v);
    return satang !== null && satang > 0 && satang <= MAX_PRINCIPAL_SATANG;
  }, t.errors.invalid_principal(formatSatang(MAX_PRINCIPAL_SATANG))),
  interestRate: z.string().refine((v) => {
    const bp = parsePercentToBp(v);
    return bp !== null && bp <= MAX_INTEREST_BP;
  }, t.errors.invalid_interest),
  interestPeriod: z.enum(INTEREST_PERIODS),
  frequency: z.enum(FREQUENCIES),
  installmentCount: z.string().refine((v) => {
    const n = Number(v.trim());
    return /^\d+$/.test(v.trim()) && n >= 1 && n <= MAX_INSTALLMENTS;
  }, t.errors.invalid_installment_count(MAX_INSTALLMENTS)),
  startDate: z.string().refine(isIsoDate, t.errors.invalid_start_date),
  note: z.string().max(500),
});
type Form = z.infer<typeof schema>;

/** The loan terms in the form, or null while they are incomplete or invalid. */
function termsFrom(values: Partial<Form>): LoanTerms | null {
  const principalSatang = parseBaht(values.principal ?? "");
  const interestBp = parsePercentToBp(values.interestRate ?? "");
  const count = values.installmentCount?.trim() ?? "";
  if (principalSatang === null || interestBp === null || !/^\d+$/.test(count)) return null;
  if (!values.interestPeriod || !values.frequency || !values.startDate) return null;
  const terms: LoanTerms = {
    principalSatang,
    interestBp,
    interestPeriod: values.interestPeriod,
    frequency: values.frequency,
    installmentCount: Number(count),
    startDate: values.startDate,
  };
  return loanTermsError(terms) ? null : terms;
}

type BorrowersState = { status: "loading" } | { status: "error" } | { status: "ready"; borrowers: Borrower[] };

export function LoanNewPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [failure, setFailure] = useState<string | null>(null);
  const [borrowers, setBorrowers] = useState<BorrowersState>({ status: "loading" });
  const form = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: {
      borrowerId: params.get("borrowerId") ?? "",
      principal: "",
      interestRate: "0",
      interestPeriod: "month",
      frequency: "monthly",
      installmentCount: "",
      startDate: bangkokDate(Date.now()),
      note: "",
    },
  });

  useEffect(() => {
    let current = true;
    api.admin.borrowers
      .get({ query: {} })
      .then(({ data }) => {
        if (!current) return;
        if (!data) return setBorrowers({ status: "error" });
        // Loans can only be created for active borrowers. A pre-selected one who is not active is cleared,
        // rather than left selected but invisible in the dropdown.
        const active = data.filter((b) => b.active);
        setBorrowers({ status: "ready", borrowers: active });
        const preselected = form.getValues("borrowerId");
        if (preselected && !active.some((b) => String(b.id) === preselected)) form.setValue("borrowerId", "");
      })
      .catch(() => current && setBorrowers({ status: "error" }));
    return () => {
      current = false;
    };
  }, [form]);

  const watched = useWatch({ control: form.control });
  const preview = useMemo(() => {
    const terms = termsFrom(watched);
    return terms ? { terms, plan: planLoan(terms) } : null;
  }, [watched]);

  const onSubmit = form.handleSubmit(async (values) => {
    setFailure(null);
    const terms = termsFrom(values);
    if (!terms) return; // The schema already rejected anything termsFrom would.
    const { data, error } = await api.admin.loans
      .post({ ...terms, borrowerId: Number(values.borrowerId), note: values.note.trim() || null })
      .catch(() => ({ data: null, error: null }));
    if (!data) {
      const code = apiErrorCode(error);
      const field = code ? fieldForError[code] : undefined;
      if (field && field in values) form.setError(field as keyof Form, { message: apiErrorMessage(code) });
      else setFailure(apiErrorMessage(code));
      return;
    }
    toast.success(copy.created);
    navigate(`/admin/loans/${data.id}`);
  });

  return (
    <section className="flex flex-col gap-6">
      <BackToLoans />
      <h1 className="text-2xl">{copy.newTitle}</h1>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <Card>
          <CardContent>
            <form noValidate onSubmit={onSubmit}>
              <FieldGroup>
                <FormAlert message={failure ?? (borrowers.status === "error" ? t.errors.generic : null)} />
                <Controller
                  name="borrowerId"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="loan-borrower">{copy.borrower}</FieldLabel>
                      <Select value={field.value} onValueChange={field.onChange} disabled={borrowers.status !== "ready"}>
                        <SelectTrigger id="loan-borrower" className="w-full" aria-invalid={fieldState.invalid}>
                          <SelectValue placeholder={borrowers.status === "loading" ? t.common.loading : copy.borrowerPlaceholder} />
                        </SelectTrigger>
                        <SelectContent>
                          {borrowers.status === "ready" &&
                            borrowers.borrowers.map((b) => (
                              <SelectItem key={b.id} value={String(b.id)}>
                                {b.name}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                      {borrowers.status === "ready" && borrowers.borrowers.length === 0 && (
                        <FieldDescription>{copy.noActiveBorrowers}</FieldDescription>
                      )}
                      {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                    </Field>
                  )}
                />
                <Controller
                  name="principal"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="loan-principal">{copy.principal}</FieldLabel>
                      <Input
                        {...field}
                        id="loan-principal"
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder={copy.principalPlaceholder}
                        aria-invalid={fieldState.invalid}
                        className="font-mono tabular-nums"
                      />
                      {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                    </Field>
                  )}
                />
                <div className="grid grid-cols-2 gap-4">
                  <Controller
                    name="interestRate"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="loan-rate">{copy.interestRate}</FieldLabel>
                        <Input
                          {...field}
                          id="loan-rate"
                          inputMode="decimal"
                          autoComplete="off"
                          aria-invalid={fieldState.invalid}
                          className="font-mono tabular-nums"
                        />
                        {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                      </Field>
                    )}
                  />
                  <Controller
                    name="interestPeriod"
                    control={form.control}
                    render={({ field }) => (
                      <Field>
                        <FieldLabel htmlFor="loan-period">{copy.interestPeriod}</FieldLabel>
                        <Select value={field.value} onValueChange={field.onChange}>
                          <SelectTrigger id="loan-period" className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {INTEREST_PERIODS.map((p) => (
                              <SelectItem key={p} value={p}>
                                {copy.period[p]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </Field>
                    )}
                  />
                </div>
                <FieldDescription className="-mt-4">{copy.interestHint}</FieldDescription>
                <div className="grid grid-cols-2 gap-4">
                  <Controller
                    name="frequency"
                    control={form.control}
                    render={({ field }) => (
                      <Field>
                        <FieldLabel htmlFor="loan-frequency">{copy.frequencyLabel}</FieldLabel>
                        <Select value={field.value} onValueChange={field.onChange}>
                          <SelectTrigger id="loan-frequency" className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {FREQUENCIES.map((f) => (
                              <SelectItem key={f} value={f}>
                                {copy.frequency[f]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </Field>
                    )}
                  />
                  <Controller
                    name="installmentCount"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="loan-count">{copy.installmentCount}</FieldLabel>
                        <Input
                          {...field}
                          id="loan-count"
                          inputMode="numeric"
                          autoComplete="off"
                          aria-invalid={fieldState.invalid}
                          className="font-mono tabular-nums"
                        />
                        {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                      </Field>
                    )}
                  />
                </div>
                <Controller
                  name="startDate"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="loan-start">{copy.startDate}</FieldLabel>
                      <DatePicker
                        id="loan-start"
                        value={field.value ? isoDateToDate(field.value) : undefined}
                        onChange={(date) => field.onChange(date ? dateToIsoDate(date) : "")}
                      />
                      <FieldDescription>{copy.startDateHint}</FieldDescription>
                      {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                    </Field>
                  )}
                />
                <Controller
                  name="note"
                  control={form.control}
                  render={({ field }) => (
                    <Field>
                      <FieldLabel htmlFor="loan-note">{copy.note}</FieldLabel>
                      <Input {...field} id="loan-note" maxLength={500} autoComplete="off" />
                    </Field>
                  )}
                />
                <Button type="submit" className="self-start" disabled={form.formState.isSubmitting}>
                  {form.formState.isSubmitting ? copy.creating : copy.create}
                </Button>
              </FieldGroup>
            </form>
          </CardContent>
        </Card>

        <Card aria-live="polite">
          <CardHeader>
            <CardTitle>{copy.preview}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            {preview ? (
              <>
                <LoanTotals
                  principalSatang={preview.terms.principalSatang}
                  totalInterestSatang={preview.plan.totalInterestSatang}
                  totalSatang={preview.plan.totalSatang}
                />
                <ScheduleTable rows={preview.plan.installments} />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{copy.previewEmpty}</p>
            )}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}

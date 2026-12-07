import { zodResolver } from "@hookform/resolvers/zod";
import {
  checkPaymentDetails,
  MAX_UPLOAD_MB,
  UPLOAD_ACCEPT,
} from "@loanshark/shared";
import { FileText, ImageUp, Trash2, Undo2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Controller, type Control, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { api } from "@/api";
import { FormAlert } from "@/components/form-alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { apiErrorCode, apiErrorMessage, fieldForError } from "@/lib/api-errors";
import { type PaymentDetails, paymentQrUrl } from "@/lib/payment-details";
import { checkUploadFile } from "@/lib/upload-check";
import { t } from "@/strings";

const copy = t.settings;

const schema = z
  .object({ bankName: z.string(), accountName: z.string(), accountNumber: z.string(), promptPayId: z.string() })
  .superRefine((values, ctx) => {
    const checked = checkPaymentDetails(values);
    if (!checked.ok) {
      ctx.addIssue({ code: "custom", path: [fieldForError[checked.error]!], message: apiErrorMessage(checked.error) });
    }
  });
type Form = z.infer<typeof schema>;

const toForm = (d: PaymentDetails): Form => ({
  bankName: d.bankName ?? "",
  accountName: d.accountName ?? "",
  accountNumber: d.accountNumber ?? "",
  promptPayId: d.promptPayId ?? "",
});

type PageState = { status: "loading" } | { status: "error" } | { status: "ready"; details: PaymentDetails; version: number };

/** Admin settings. For now just the payment details borrowers see: bank account, PromptPay and its QR image. */
export function SettingsPage() {
  const [state, setState] = useState<PageState>({ status: "loading" });

  const load = useCallback(() => {
    let current = true;
    setState({ status: "loading" });
    api["payment-details"]
      .get()
      .then(({ data }) => current && setState(data ? { status: "ready", details: data, version: Date.now() } : { status: "error" }))
      .catch(() => current && setState({ status: "error" }));
    return () => {
      current = false;
    };
  }, []);

  useEffect(load, [load]);

  return (
    <section className="flex max-w-xl flex-col gap-6">
      <h1 className="text-2xl">{copy.title}</h1>
      {state.status === "loading" && <p className="text-sm text-muted-foreground">{t.common.loading}</p>}
      {state.status === "error" && (
        <div className="flex flex-col items-start gap-3">
          <FormAlert message={copy.loadFailed} />
          <Button variant="outline" onClick={load}>
            {copy.retry}
          </Button>
        </div>
      )}
      {state.status === "ready" && (
        <PaymentDetailsForm
          key={state.version}
          details={state.details}
          qrVersion={state.version}
          onSaved={(details) => setState({ status: "ready", details, version: Date.now() })}
        />
      )}
    </section>
  );
}

function PaymentDetailsForm({
  details,
  qrVersion,
  onSaved,
}: {
  details: PaymentDetails;
  qrVersion: number;
  onSaved: (details: PaymentDetails) => void;
}) {
  const [failure, setFailure] = useState<string | null>(null);
  const [qr, setQr] = useState<File | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [removeQr, setRemoveQr] = useState(false);
  const form = useForm<Form>({ resolver: zodResolver(schema), defaultValues: toForm(details) });

  const onSubmit = form.handleSubmit(async (values) => {
    if (qrError) return;
    setFailure(null);
    const { data, error } = await api.admin.settings["payment-details"]
      .put({ ...values, ...(qr ? { qr } : removeQr ? { removeQr: "true" } : {}) })
      .catch(() => ({ data: null, error: null }));
    if (!data) {
      const code = apiErrorCode(error);
      if (code === "invalid_file_type" || code === "file_too_large") setQrError(apiErrorMessage(code));
      else {
        const field = code ? fieldForError[code] : undefined;
        if (field && field in values) form.setError(field as keyof Form, { message: apiErrorMessage(code) });
        else setFailure(apiErrorMessage(code));
      }
      return;
    }
    toast.success(copy.saved);
    onSaved(data);
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{copy.paymentTitle}</CardTitle>
        <CardDescription>{copy.paymentIntro}</CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={onSubmit}>
          <FieldGroup>
            <FormAlert message={failure} />
            <TextField control={form.control} name="bankName" label={copy.bankName} placeholder={copy.bankNamePlaceholder} />
            <TextField control={form.control} name="accountName" label={copy.accountName} />
            <TextField
              control={form.control}
              name="accountNumber"
              label={copy.accountNumber}
              placeholder={copy.accountNumberPlaceholder}
              numeric
            />
            <TextField control={form.control} name="promptPayId" label={copy.promptPayId} hint={copy.promptPayIdHint} numeric />
            <QrField
              current={details.hasQr && !removeQr ? { mime: details.qrMime, version: qrVersion } : null}
              pendingRemoval={details.hasQr && removeQr && !qr}
              file={qr}
              error={qrError}
              onPick={async (file) => {
                setQr(file);
                setQrError(await checkUploadFile(file));
              }}
              onRemove={() => {
                setQr(null);
                setQrError(null);
                setRemoveQr(true);
              }}
              onUndoRemove={() => setRemoveQr(false)}
            />
            <Button type="submit" className="self-start" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? copy.saving : copy.save}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}

function TextField({
  control,
  name,
  label,
  placeholder,
  hint,
  numeric = false,
}: {
  control: Control<Form>;
  name: keyof Form;
  label: string;
  placeholder?: string;
  hint?: string;
  numeric?: boolean;
}) {
  const id = `settings-${name}`;
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid}>
          <FieldLabel htmlFor={id}>{label}</FieldLabel>
          <Input
            {...field}
            id={id}
            autoComplete="off"
            placeholder={placeholder}
            aria-invalid={fieldState.invalid}
            {...(numeric && { inputMode: "numeric" as const, className: "font-mono tabular-nums" })}
          />
          {fieldState.invalid ? <FieldError errors={[fieldState.error]} /> : hint && <FieldDescription>{hint}</FieldDescription>}
        </Field>
      )}
    />
  );
}


/** Shows the current (or newly picked) QR image, with buttons to pick another or remove it. */
function QrField({
  current,
  pendingRemoval,
  file,
  error,
  onPick,
  onRemove,
  onUndoRemove,
}: {
  current: { mime: PaymentDetails["qrMime"]; version: number } | null;
  pendingRemoval: boolean;
  file: File | null;
  error: string | null;
  onPick: (file: File) => void;
  onRemove: () => void;
  onUndoRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) return setPreviewUrl(null);
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const shownImage = file ? previewUrl : current && current.mime !== "application/pdf" ? paymentQrUrl(current.version) : null;
  const shownFileName = file && !previewUrl ? file.name : !file && current?.mime === "application/pdf" ? "PDF" : null;
  const hasQr = Boolean(file || current);

  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor="settings-qr">{copy.qr}</FieldLabel>
      <input
        ref={input}
        id="settings-qr"
        type="file"
        accept={UPLOAD_ACCEPT}
        aria-invalid={Boolean(error)}
        className="sr-only"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          if (picked) onPick(picked);
          e.target.value = "";
        }}
      />
      {shownImage && (
        <img
          src={shownImage}
          alt={copy.qr}
          className="max-h-64 w-full max-w-64 rounded-card border border-border bg-white object-contain"
        />
      )}
      {shownFileName && (
        <p className="flex items-center gap-2 rounded-card border border-border bg-muted/60 p-3 text-sm">
          <FileText aria-hidden className="size-5 shrink-0 text-muted-foreground" />
          <span className="truncate">{shownFileName}</span>
        </p>
      )}
      {pendingRemoval && <p className="text-sm text-muted-foreground">{copy.qrWillBeRemoved}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => input.current?.click()}>
          <ImageUp aria-hidden />
          {hasQr ? copy.changeQr : copy.pickQr}
        </Button>
        {hasQr && (
          <Button type="button" variant="ghost" onClick={onRemove}>
            <Trash2 aria-hidden />
            {copy.removeQr}
          </Button>
        )}
        {pendingRemoval && (
          <Button type="button" variant="ghost" onClick={onUndoRemove}>
            <Undo2 aria-hidden />
            {copy.undoRemoveQr}
          </Button>
        )}
      </div>
      {error ? <FieldError errors={[{ message: error }]} /> : <FieldDescription>{copy.qrHint(MAX_UPLOAD_MB)}</FieldDescription>}
    </Field>
  );
}

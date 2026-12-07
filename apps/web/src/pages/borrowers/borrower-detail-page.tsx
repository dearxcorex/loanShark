import { zodResolver } from "@hookform/resolvers/zod";
import { MIN_PASSWORD_LENGTH } from "@loanshark/shared";
import { FileText, KeyRound, Plus, UserCheck, UserX } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useParams } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { api } from "@/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { FormAlert } from "@/components/form-alert";
import { apiErrorCode, apiErrorMessage, fieldForError } from "@/lib/api-errors";
import { formatThaiDate } from "@/lib/dates";
import { t } from "@/strings";
import { BackToList, BorrowerNameField, BorrowerPhoneField, borrowerFieldSchemas } from "./borrower-fields";
import { type Borrower, BorrowerStatus } from "./borrower-status";
import { generateTempPassword, TempPasswordInput } from "./temp-password-input";

const copy = t.borrowers;

/** A loaded borrower, and how to replace it after the server confirms a change. */
type BorrowerProps = { borrower: Borrower; onChange: (b: Borrower) => void };

type PageState = { status: "loading" } | { status: "notFound" } | { status: "error" } | { status: "ready"; borrower: Borrower };

export function BorrowerDetailPage() {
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
      .borrowers({ id })
      .get()
      .then(({ data, error }) => {
        if (!current) return;
        if (data) setState({ status: "ready", borrower: data });
        else setState({ status: error?.status === 404 ? "notFound" : "error" });
      })
      .catch(() => current && setState({ status: "error" }));
    return () => {
      current = false;
    };
  }, [id]);

  return (
    <section className="flex max-w-xl flex-col gap-6">
      <BackToList />
      {state.status === "loading" && <p className="text-sm text-muted-foreground">{t.common.loading}</p>}
      {state.status === "notFound" && <h1 className="text-2xl">{copy.notFound}</h1>}
      {state.status === "error" && <FormAlert message={t.errors.generic} />}
      {state.status === "ready" && (
        <BorrowerDetail
          key={state.borrower.id}
          borrower={state.borrower}
          onChange={(borrower) => setState({ status: "ready", borrower })}
        />
      )}
    </section>
  );
}

function BorrowerDetail({ borrower, onChange }: BorrowerProps) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl">{borrower.name}</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <BorrowerStatus borrower={borrower} />
          <span>{copy.since(formatThaiDate(new Date(borrower.createdAt)))}</span>
        </div>
        <div className="flex flex-wrap gap-2 pt-2">
          {borrower.active && (
            <Button asChild size="sm">
              <Link to={`/admin/loans/new?borrowerId=${borrower.id}`}>
                <Plus aria-hidden />
                {t.loans.add}
              </Link>
            </Button>
          )}
          <Button asChild size="sm" variant="outline">
            <Link to={`/admin/loans?borrowerId=${borrower.id}`}>
              <FileText aria-hidden />
              {t.loans.viewLoans}
            </Link>
          </Button>
        </div>
      </div>
      <EditCard borrower={borrower} onChange={onChange} />
      <AccessCard borrower={borrower} onChange={onChange} />
    </>
  );
}

const editSchema = z.object(borrowerFieldSchemas);
type EditForm = z.infer<typeof editSchema>;

function EditCard({ borrower, onChange }: BorrowerProps) {
  const [failure, setFailure] = useState<string | null>(null);
  const form = useForm<EditForm>({
    resolver: zodResolver(editSchema),
    defaultValues: { name: borrower.name, phone: borrower.phone },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setFailure(null);
    const { data, error } = await api.admin
      .borrowers({ id: borrower.id })
      .patch(values)
      .catch(() => ({ data: null, error: null }));
    if (!data) {
      const code = apiErrorCode(error);
      const field = code ? fieldForError[code] : undefined;
      if (field === "name" || field === "phone") form.setError(field, { message: apiErrorMessage(code) });
      else setFailure(apiErrorMessage(code));
      return;
    }
    form.reset({ name: data.name, phone: data.phone });
    onChange(data);
    toast.success(copy.saved);
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.details}</CardTitle>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={onSubmit}>
          <FieldGroup>
            <FormAlert message={failure} />
            <BorrowerNameField control={form.control} />
            <BorrowerPhoneField control={form.control} />
            <Button
              type="submit"
              className="self-start"
              disabled={form.formState.isSubmitting || !form.formState.isDirty}
            >
              {form.formState.isSubmitting ? copy.saving : copy.save}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}

function AccessCard({ borrower, onChange }: BorrowerProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.access}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-3">
        <ResetPasswordDialog borrower={borrower} onChange={onChange} />
        {borrower.active ? (
          <DeactivateDialog borrower={borrower} onChange={onChange} />
        ) : (
          <ReactivateButton borrower={borrower} onChange={onChange} />
        )}
      </CardContent>
    </Card>
  );
}

const resetSchema = z.object({
  password: z.string().min(MIN_PASSWORD_LENGTH, t.errors.weak_password(MIN_PASSWORD_LENGTH)),
});

function ResetPasswordDialog({ borrower, onChange }: BorrowerProps) {
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const form = useForm<z.infer<typeof resetSchema>>({
    resolver: zodResolver(resetSchema),
    defaultValues: { password: "" },
  });
  const passwordError = form.formState.errors.password;

  const onOpenChange = (next: boolean) => {
    if (next) {
      setFailure(null);
      form.reset({ password: generateTempPassword() });
    }
    setOpen(next);
  };

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setFailure(null);
    const { data, error } = await api.admin
      .borrowers({ id: borrower.id })
      ["reset-password"].post({ password })
      .catch(() => ({ data: null, error: null }));
    if (!data) {
      setFailure(apiErrorMessage(apiErrorCode(error)));
      return;
    }
    onChange(data);
    setOpen(false);
    toast.success(copy.resetDone);
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Button variant="outline" onClick={() => onOpenChange(true)}>
        <KeyRound aria-hidden />
        {copy.resetPassword}
      </Button>
      <DialogContent>
        <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{copy.resetTitle}</DialogTitle>
            <DialogDescription>{copy.resetBody}</DialogDescription>
          </DialogHeader>
          <FormAlert message={failure} />
          <Field data-invalid={!!passwordError}>
            <FieldLabel htmlFor="reset-password">{copy.tempPassword}</FieldLabel>
            <TempPasswordInput
              {...form.register("password")}
              id="reset-password"
              aria-invalid={!!passwordError}
              onGenerate={(pw) => form.setValue("password", pw, { shouldValidate: true })}
            />
            {passwordError && <FieldError errors={[passwordError]} />}
          </Field>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                {copy.cancel}
              </Button>
            </DialogClose>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {copy.resetPassword}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Calls deactivate/reactivate, then hands the updated borrower back. Resolves to whether it worked. */
function useSetActive({ borrower, onChange }: BorrowerProps) {
  const [busy, setBusy] = useState(false);
  const run = async (action: "deactivate" | "reactivate") => {
    setBusy(true);
    const { data } = await api.admin
      .borrowers({ id: borrower.id })
      [action].post()
      .catch(() => ({ data: null }));
    setBusy(false);
    if (!data) {
      toast.error(t.errors.generic);
      return false;
    }
    onChange(data);
    toast.success(action === "deactivate" ? copy.deactivated : copy.reactivated);
    return true;
  };
  return { busy, run };
}

function DeactivateDialog(props: BorrowerProps) {
  const [open, setOpen] = useState(false);
  const { busy, run } = useSetActive(props);
  const deactivate = async () => {
    if (await run("deactivate")) setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="destructive" onClick={() => setOpen(true)}>
        <UserX aria-hidden />
        {copy.deactivate}
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{copy.deactivateTitle}</DialogTitle>
          <DialogDescription>{copy.deactivateBody}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{copy.cancel}</Button>
          </DialogClose>
          <Button variant="destructive" onClick={deactivate} disabled={busy}>
            {copy.deactivate}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReactivateButton(props: BorrowerProps) {
  const { busy, run } = useSetActive(props);
  return (
    <Button variant="outline" onClick={() => run("reactivate")} disabled={busy}>
      <UserCheck aria-hidden />
      {copy.reactivate}
    </Button>
  );
}

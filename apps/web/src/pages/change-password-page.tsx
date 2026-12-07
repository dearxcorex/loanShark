import { zodResolver } from "@hookform/resolvers/zod";
import { MIN_PASSWORD_LENGTH } from "@loanshark/shared";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Navigate, useLocation, useNavigate } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { api } from "@/api";
import { LoadingScreen } from "@/auth/require-role";
import { homeFor, useSession } from "@/auth/session";
import { FormAlert } from "@/components/form-alert";
import { LogoutButton } from "@/components/logout-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { apiErrorCode, apiErrorMessage } from "@/lib/api-errors";
import { t } from "@/strings";

const copy = t.changePassword;

const schema = z
  .object({
    currentPassword: z.string().min(1, t.login.passwordRequired),
    newPassword: z.string().min(MIN_PASSWORD_LENGTH, t.errors.weak_password(MIN_PASSWORD_LENGTH)),
    confirm: z.string(),
  })
  .refine((v) => v.newPassword === v.confirm, { path: ["confirm"], message: copy.mismatch });
type Form = z.infer<typeof schema>;

const fields = [
  { name: "currentPassword", autoComplete: "current-password" },
  { name: "newPassword", autoComplete: "new-password" },
  { name: "confirm", autoComplete: "new-password" },
] as const;

/**
 * Set your own password. Users on a temporary password are sent here by the page guards and cannot leave
 * (other than by logging out) until they finish; the API enforces the same rule.
 */
export function ChangePasswordPage() {
  const { session, setUser } = useSession();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: unknown } | null)?.from;
  const [failure, setFailure] = useState<string | null>(null);
  const form = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: "", newPassword: "", confirm: "" },
  });

  if (session.status === "loading") return <LoadingScreen />;
  if (session.status === "signedOut") return <Navigate to="/login" replace />;
  const forced = session.user.mustChangePw;
  const home = homeFor(session.user.role);

  const labels = {
    currentPassword: forced ? copy.currentForced : copy.current,
    newPassword: copy.next,
    confirm: copy.confirm,
  };

  const onSubmit = form.handleSubmit(async ({ currentPassword, newPassword }) => {
    setFailure(null);
    const { data, error } = await api.auth["change-password"]
      .post({ currentPassword, newPassword })
      .catch(() => ({ data: null, error: null }));
    if (!data) {
      const code = apiErrorCode(error);
      if (code === "wrong_password") form.setError("currentPassword", { message: apiErrorMessage(code) });
      else if (code === "weak_password" || code === "same_password") {
        form.setError("newPassword", { message: apiErrorMessage(code) });
      } else setFailure(apiErrorMessage(code));
      return;
    }
    setUser(data);
    toast.success(copy.done);
    const back = typeof from === "string" && (from === home || from.startsWith(`${home}/`)) ? from : home;
    navigate(back, { replace: true });
  });

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-8 px-5 py-10">
      <div className="flex items-center justify-between">
        <span className="font-display text-2xl font-semibold tracking-display">{t.app.name}</span>
        <LogoutButton className="-mr-2.5" />
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">{copy.title}</CardTitle>
          <CardDescription>{forced ? copy.forcedSubtitle : copy.subtitle}</CardDescription>
        </CardHeader>
        <CardContent>
          <form noValidate onSubmit={onSubmit}>
            <FieldGroup>
              <FormAlert message={failure} />
              {/* Lets password managers attach the new password to the right account. */}
              <input type="text" autoComplete="username" value={session.user.phone} readOnly hidden />
              {fields.map(({ name, autoComplete }) => (
                <Controller
                  key={name}
                  name={name}
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor={`cp-${name}`}>{labels[name]}</FieldLabel>
                      <Input
                        {...field}
                        id={`cp-${name}`}
                        type="password"
                        autoComplete={autoComplete}
                        aria-invalid={fieldState.invalid}
                      />
                      {name === "newPassword" && !fieldState.invalid && (
                        <FieldDescription>{copy.nextHint(MIN_PASSWORD_LENGTH)}</FieldDescription>
                      )}
                      {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                    </Field>
                  )}
                />
              ))}
              <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? copy.submitting : copy.submit}
              </Button>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}

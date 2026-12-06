import { zodResolver } from "@hookform/resolvers/zod";
import { normalizePhone } from "@loanshark/shared";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Navigate, useLocation, useNavigate } from "react-router";
import { z } from "zod";
import { LoadingScreen } from "@/auth/require-role";
import { homeFor, type LoginResult, type Role, useSession } from "@/auth/session";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { t } from "@/strings";

const copy = t.login;

const loginSchema = z.object({
  phone: z.string().refine((v) => normalizePhone(v) !== null, copy.phoneInvalid),
  password: z.string().min(1, copy.passwordRequired),
});
type LoginForm = z.infer<typeof loginSchema>;

type Failure = Extract<LoginResult, { ok: false }>;

function failureMessage(failure: Failure) {
  if (failure.reason === "invalid_credentials") return copy.invalidCredentials;
  if (failure.reason === "too_many_attempts") {
    const minutes = failure.retryAfterSec ? Math.ceil(failure.retryAfterSec / 60) : undefined;
    return minutes ? copy.tooManyAttemptsMinutes(minutes) : copy.tooManyAttempts;
  }
  return copy.unavailable;
}

/** Only return to the page the user came from if it belongs to their role's area. */
function destination(from: unknown, role: Role) {
  const home = homeFor(role);
  return typeof from === "string" && (from === home || from.startsWith(`${home}/`)) ? from : home;
}

export function LoginPage() {
  const { session, login } = useSession();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: unknown } | null)?.from;
  const [failure, setFailure] = useState<Failure | null>(null);
  const form = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { phone: "", password: "" },
  });

  if (session.status === "loading") return <LoadingScreen />;
  if (session.status === "signedIn" && !form.formState.isSubmitting) {
    return <Navigate to={homeFor(session.user.role)} replace />;
  }

  const onSubmit = form.handleSubmit(async ({ phone, password }) => {
    setFailure(null);
    const result = await login(phone, password);
    if (result.ok) {
      navigate(destination(from, result.user.role), { replace: true });
      return;
    }
    setFailure(result);
    form.resetField("password");
    form.setFocus("password");
  });

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-8 px-5 py-10">
      <div className="flex flex-col gap-1">
        <span className="font-display text-2xl font-semibold tracking-display">{t.app.name}</span>
        <span className="text-sm text-muted-foreground">{t.app.tagline}</span>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">{copy.title}</CardTitle>
          <CardDescription>{copy.subtitle}</CardDescription>
        </CardHeader>
        <CardContent>
          <form noValidate onSubmit={onSubmit}>
            <FieldGroup>
              {failure && (
                <p role="alert" className="rounded-pill bg-destructive-soft px-3 py-2 text-sm text-destructive">
                  {failureMessage(failure)}
                </p>
              )}
              <Controller
                name="phone"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="login-phone">{copy.phone}</FieldLabel>
                    <Input
                      {...field}
                      id="login-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="username"
                      placeholder={copy.phonePlaceholder}
                      aria-invalid={fieldState.invalid}
                      className="font-mono tabular-nums"
                    />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              <Controller
                name="password"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="login-password">{copy.password}</FieldLabel>
                    <Input
                      {...field}
                      id="login-password"
                      type="password"
                      autoComplete="current-password"
                      aria-invalid={fieldState.invalid}
                    />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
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

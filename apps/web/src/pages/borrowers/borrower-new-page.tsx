import { zodResolver } from "@hookform/resolvers/zod";
import { MIN_PASSWORD_LENGTH } from "@loanshark/shared";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { api } from "@/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { FormAlert } from "@/components/form-alert";
import { apiErrorCode, apiErrorMessage, fieldForError } from "@/lib/api-errors";
import { t } from "@/strings";
import { BackToList, BorrowerNameField, BorrowerPhoneField, borrowerFieldSchemas } from "./borrower-fields";
import { generateTempPassword, TempPasswordInput } from "./temp-password-input";

const copy = t.borrowers;

const schema = z.object({
  ...borrowerFieldSchemas,
  password: z.string().min(MIN_PASSWORD_LENGTH, t.errors.weak_password(MIN_PASSWORD_LENGTH)),
});
type Form = z.infer<typeof schema>;

export function BorrowerNewPage() {
  const navigate = useNavigate();
  const [failure, setFailure] = useState<string | null>(null);
  const form = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", phone: "", password: generateTempPassword() },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setFailure(null);
    const { data, error } = await api.admin.borrowers.post(values).catch(() => ({ data: null, error: null }));
    if (!data) {
      const code = apiErrorCode(error);
      const field = code ? fieldForError[code] : undefined;
      if (field) form.setError(field as keyof Form, { message: apiErrorMessage(code) });
      else setFailure(apiErrorMessage(code));
      return;
    }
    toast.success(copy.created);
    navigate(`/admin/borrowers/${data.id}`);
  });

  return (
    <section className="flex max-w-xl flex-col gap-6">
      <BackToList />
      <h1 className="text-2xl">{copy.newTitle}</h1>
      <Card>
        <CardContent>
          <form noValidate onSubmit={onSubmit}>
            <FieldGroup>
              <FormAlert message={failure} />
              <BorrowerNameField control={form.control} />
              <BorrowerPhoneField control={form.control} />
              <Controller
                name="password"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="borrower-password">{copy.tempPassword}</FieldLabel>
                    <TempPasswordInput
                      {...field}
                      id="borrower-password"
                      aria-invalid={fieldState.invalid}
                      onGenerate={(pw) => form.setValue("password", pw, { shouldValidate: true })}
                    />
                    <FieldDescription>{copy.tempPasswordHint}</FieldDescription>
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              <Button type="submit" className="self-start" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? copy.saving : copy.create}
              </Button>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </section>
  );
}

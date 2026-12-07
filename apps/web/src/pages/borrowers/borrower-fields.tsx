import { normalizePhone } from "@loanshark/shared";
import { ArrowLeft } from "lucide-react";
import { type Control, Controller, type FieldValues, type Path } from "react-hook-form";
import { Link } from "react-router";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { t } from "@/strings";

const copy = t.borrowers;

/** Validation for the fields every borrower form has. Mirrors the API's rules. */
export const borrowerFieldSchemas = {
  name: z.string().trim().min(1, t.errors.invalid_name),
  phone: z.string().refine((v) => normalizePhone(v) !== null, t.errors.invalid_phone),
};

type WithNameAndPhone = FieldValues & { name: string; phone: string };

export function BorrowerNameField<T extends WithNameAndPhone>({ control }: { control: Control<T> }) {
  return (
    <Controller
      name={"name" as Path<T>}
      control={control}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid}>
          <FieldLabel htmlFor="borrower-name">{copy.name}</FieldLabel>
          <Input
            {...field}
            id="borrower-name"
            autoComplete="off"
            placeholder={copy.namePlaceholder}
            aria-invalid={fieldState.invalid}
          />
          {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
        </Field>
      )}
    />
  );
}

export function BorrowerPhoneField<T extends WithNameAndPhone>({ control }: { control: Control<T> }) {
  return (
    <Controller
      name={"phone" as Path<T>}
      control={control}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid}>
          <FieldLabel htmlFor="borrower-phone">{copy.phone}</FieldLabel>
          <Input
            {...field}
            id="borrower-phone"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            placeholder={t.login.phonePlaceholder}
            aria-invalid={fieldState.invalid}
            className="font-mono tabular-nums"
          />
          {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
        </Field>
      )}
    />
  );
}

export function BackToList() {
  return (
    <Button asChild variant="ghost" size="sm" className="-ml-2.5 self-start">
      <Link to="/admin/borrowers">
        <ArrowLeft aria-hidden />
        {copy.back}
      </Link>
    </Button>
  );
}

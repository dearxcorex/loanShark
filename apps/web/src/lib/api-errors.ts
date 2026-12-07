import { MIN_PASSWORD_LENGTH } from "@loanshark/shared";
import { t } from "@/strings";

/** The `error` code from an API error body (`{ error: "phone_taken" }`), if there is one. */
export function apiErrorCode(error: { value?: unknown } | null | undefined): string | undefined {
  const value = error?.value;
  if (value && typeof value === "object" && "error" in value && typeof value.error === "string") return value.error;
  return undefined;
}

/** Thai message for an API error code, with a generic fallback. */
export function apiErrorMessage(code: string | undefined): string {
  switch (code) {
    case "invalid_phone":
    case "invalid_name":
    case "phone_taken":
    case "wrong_password":
    case "same_password":
      return t.errors[code];
    case "weak_password":
      return t.errors.weak_password(MIN_PASSWORD_LENGTH);
    default:
      return t.errors.generic;
  }
}

/** Which form field an API error code belongs to, so it can be shown under that field. */
export const fieldForError: Record<string, string> = {
  invalid_phone: "phone",
  phone_taken: "phone",
  invalid_name: "name",
  weak_password: "password",
};

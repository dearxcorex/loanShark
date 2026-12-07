import {
  formatSatang,
  MAX_INSTALLMENTS,
  MAX_PAYMENT_SATANG,
  MAX_PRINCIPAL_SATANG,
  MAX_UPLOAD_MB,
  MIN_PASSWORD_LENGTH,
} from "@loanshark/shared";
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
    case "invalid_interest":
    case "invalid_start_date":
    case "borrower_not_found":
    case "borrower_inactive":
    case "invalid_transferred_at":
    case "loan_not_active":
    case "invalid_file_type":
    case "duplicate_slip":
    case "reason_required":
    case "already_reviewed":
    case "loan_has_payments":
    case "settlement_exceeds_remaining":
    case "installment_not_found":
    case "installment_locked":
    case "invalid_installment_amount":
    case "amount_below_paid":
    case "invalid_due_date":
    case "due_dates_out_of_order":
    case "invalid_bank_name":
    case "invalid_account_name":
    case "invalid_account_number":
    case "invalid_promptpay_id":
      return t.errors[code];
    case "file_too_large":
      return t.errors.file_too_large(MAX_UPLOAD_MB);
    case "invalid_amount":
      return t.errors.invalid_amount(formatSatang(MAX_PAYMENT_SATANG));
    case "invalid_principal":
      return t.errors.invalid_principal(formatSatang(MAX_PRINCIPAL_SATANG));
    case "invalid_installment_count":
      return t.errors.invalid_installment_count(MAX_INSTALLMENTS);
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
  invalid_principal: "principal",
  invalid_interest: "interestRate",
  invalid_installment_count: "installmentCount",
  invalid_start_date: "startDate",
  borrower_not_found: "borrowerId",
  borrower_inactive: "borrowerId",
  invalid_amount: "amount",
  settlement_exceeds_remaining: "amount",
  invalid_transferred_at: "date",
  invalid_file_type: "slip",
  file_too_large: "slip",
  duplicate_slip: "slip",
  reason_required: "reason",
  invalid_bank_name: "bankName",
  invalid_account_name: "accountName",
  invalid_account_number: "accountNumber",
  invalid_promptpay_id: "promptPayId",
};

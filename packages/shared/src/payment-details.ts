/** Where borrowers send money, as the admin enters it. Each field may be left blank. */
export type PaymentDetailsInput = {
  bankName: string;
  accountName: string;
  accountNumber: string;
  promptPayId: string;
};

/** Checked details: trimmed, with blanks as null. */
export type PaymentDetailsFields = { [K in keyof PaymentDetailsInput]: string | null };

export type PaymentDetailsErrorCode =
  | "invalid_bank_name"
  | "invalid_account_name"
  | "invalid_account_number"
  | "invalid_promptpay_id";

/** Longest bank or account name accepted. */
export const MAX_PAYMENT_NAME_LENGTH = 100;

/** Just the digits, e.g. for copying an account number into a banking app. */
export const digitsOnly = (s: string) => s.replace(/\D/g, "");

/** Digits with optional spaces or dashes between them. */
const isDigitsWithSeparators = (s: string) => /^\d[\d\s-]*\d$|^\d$/.test(s);

const isAccountNumber = (s: string) => {
  const n = digitsOnly(s).length;
  return isDigitsWithSeparators(s) && n >= 6 && n <= 20;
};

/** PromptPay IDs: a mobile number (10 digits), a national ID or tax ID (13), or an e-wallet ID (15). */
const isPromptPayId = (s: string) => isDigitsWithSeparators(s) && [10, 13, 15].includes(digitsOnly(s).length);

/**
 * Validates payment details. The same rules run in the browser and the API. Numbers keep the spacing or dashes the
 * admin typed, so they read the way the bank prints them.
 */
export function checkPaymentDetails(
  input: PaymentDetailsInput,
): { ok: true; details: PaymentDetailsFields } | { ok: false; error: PaymentDetailsErrorCode } {
  const details: PaymentDetailsFields = {
    bankName: input.bankName.trim() || null,
    accountName: input.accountName.trim() || null,
    accountNumber: input.accountNumber.trim() || null,
    promptPayId: input.promptPayId.trim() || null,
  };
  if (details.bankName && details.bankName.length > MAX_PAYMENT_NAME_LENGTH) return { ok: false, error: "invalid_bank_name" };
  if (details.accountName && details.accountName.length > MAX_PAYMENT_NAME_LENGTH) {
    return { ok: false, error: "invalid_account_name" };
  }
  if (details.accountNumber && !isAccountNumber(details.accountNumber)) return { ok: false, error: "invalid_account_number" };
  if (details.promptPayId && !isPromptPayId(details.promptPayId)) return { ok: false, error: "invalid_promptpay_id" };
  return { ok: true, details };
}

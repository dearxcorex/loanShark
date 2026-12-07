import { describe, expect, test } from "bun:test";
import { checkPaymentDetails, digitsOnly } from "./payment-details.ts";

const blank = { bankName: "", accountName: "", accountNumber: "", promptPayId: "" };

describe("checkPaymentDetails", () => {
  test("trims every field and keeps what the admin typed", () => {
    expect(
      checkPaymentDetails({
        bankName: "  กสิกรไทย ",
        accountName: " สมชาย ใจดี ",
        accountNumber: " 123-4-56789-0 ",
        promptPayId: " 081-234-5678 ",
      }),
    ).toEqual({
      ok: true,
      details: { bankName: "กสิกรไทย", accountName: "สมชาย ใจดี", accountNumber: "123-4-56789-0", promptPayId: "081-234-5678" },
    });
  });

  test("blank fields become null, so the admin can clear them", () => {
    expect(checkPaymentDetails({ ...blank, bankName: "   " })).toEqual({
      ok: true,
      details: { bankName: null, accountName: null, accountNumber: null, promptPayId: null },
    });
  });

  test("an account number is 6 to 20 digits, with spaces or dashes allowed", () => {
    expect(checkPaymentDetails({ ...blank, accountNumber: "12345" })).toEqual({ ok: false, error: "invalid_account_number" });
    expect(checkPaymentDetails({ ...blank, accountNumber: "123-abc-456" })).toEqual({ ok: false, error: "invalid_account_number" });
    expect(checkPaymentDetails({ ...blank, accountNumber: "1".repeat(21) })).toEqual({ ok: false, error: "invalid_account_number" });
    expect(checkPaymentDetails({ ...blank, accountNumber: "123 456" }).ok).toBe(true);
  });

  test("a PromptPay ID is a 10-digit phone, 13-digit ID or 15-digit e-wallet number", () => {
    for (const ok of ["0812345678", "1-2345-67890-12-3", "123456789012345"]) {
      expect(checkPaymentDetails({ ...blank, promptPayId: ok }).ok).toBe(true);
    }
    for (const bad of ["12345", "08123456789", "081234567x"]) {
      expect(checkPaymentDetails({ ...blank, promptPayId: bad })).toEqual({ ok: false, error: "invalid_promptpay_id" });
    }
  });

  test("names longer than 100 characters are refused", () => {
    expect(checkPaymentDetails({ ...blank, bankName: "ก".repeat(101) })).toEqual({ ok: false, error: "invalid_bank_name" });
    expect(checkPaymentDetails({ ...blank, accountName: "ก".repeat(101) })).toEqual({ ok: false, error: "invalid_account_name" });
  });
});

test("digitsOnly drops the separators, for pasting into a banking app", () => {
  expect(digitsOnly("123-4-56789 0")).toBe("1234567890");
});

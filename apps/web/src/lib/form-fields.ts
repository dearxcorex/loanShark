import { formatSatang, isValidPaymentAmount, MAX_PAYMENT_SATANG, parseBaht } from "@loanshark/shared";
import { z } from "zod";
import { t } from "@/strings";

/** A payment amount typed in baht: positive whole satang within the limit, the same rule the API applies. */
export const paymentAmountField = () =>
  z.string().refine((v) => isValidPaymentAmount(parseBaht(v) ?? 0), t.errors.invalid_amount(formatSatang(MAX_PAYMENT_SATANG)));

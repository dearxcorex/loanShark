import { MAX_PAYMENT_NAME_LENGTH } from "@loanshark/shared";
import { Elysia, t } from "elysia";
import { type AuthDeps, authGuards } from "../auth/guards";
import { fileResponse } from "../uploads/file-response";
import type { FileStore } from "../uploads/file-store";
import { NoQrError, PaymentDetailsError, paymentDetailsService } from "./payment-details";

// Loose caps that only stop absurd bodies; the real rules (length after trimming, digit counts) are in
// `checkPaymentDetails`, which returns a specific error code. Numbers are at most 20 digits plus separators.
const name = t.String({ maxLength: MAX_PAYMENT_NAME_LENGTH * 2 });
const number = t.String({ maxLength: 40 });

/**
 * Payment details: any signed-in user reads them (and the QR image) under `/payment-details`; only the admin
 * changes them, under `/admin/settings/payment-details`.
 */
export function settingsRoutes({ db, now, store }: AuthDeps & { store: FileStore }) {
  const details = paymentDetailsService(db, now, store);

  return new Elysia()
    .use(authGuards({ db, now }))
    .onError(({ error, status }) => {
      if (error instanceof PaymentDetailsError) return status(422, { error: error.code });
      if (error instanceof NoQrError) return status(404, { error: "not_found" as const });
    })
    .get("/payment-details", () => details.get(), { requireUser: true })
    .get(
      "/payment-details/qr",
      async () => {
        const { file, mime } = await details.qrFile();
        return fileResponse(file, mime);
      },
      { requireUser: true },
    )
    .put(
      "/admin/settings/payment-details",
      ({ user, body }) =>
        details.update(user.id, {
          bankName: body.bankName ?? "",
          accountName: body.accountName ?? "",
          accountNumber: body.accountNumber ?? "",
          promptPayId: body.promptPayId ?? "",
          qr: body.qr,
          removeQr: body.removeQr === "true",
        }),
      {
        requireAdmin: true,
        // Multipart when a QR file is attached; the web client sends plain JSON otherwise.
        body: t.Object({
          bankName: t.Optional(name),
          accountName: t.Optional(name),
          accountNumber: t.Optional(number),
          promptPayId: t.Optional(number),
          // Type and size are checked by content in the service, as for slips.
          qr: t.Optional(t.File()),
          // A string, because multipart form fields are text: `"true"` removes the current QR.
          removeQr: t.Optional(t.String({ maxLength: 5 })),
        }),
      },
    );
}

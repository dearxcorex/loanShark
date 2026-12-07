import { API_BASE_PATH } from "@loanshark/shared";
import type { api } from "@/api";

/** Payment details as the API returns them. */
export type PaymentDetails = NonNullable<Awaited<ReturnType<(typeof api)["payment-details"]["get"]>>["data"]>;

/**
 * Where the PromptPay QR image is served (any signed-in user). `version` busts the browser's in-page image cache
 * after the admin replaces the image.
 */
export const paymentQrUrl = (version?: number) =>
  `${API_BASE_PATH}/payment-details/qr${version === undefined ? "" : `?v=${version}`}`;

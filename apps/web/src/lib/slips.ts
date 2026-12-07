import { API_BASE_PATH } from "@loanshark/shared";

/** Where a payment's slip file is served (owning borrower or admin only). A plain link: the session cookie goes along. */
export const slipUrl = (paymentId: number) => `${API_BASE_PATH}/payments/${paymentId}/slip`;

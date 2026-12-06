export { formatSatang } from "./money.ts";

/** All dates and "due today" logic are evaluated in this timezone. */
export const APP_TIMEZONE = "Asia/Bangkok";

/** Every API route is mounted under this prefix; everything else is the SPA. */
export const API_BASE_PATH = "/api";
export { normalizePhone } from "./phone.ts";

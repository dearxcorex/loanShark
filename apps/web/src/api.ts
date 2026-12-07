import { treaty } from "@elysiajs/eden";
import type { App } from "@loanshark/api";

/**
 * Typed API client. Same origin: Vite proxies /api in dev, Elysia serves both in production.
 * `parseDate: false`: by default Eden turns any date-like string in a response (even a `YYYY-MM-DD` due date)
 * into a `Date`, while the types still say `string`. Keep the JSON as the API sent it.
 */
export const api = treaty<App>(window.location.origin, { parseDate: false }).api;

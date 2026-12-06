import { treaty } from "@elysiajs/eden";
import type { App } from "@loanshark/api";

/** Typed API client. Same origin: Vite proxies /api in dev, Elysia serves both in production. */
export const api = treaty<App>(window.location.origin).api;

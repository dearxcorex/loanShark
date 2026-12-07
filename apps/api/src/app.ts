import { API_BASE_PATH, MAX_UPLOAD_BYTES } from "@loanshark/shared";
import { sql } from "drizzle-orm";
import { Elysia } from "elysia";
import { auditRoutes } from "./audit/routes";
import { authGuards, publicUser } from "./auth/guards";
import { authRoutes } from "./auth/routes";
import { borrowerRoutes } from "./borrowers/routes";
import { dashboardRoutes } from "./dashboard/routes";
import type { Db } from "./db/client";
import { loanRoutes } from "./loans/routes";
import { config } from "./config";
import { myLoanRoutes } from "./me/routes";
import { slipReviewRoutes } from "./payments/slip-review-routes";
import { slipRoutes } from "./payments/slip-routes";
import { settingsRoutes } from "./settings/routes";
import { spa } from "./spa";
import { fileStore } from "./uploads/file-store";

export type AppDeps = {
  db: Db;
  /** Directory of the built web app. When set, the SPA is served alongside the API. */
  webDist?: string;
  /** Clock in epoch ms. Injected so tests can move time forward. */
  now?: () => number;
  /** Mark the session cookie `Secure`. On in production (HTTPS), off for local http. */
  secureCookies?: boolean;
  /** Read the client IP from `X-Forwarded-For` for login rate limiting. Only behind a trusted reverse proxy. */
  trustProxy?: boolean;
  /** Private directory for uploaded slips. Never served statically. */
  uploadDir?: string;
};

export function createApp({
  db,
  webDist,
  now = Date.now,
  secureCookies = false,
  trustProxy = false,
  uploadDir = config.uploadDir,
}: AppDeps) {
  const store = fileStore(uploadDir);
  const api = new Elysia({ prefix: API_BASE_PATH })
    .use(authGuards({ db, now }))
    .use(authRoutes({ db, now, secureCookies, trustProxy }))
    .use(borrowerRoutes({ db, now }))
    .use(loanRoutes({ db, now }))
    .use(myLoanRoutes({ db, now }))
    .use(slipRoutes({ db, now, store }))
    .use(slipReviewRoutes({ db, now }))
    .use(dashboardRoutes({ db, now }))
    .use(auditRoutes({ db, now }))
    .use(settingsRoutes({ db, now, store }))
    .get("/health", () => {
      db.get(sql`select 1`);
      return { status: "ok" as const, db: "ok" as const };
    })
    .get("/admin/me", ({ user }) => publicUser(user), { requireAdmin: true });

  // systemRouter: false — with Bun's native router, Elysia receives a `params` object it cannot redefine, and every
  // route with a typed path param (`t.Integer` ids) fails with a 500 (Elysia 1.4.32, Bun 1.3–1.4). Elysia's own
  // router has no such problem. Covered by app.test.ts.
  // Bodies are capped just above the largest upload (plus multipart overhead), so a huge request is refused by Bun
  // before it is buffered. Only applies when listening; `app.handle` in tests is unaffected.
  return new Elysia({ systemRouter: false, serve: { maxRequestBodySize: MAX_UPLOAD_BYTES + 256 * 1024 } })
    .onError(({ code, status }) => {
      if (code === "NOT_FOUND") return status(404, { error: "not_found" as const });
    })
    .use(api)
    .use(spa({ webDist, excludePrefix: API_BASE_PATH }));
}

export type App = ReturnType<typeof createApp>;

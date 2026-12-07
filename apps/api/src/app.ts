import { API_BASE_PATH } from "@loanshark/shared";
import { sql } from "drizzle-orm";
import { Elysia } from "elysia";
import { authGuards, publicUser } from "./auth/guards";
import { authRoutes } from "./auth/routes";
import { borrowerRoutes } from "./borrowers/routes";
import type { Db } from "./db/client";
import { loanRoutes } from "./loans/routes";
import { spa } from "./spa";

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
};

export function createApp({
  db,
  webDist,
  now = Date.now,
  secureCookies = false,
  trustProxy = false,
}: AppDeps) {
  const api = new Elysia({ prefix: API_BASE_PATH })
    .use(authGuards({ db, now }))
    .use(authRoutes({ db, now, secureCookies, trustProxy }))
    .use(borrowerRoutes({ db, now }))
    .use(loanRoutes({ db, now }))
    .get("/health", () => {
      db.get(sql`select 1`);
      return { status: "ok" as const, db: "ok" as const };
    })
    .get("/admin/me", ({ user }) => publicUser(user), { requireAdmin: true });

  return new Elysia()
    .onError(({ code, status }) => {
      if (code === "NOT_FOUND") return status(404, { error: "not_found" as const });
    })
    .use(api)
    .use(spa({ webDist, excludePrefix: API_BASE_PATH }));
}

export type App = ReturnType<typeof createApp>;

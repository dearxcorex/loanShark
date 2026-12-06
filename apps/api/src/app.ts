import { API_BASE_PATH } from "@loanshark/shared";
import { sql } from "drizzle-orm";
import { Elysia } from "elysia";
import type { Db } from "./db/client";
import { spa } from "./spa";

export type AppDeps = {
  db: Db;
  /** Directory of the built web app. When set, the SPA is served alongside the API. */
  webDist?: string;
};

export function createApp({ db, webDist }: AppDeps) {
  const api = new Elysia({ prefix: API_BASE_PATH }).get("/health", () => {
    db.get(sql`select 1`);
    return { status: "ok" as const, db: "ok" as const };
  });

  return new Elysia()
    .onError(({ code, status }) => {
      if (code === "NOT_FOUND") return status(404, { error: "not_found" as const });
    })
    .use(api)
    .use(spa({ webDist, excludePrefix: API_BASE_PATH }));
}

export type App = ReturnType<typeof createApp>;

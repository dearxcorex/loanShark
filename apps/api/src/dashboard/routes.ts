import { Elysia } from "elysia";
import { type AuthDeps, authGuards } from "../auth/guards";
import { dashboardService } from "./dashboard";

/** Admin-only dashboard figures under `/admin/dashboard`. */
export function dashboardRoutes({ db, now }: AuthDeps) {
  const dashboard = dashboardService(db, now);

  return new Elysia({ prefix: "/admin/dashboard" })
    .use(authGuards({ db, now }))
    .get("/", () => dashboard.summary(), { requireAdmin: true });
}

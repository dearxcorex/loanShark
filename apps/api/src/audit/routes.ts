import { AUDIT_ACTIONS, AUDIT_ENTITIES } from "@loanshark/shared";
import { Elysia, t } from "elysia";
import { type AuthDeps, authGuards } from "../auth/guards";
import { oneOf } from "../schema";
import { AuditFilterError, auditLogService } from "./audit";

const isoDate = t.String({ maxLength: 10 });
const id = t.Integer({ minimum: 1 });

/** Admin-only, read-only audit log under `/admin/audit`. There are no write routes, by design. */
export function auditRoutes({ db, now }: AuthDeps) {
  const audit = auditLogService(db);

  return new Elysia({ prefix: "/admin/audit" })
    .use(authGuards({ db, now }))
    .onError(({ error, status }) => {
      if (error instanceof AuditFilterError) return status(422, { error: error.code });
    })
    .get("/", ({ query }) => audit.list(query), {
      requireAdmin: true,
      query: t.Object({
        actorId: t.Optional(id),
        action: t.Optional(oneOf(AUDIT_ACTIONS)),
        entity: t.Optional(oneOf(AUDIT_ENTITIES)),
        entityId: t.Optional(id),
        from: t.Optional(isoDate),
        to: t.Optional(isoDate),
        page: t.Optional(id),
        pageSize: t.Optional(t.Integer({ minimum: 1, maximum: 100 })),
      }),
    });
}

import { Elysia, t } from "elysia";
import { type AuthDeps, authGuards } from "../auth/guards";
import { PaymentInputError } from "./payments";
import {
  AlreadyReviewedError,
  RejectReasonRequiredError,
  ReviewPaymentNotFoundError,
  slipReviewService,
} from "./slip-review";

const idParams = t.Object({ id: t.Integer({ minimum: 1 }) });

/** Admin-only slip review under `/admin/payments`: the pending queue, approve (optionally corrected) and reject. */
export function slipReviewRoutes({ db, now }: AuthDeps) {
  const review = slipReviewService(db, now);

  return new Elysia({ prefix: "/admin/payments" })
    .use(authGuards({ db, now }))
    .onError(({ error, status }) => {
      if (error instanceof PaymentInputError) return status(422, { error: error.code });
      if (error instanceof RejectReasonRequiredError) return status(422, { error: "reason_required" as const });
      if (error instanceof AlreadyReviewedError) return status(409, { error: "already_reviewed" as const });
      if (error instanceof ReviewPaymentNotFoundError) return status(404, { error: "not_found" as const });
    })
    .get("/pending", () => review.queue(), { requireAdmin: true })
    .get("/pending/count", () => ({ count: review.pendingCount() }), { requireAdmin: true })
    .post("/:id/approve", ({ user, params, body }) => review.approve(user.id, params.id, body), {
      requireAdmin: true,
      parse: "json",
      params: idParams,
      body: t.Object({ amountSatang: t.Optional(t.Number()) }),
    })
    .post("/:id/reject", ({ user, params, body }) => review.reject(user.id, params.id, body.reason), {
      requireAdmin: true,
      parse: "json",
      params: idParams,
      body: t.Object({ reason: t.String({ maxLength: 500 }) }),
    });
}

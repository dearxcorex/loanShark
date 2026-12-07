import { FREQUENCIES, INTEREST_PERIODS, LOAN_STATUSES } from "@loanshark/shared";
import { Elysia, t } from "elysia";
import { type AuthDeps, authGuards } from "../auth/guards";
import { oneOf } from "../schema";
import { PaymentInputError, PaymentLoanNotFoundError, paymentService } from "../payments/payments";
import { LoanActionError, loanLifecycleService } from "./lifecycle";
import { LoanInputError, LoanNotFoundError, loanService } from "./loans";

const idParams = t.Object({ id: t.Integer({ minimum: 1 }) });

/** Admin-only loan management under `/admin/loans`. Amounts and limits are checked by `loanTermsError`. */
export function loanRoutes({ db, now }: AuthDeps) {
  const loanSvc = loanService(db, now);
  const paymentSvc = paymentService(db, now);
  const lifecycle = loanLifecycleService(db, now);

  return new Elysia({ prefix: "/admin/loans" })
    .use(authGuards({ db, now }))
    .onError(({ error, status }) => {
      if (error instanceof LoanInputError) return status(422, { error: error.code });
      if (error instanceof PaymentInputError) return status(422, { error: error.code });
      if (error instanceof LoanActionError) return status(422, { error: error.code });
      if (error instanceof LoanNotFoundError || error instanceof PaymentLoanNotFoundError) {
        return status(404, { error: "not_found" as const });
      }
    })
    .get("/", ({ query }) => loanSvc.list(query), {
      requireAdmin: true,
      query: t.Object({
        borrowerId: t.Optional(t.Integer({ minimum: 1 })),
        status: t.Optional(oneOf(LOAN_STATUSES)),
      }),
    })
    .post("/", ({ body, user, status }) => status(201, loanSvc.create(user.id, body)), {
      requireAdmin: true,
      parse: "json",
      body: t.Object({
        borrowerId: t.Integer({ minimum: 1 }),
        principalSatang: t.Number(),
        interestBp: t.Number(),
        interestPeriod: t.UnionEnum(INTEREST_PERIODS),
        frequency: t.UnionEnum(FREQUENCIES),
        installmentCount: t.Number(),
        startDate: t.String({ maxLength: 10 }),
        note: t.Optional(t.Nullable(t.String({ maxLength: 500 }))),
      }),
    })
    .get("/:id", ({ params }) => loanSvc.get(params.id), { requireAdmin: true, params: idParams })
    /** Cash or another payment without a slip: approved and applied at once. Returns the payment and updated loan. */
    .post(
      "/:id/payments",
      ({ params, body, user, status }) => {
        const paymentId = paymentSvc.recordManual(user.id, params.id, body);
        const loan = loanSvc.get(params.id);
        const payment = loan.payments.find((p) => p.id === paymentId)!;
        return status(201, { payment, loan });
      },
      {
        requireAdmin: true,
        parse: "json",
        params: idParams,
        body: t.Object({
          amountSatang: t.Number(),
          transferredAt: t.String({ maxLength: 40 }),
          note: t.Optional(t.Nullable(t.String({ maxLength: 500 }))),
        }),
      },
    )
    /** Settle early for a final amount (a discount or the full payoff). Returns the updated loan. */
    .post(
      "/:id/settle",
      ({ params, body, user }) => {
        lifecycle.settle(user.id, params.id, body);
        return loanSvc.get(params.id);
      },
      {
        requireAdmin: true,
        parse: "json",
        params: idParams,
        body: t.Object({
          amountSatang: t.Number(),
          transferredAt: t.String({ maxLength: 40 }),
          note: t.Optional(t.Nullable(t.String({ maxLength: 500 }))),
        }),
      },
    )
    .post(
      "/:id/write-off",
      ({ params, body, user }) => {
        lifecycle.writeOff(user.id, params.id, body.reason);
        return loanSvc.get(params.id);
      },
      { requireAdmin: true, parse: "json", params: idParams, body: t.Object({ reason: t.String({ maxLength: 500 }) }) },
    )
    /** Only for a loan with no approved payments. Nothing is deleted. */
    .post(
      "/:id/cancel",
      ({ params, body, user }) => {
        lifecycle.cancel(user.id, params.id, body.reason);
        return loanSvc.get(params.id);
      },
      {
        requireAdmin: true,
        parse: "json",
        params: idParams,
        body: t.Object({ reason: t.Optional(t.Nullable(t.String({ maxLength: 500 }))) }),
      },
    )
    /** New due dates and amounts for instalments not yet fully paid. Unchanged entries are ignored. */
    .patch(
      "/:id/installments",
      ({ params, body, user }) => {
        lifecycle.editSchedule(user.id, params.id, body.installments);
        return loanSvc.get(params.id);
      },
      {
        requireAdmin: true,
        parse: "json",
        params: idParams,
        body: t.Object({
          installments: t.Array(
            t.Object({ id: t.Integer({ minimum: 1 }), dueDate: t.String({ maxLength: 10 }), amountSatang: t.Number() }),
            { maxItems: 1_000 },
          ),
        }),
      },
    );
}

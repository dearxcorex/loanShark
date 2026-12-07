import { FREQUENCIES, INTEREST_PERIODS, LOAN_STATUSES } from "@loanshark/shared";
import { Elysia, t } from "elysia";
import { type AuthDeps, authGuards } from "../auth/guards";
import { LoanInputError, LoanNotFoundError, loanService } from "./loans";

const idParams = t.Object({ id: t.Integer({ minimum: 1 }) });

/** Admin-only loan management under `/admin/loans`. Amounts and limits are checked by `loanTermsError`. */
export function loanRoutes({ db, now }: AuthDeps) {
  const loanSvc = loanService(db, now);

  return new Elysia({ prefix: "/admin/loans" })
    .use(authGuards({ db, now }))
    .onError(({ error, status }) => {
      if (error instanceof LoanInputError) return status(422, { error: error.code });
      if (error instanceof LoanNotFoundError) return status(404, { error: "not_found" as const });
    })
    .get("/", ({ query }) => loanSvc.list(query), {
      requireAdmin: true,
      query: t.Object({
        borrowerId: t.Optional(t.Integer({ minimum: 1 })),
        status: t.Optional(t.UnionEnum(LOAN_STATUSES)),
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
    .get("/:id", ({ params }) => loanSvc.get(params.id), { requireAdmin: true, params: idParams });
}

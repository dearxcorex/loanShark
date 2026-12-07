import { Elysia, t } from "elysia";
import { type AuthDeps, authGuards } from "../auth/guards";
import { MyLoanNotFoundError, myLoanService } from "./my-loans";

/** The signed-in borrower's own loans under `/me/loans`. Admins get 403; other borrowers' loans are 404. */
export function myLoanRoutes({ db, now }: AuthDeps) {
  const myLoans = myLoanService(db, now);

  return new Elysia({ prefix: "/me/loans" })
    .use(authGuards({ db, now }))
    .onError(({ error, status }) => {
      if (error instanceof MyLoanNotFoundError) return status(404, { error: "not_found" as const });
    })
    .get("/", ({ user }) => myLoans.overview(user.id), { requireBorrower: true })
    .get("/:id", ({ user, params }) => myLoans.get(user.id, params.id), {
      requireBorrower: true,
      params: t.Object({ id: t.Integer({ minimum: 1 }) }),
    });
}

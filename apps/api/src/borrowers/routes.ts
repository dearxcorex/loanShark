import { Elysia, t } from "elysia";
import { type AuthDeps, authGuards } from "../auth/guards";
import { UserInputError } from "../auth/users";
import { BorrowerNotFoundError, borrowerService } from "./borrowers";

const idParams = t.Object({ id: t.Integer({ minimum: 1 }) });
const nameField = t.String({ maxLength: 100 });
const phoneField = t.String({ maxLength: 32 });
const passwordField = t.String({ maxLength: 256 });

/** Admin-only borrower management under `/admin/borrowers`. */
export function borrowerRoutes({ db, now }: AuthDeps) {
  const borrowers = borrowerService(db, now);

  return new Elysia({ prefix: "/admin/borrowers" })
    .use(authGuards({ db, now }))
    // `instanceof`, not Elysia's `.error()` codes: Elysia reads an error's own `code` property as its code.
    .onError(({ error, status }) => {
      if (error instanceof UserInputError) {
        return status(error.code === "phone_taken" ? 409 : 422, { error: error.code });
      }
      if (error instanceof BorrowerNotFoundError) return status(404, { error: "not_found" as const });
    })
    .get("/", ({ query }) => borrowers.list(query.q), {
      requireAdmin: true,
      query: t.Object({ q: t.Optional(t.String({ maxLength: 100 })) }),
    })
    .post("/", async ({ body, user, status }) => status(201, await borrowers.create(user.id, body)), {
      requireAdmin: true,
      parse: "json",
      body: t.Object({ name: nameField, phone: phoneField, password: passwordField }),
    })
    .get("/:id", ({ params }) => borrowers.get(params.id), { requireAdmin: true, params: idParams })
    .patch("/:id", ({ params, body, user }) => borrowers.update(user.id, params.id, body), {
      requireAdmin: true,
      parse: "json",
      params: idParams,
      body: t.Object({ name: t.Optional(nameField), phone: t.Optional(phoneField) }),
    })
    .post("/:id/deactivate", ({ params, user }) => borrowers.deactivate(user.id, params.id), {
      requireAdmin: true,
      params: idParams,
    })
    .post("/:id/reactivate", ({ params, user }) => borrowers.reactivate(user.id, params.id), {
      requireAdmin: true,
      params: idParams,
    })
    .post(
      "/:id/reset-password",
      ({ params, body, user }) => borrowers.resetPassword(user.id, params.id, body.password),
      {
        requireAdmin: true,
        parse: "json",
        params: idParams,
        body: t.Object({ password: passwordField }),
      },
    );
}

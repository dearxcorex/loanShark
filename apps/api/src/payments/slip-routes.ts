import { Elysia, t } from "elysia";
import { type AuthDeps, authGuards } from "../auth/guards";
import type { FileStore } from "../uploads/file-store";
import { PaymentInputError } from "./payments";
import { DuplicateSlipError, SlipFileError, SlipNotFoundError, slipService } from "./slips";

const idParams = t.Object({ id: t.Integer({ minimum: 1 }) });

/**
 * Slip payments. Borrowers upload and list their own under `/me/payments`; the slip image itself is served from
 * `/payments/:id/slip` to the owning borrower or any admin, and is a 404 for everyone else.
 */
export function slipRoutes({ db, now, store }: AuthDeps & { store: FileStore }) {
  const slips = slipService(db, now, store);

  return new Elysia()
    .use(authGuards({ db, now }))
    .onError(({ error, status }) => {
      if (error instanceof SlipFileError || error instanceof PaymentInputError) return status(422, { error: error.code });
      if (error instanceof DuplicateSlipError) return status(409, { error: "duplicate_slip" as const });
      if (error instanceof SlipNotFoundError) return status(404, { error: "not_found" as const });
    })
    .get("/me/payments", ({ user }) => slips.listMine(user.id), { requireBorrower: true })
    .get("/me/payments/:id", ({ user, params }) => slips.getMine(user.id, params.id), {
      requireBorrower: true,
      params: idParams,
    })
    .post("/me/payments", async ({ user, body, status }) => status(201, await slips.submit(user.id, body)), {
      requireBorrower: true,
      parse: "multipart/form-data",
      body: t.Object({
        loanId: t.Numeric({ minimum: 1 }),
        amountSatang: t.Numeric(),
        transferredAt: t.String({ maxLength: 40 }),
        note: t.Optional(t.String({ maxLength: 500 })),
        // Type and size are checked by content in `slipService`, so the client gets a specific error code.
        slip: t.File(),
      }),
    })
    .get(
      "/payments/:id/slip",
      async ({ user, params }) => {
        const { file, mime } = await slips.slipFile(user, params.id);
        return new Response(file, {
          headers: {
            "content-type": mime,
            "content-disposition": "inline",
            "x-content-type-options": "nosniff",
            "cache-control": "private, no-store",
          },
        });
      },
      { requireUser: true, params: idParams },
    );
}

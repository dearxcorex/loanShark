import { sniffUploadType, type UploadErrorCode, uploadError } from "@loanshark/shared";
import { and, desc, eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { loans, type Payment, payments } from "../db/schema";
import type { FileStore } from "../uploads/file-store";
import { checkPaymentInput, PaymentInputError } from "./payments";

/** The slip file is the wrong type or too big (422). */
export class SlipFileError extends Error {
  constructor(readonly code: UploadErrorCode) {
    super(code);
  }
}

/** The same file was already uploaded, by anyone (409). */
export class DuplicateSlipError extends Error {}

/** No such loan or payment for this user: also what another borrower's record looks like (404). */
export class SlipNotFoundError extends Error {}

export type SlipUpload = {
  loanId: number;
  amountSatang: number;
  /** ISO 8601 with an offset, e.g. `2026-12-01T08:30:00+07:00`. */
  transferredAt: string;
  note?: string | null;
  slip: File;
};

/** A payment as its borrower sees it. Who reviewed it stays with the admin. */
function myPaymentView(p: Payment) {
  return {
    id: p.id,
    loanId: p.loanId,
    amountSatang: p.amountSatang,
    /** What the borrower entered, when the admin approved a different amount. */
    originalAmountSatang: p.originalAmountSatang,
    transferredAt: p.transferredAt.toISOString(),
    status: p.status,
    source: p.source,
    note: p.note,
    rejectReason: p.rejectReason,
    hasSlip: p.slipPath !== null,
    createdAt: p.createdAt.toISOString(),
  };
}
export type MyPaymentView = ReturnType<typeof myPaymentView>;

const isSlipHashConflict = (e: unknown) =>
  e instanceof Error && /UNIQUE constraint failed: payments\.slip_sha256/.test(e.message);

/**
 * Slip payments: a borrower uploads a transfer slip against one of their own active loans, and it waits as
 * `pending` for the admin. Every query is scoped to the borrower, so someone else's loan or payment is "not found".
 */
export function slipService(db: Db, now: () => number, store: FileStore) {
  /** The borrower's own payment, or throws not found. */
  const ownPayment = (borrowerId: number, paymentId: number) => {
    const row = db
      .select({ payment: payments })
      .from(payments)
      .innerJoin(loans, eq(loans.id, payments.loanId))
      .where(and(eq(payments.id, paymentId), eq(loans.borrowerId, borrowerId)))
      .get();
    if (!row) throw new SlipNotFoundError(`no payment ${paymentId} for borrower ${borrowerId}`);
    return row.payment;
  };

  return {
    /**
     * Checks the input and the file (by content, not name), stores the file under a random name, and saves a
     * pending payment. If saving fails, the stored file is deleted so nothing is left orphaned.
     */
    async submit(borrowerId: number, input: SlipUpload): Promise<MyPaymentView> {
      const transferredAt = checkPaymentInput(input.amountSatang, input.transferredAt, now());
      const note = input.note?.trim() || null;

      const bytes = new Uint8Array(await input.slip.arrayBuffer());
      const fileProblem = uploadError(bytes);
      if (fileProblem) throw new SlipFileError(fileProblem);
      const type = sniffUploadType(bytes)!;

      const loan = db
        .select({ status: loans.status })
        .from(loans)
        .where(and(eq(loans.id, input.loanId), eq(loans.borrowerId, borrowerId)))
        .get();
      if (!loan) throw new SlipNotFoundError(`no loan ${input.loanId} for borrower ${borrowerId}`);
      if (loan.status !== "active") throw new PaymentInputError("loan_not_active");

      const slipSha256 = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
      const seen = db.select({ id: payments.id }).from(payments).where(eq(payments.slipSha256, slipSha256)).get();
      if (seen) throw new DuplicateSlipError(`slip already uploaded as payment ${seen.id}`);

      const slipPath = await store.save(bytes, type.ext);
      try {
        const payment = db
          .insert(payments)
          .values({
            loanId: input.loanId,
            submittedBy: borrowerId,
            amountSatang: input.amountSatang,
            transferredAt: new Date(transferredAt),
            slipPath,
            slipSha256,
            status: "pending",
            source: "slip",
            note,
            createdAt: new Date(now()),
          })
          .returning()
          .get();
        return myPaymentView(payment);
      } catch (e) {
        await store.remove(slipPath);
        // Two uploads of the same file racing past the check above.
        if (isSlipHashConflict(e)) throw new DuplicateSlipError("slip already uploaded");
        throw e;
      }
    },

    /** All of the borrower's payments across their loans, newest first. */
    listMine(borrowerId: number): MyPaymentView[] {
      return db
        .select({ payment: payments })
        .from(payments)
        .innerJoin(loans, eq(loans.id, payments.loanId))
        .where(eq(loans.borrowerId, borrowerId))
        .orderBy(desc(payments.createdAt), desc(payments.id))
        .all()
        .map((r) => myPaymentView(r.payment));
    },

    getMine(borrowerId: number, paymentId: number): MyPaymentView {
      return myPaymentView(ownPayment(borrowerId, paymentId));
    },

    /** The slip file for a payment: any admin, or the borrower whose loan it is. Everyone else gets not found. */
    async slipFile(user: { id: number; role: "admin" | "borrower" }, paymentId: number) {
      const payment =
        user.role === "admin"
          ? db.select().from(payments).where(eq(payments.id, paymentId)).get()
          : ownPayment(user.id, paymentId);
      const stored = payment?.slipPath ? await store.open(payment.slipPath) : null;
      if (!stored) throw new SlipNotFoundError(`no slip for payment ${paymentId}`);
      return stored;
    },
  };
}

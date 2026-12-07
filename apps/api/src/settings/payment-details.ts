import {
  checkPaymentDetails,
  type PaymentDetailsErrorCode,
  type PaymentDetailsFields,
  type PaymentDetailsInput,
  sniffUploadType,
  type UploadErrorCode,
  type UploadExt,
  uploadError,
  UPLOAD_MIME,
} from "@loanshark/shared";
import { eq, inArray } from "drizzle-orm";
import { writeAudit } from "../audit/audit";
import type { Db, Tx } from "../db/client";
import { settings } from "../db/schema";
import type { FileStore } from "../uploads/file-store";

/** A detail is invalid, or the QR file is the wrong type or too big (422). */
export class PaymentDetailsError extends Error {
  constructor(readonly code: PaymentDetailsErrorCode | UploadErrorCode) {
    super(code);
  }
}

/** No QR image has been set (404). */
export class NoQrError extends Error {}

/** Settings keys for the payment details. The QR image's stored file name lives under `payment.qrPath`. */
const KEYS = {
  bankName: "payment.bankName",
  accountName: "payment.accountName",
  accountNumber: "payment.accountNumber",
  promptPayId: "payment.promptPayId",
  qrPath: "payment.qrPath",
} as const;
type Field = keyof typeof KEYS;
const FIELDS = Object.keys(KEYS) as Field[];

type Stored = Record<Field, string | null>;

export type PaymentDetailsView = PaymentDetailsFields & {
  hasQr: boolean;
  /** The QR file's type: an image to show inline, or a PDF to link to. Null when there is no QR. */
  qrMime: (typeof UPLOAD_MIME)[UploadExt] | null;
};

export type PaymentDetailsUpdate = PaymentDetailsInput & {
  /** A new PromptPay QR image, replacing any current one. */
  qr?: File;
  /** Remove the current QR image. Ignored when `qr` is given. */
  removeQr?: boolean;
};

/**
 * Where borrowers send money: bank account, PromptPay ID and an optional PromptPay QR image. Stored as rows in
 * `settings`; the admin edits them, every signed-in user can read them.
 */
export function paymentDetailsService(db: Db, now: () => number, store: FileStore) {
  const load = (q: Db | Tx = db): Stored => {
    const rows = q.select().from(settings).where(inArray(settings.key, Object.values(KEYS))).all();
    const byKey = new Map(rows.map((r) => [r.key, r.value]));
    return Object.fromEntries(Object.entries(KEYS).map(([field, key]) => [field, byKey.get(key) ?? null])) as Stored;
  };

  /** What changed, for the audit. QR file names are random and meaningless, so it only says whether one is set. */
  const changesBetween = (before: Stored, after: Stored) => {
    const shown = (field: Field, value: string | null) => (field === "qrPath" && value !== null ? "set" : value);
    const changes: Record<string, { from: string | null; to: string | null }> = {};
    for (const field of FIELDS) {
      if (before[field] !== after[field]) {
        changes[field === "qrPath" ? "qr" : field] = { from: shown(field, before[field]), to: shown(field, after[field]) };
      }
    }
    return changes;
  };

  const view = ({ qrPath, ...fields }: Stored): PaymentDetailsView => ({
    ...fields,
    hasQr: qrPath !== null,
    qrMime: qrPath === null ? null : UPLOAD_MIME[qrPath.split(".").pop() as UploadExt],
  });

  return {
    get: () => view(load()),

    /**
     * Saves all four details (blank clears one) and the QR change, with one `settings.updated` audit entry listing
     * what changed. Nothing changed, nothing audited. A new QR file is checked by content like a slip; the replaced
     * file is deleted once the change is committed.
     */
    async update(actorId: number, input: PaymentDetailsUpdate): Promise<PaymentDetailsView> {
      const checked = checkPaymentDetails(input);
      if (!checked.ok) throw new PaymentDetailsError(checked.error);

      let newQrPath: string | undefined;
      if (input.qr) {
        const bytes = new Uint8Array(await input.qr.arrayBuffer());
        const problem = uploadError(bytes);
        if (problem) throw new PaymentDetailsError(problem);
        newQrPath = await store.save(bytes, sniffUploadType(bytes)!.ext);
      }

      let result: { before: Stored; after: Stored };
      try {
        // Read and write in one transaction, so two saves at once cannot audit stale values or orphan a QR file.
        result = db.transaction((tx) => {
          const before = load(tx);
          const after: Stored = {
            ...checked.details,
            qrPath: newQrPath ?? (input.removeQr ? null : before.qrPath),
          };

          for (const field of FIELDS) {
            const value = after[field];
            if (value === null) tx.delete(settings).where(eq(settings.key, KEYS[field])).run();
            else {
              tx.insert(settings)
                .values({ key: KEYS[field], value })
                .onConflictDoUpdate({ target: settings.key, set: { value } })
                .run();
            }
          }

          const changes = changesBetween(before, after);
          if (Object.keys(changes).length > 0) {
            writeAudit(tx, { actorId, action: "settings.updated", entity: "settings", entityId: null, data: { changes }, at: now() });
          }
          return { before, after };
        });
      } catch (e) {
        if (newQrPath) await store.remove(newQrPath);
        throw e;
      }

      const { before, after } = result;
      if (before.qrPath && before.qrPath !== after.qrPath) await store.remove(before.qrPath);
      return view(after);
    },

    /** The QR image file and its content type. */
    async qrFile() {
      const { qrPath } = load();
      const stored = qrPath ? await store.open(qrPath) : null;
      if (!stored) throw new NoQrError("no PromptPay QR set");
      return stored;
    },
  };
}

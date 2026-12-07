import { sql } from "drizzle-orm";
import {
  FREQUENCIES,
  INSTALLMENT_STATUSES,
  INTEREST_PERIODS,
  LOAN_STATUSES,
  PAYMENT_SOURCES,
  PAYMENT_STATUSES,
} from "@loanshark/shared";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  role: text("role", { enum: ["admin", "borrower"] }).notNull(),
  name: text("name").notNull(),
  /** Normalised Thai mobile number (see `normalizePhone`), the login identifier. */
  phone: text("phone").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  mustChangePw: integer("must_change_pw", { mode: "boolean" }).notNull().default(false),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch('subsec') * 1000)`),
});

export const sessions = sqliteTable(
  "sessions",
  {
    /** SHA-256 of the cookie token, so a leaked database cannot be replayed as cookies. */
    id: text("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("sessions_user_id_idx").on(table.userId)],
);

export type User = typeof users.$inferSelect;
export type Role = User["role"];

/** Append-only record of admin actions. Written in the same transaction as the change it describes. */
export const auditLog = sqliteTable(
  "audit_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** Who did it. Null for system actions (e.g. the seed script). */
    actorId: integer("actor_id").references(() => users.id, { onDelete: "set null" }),
    /** Dotted verb, e.g. `borrower.created`. */
    action: text("action").notNull(),
    /** Kind of record acted on, e.g. `user`, `loan`. */
    entity: text("entity").notNull(),
    entityId: integer("entity_id"),
    /** Action-specific detail as JSON. Never contains secrets. */
    dataJson: text("data_json"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("audit_log_created_at_idx").on(table.createdAt),
    index("audit_log_entity_idx").on(table.entity, table.entityId),
  ],
);

/** A loan to one borrower. Its terms and total interest are frozen at creation (see `planLoan`). */
export const loans = sqliteTable(
  "loans",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    borrowerId: integer("borrower_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    principalSatang: integer("principal_satang").notNull(),
    /** Flat rate per `interest_period`, in basis points. */
    interestBp: integer("interest_bp").notNull(),
    interestPeriod: text("interest_period", { enum: INTEREST_PERIODS }).notNull(),
    totalInterestSatang: integer("total_interest_satang").notNull(),
    frequency: text("frequency", { enum: FREQUENCIES }).notNull(),
    installmentCount: integer("installment_count").notNull(),
    /** Bangkok calendar date, `YYYY-MM-DD`. */
    startDate: text("start_date").notNull(),
    status: text("status", { enum: LOAN_STATUSES }).notNull().default("active"),
    note: text("note"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** When the loan left `active` (settled, written off or cancelled). Null while active. */
    closedAt: integer("closed_at", { mode: "timestamp_ms" }),
    /** Why it was written off or cancelled, or the admin's note on an early settlement. */
    closedReason: text("closed_reason"),
  },
  (table) => [index("loans_borrower_id_idx").on(table.borrowerId), index("loans_status_idx").on(table.status)],
);

export type Loan = typeof loans.$inferSelect;

export const installments = sqliteTable(
  "installments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    loanId: integer("loan_id")
      .notNull()
      .references(() => loans.id, { onDelete: "cascade" }),
    /** 1-based position in the schedule. */
    seq: integer("seq").notNull(),
    /** Bangkok calendar date, `YYYY-MM-DD`. */
    dueDate: text("due_date").notNull(),
    amountSatang: integer("amount_satang").notNull(),
    paidSatang: integer("paid_satang").notNull().default(0),
    status: text("status", { enum: INSTALLMENT_STATUSES }).notNull().default("unpaid"),
  },
  (table) => [uniqueIndex("installments_loan_seq_idx").on(table.loanId, table.seq)],
);

export type Installment = typeof installments.$inferSelect;

/**
 * Money a borrower paid towards a loan. Only `approved` payments are applied to instalments (see `allocatePayment`).
 * Manual payments are entered by the admin and approved on creation; slip payments start `pending`.
 */
export const payments = sqliteTable(
  "payments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    loanId: integer("loan_id")
      .notNull()
      .references(() => loans.id, { onDelete: "restrict" }),
    /** The borrower who uploaded the slip, or the admin who recorded a manual payment. */
    submittedBy: integer("submitted_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    /** The amount applied. For a slip the admin corrected on approval, the corrected amount. */
    amountSatang: integer("amount_satang").notNull(),
    /** What the borrower entered, kept only when the admin approved a different amount. Null otherwise. */
    originalAmountSatang: integer("original_amount_satang"),
    /** When the money changed hands, as the payer reports it. */
    transferredAt: integer("transferred_at", { mode: "timestamp_ms" }).notNull(),
    slipPath: text("slip_path"),
    /** Unique, so the same slip image cannot be submitted twice. Null for manual payments. */
    slipSha256: text("slip_sha256").unique(),
    status: text("status", { enum: PAYMENT_STATUSES }).notNull(),
    rejectReason: text("reject_reason"),
    reviewedBy: integer("reviewed_by").references(() => users.id, { onDelete: "restrict" }),
    reviewedAt: integer("reviewed_at", { mode: "timestamp_ms" }),
    source: text("source", { enum: PAYMENT_SOURCES }).notNull(),
    note: text("note"),
    /** Money left after the final instalment was paid, flagged for the admin. Never silently discarded. */
    overpaidSatang: integer("overpaid_satang").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("payments_loan_id_idx").on(table.loanId), index("payments_status_idx").on(table.status)],
);

export type Payment = typeof payments.$inferSelect;

/** How much of an approved payment went to each instalment. */
export const paymentAllocations = sqliteTable(
  "payment_allocations",
  {
    paymentId: integer("payment_id")
      .notNull()
      .references(() => payments.id, { onDelete: "cascade" }),
    installmentId: integer("installment_id")
      .notNull()
      .references(() => installments.id, { onDelete: "restrict" }),
    amountSatang: integer("amount_satang").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.paymentId, table.installmentId] }),
    index("payment_allocations_installment_id_idx").on(table.installmentId),
  ],
);

/** App-wide settings set by the admin, one row per key (payment details: see `settings/payment-details.ts`). */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

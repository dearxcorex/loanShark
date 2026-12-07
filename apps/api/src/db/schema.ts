import { sql } from "drizzle-orm";
import { FREQUENCIES, INSTALLMENT_STATUSES, INTEREST_PERIODS, LOAN_STATUSES } from "@loanshark/shared";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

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

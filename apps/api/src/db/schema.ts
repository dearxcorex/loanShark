import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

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

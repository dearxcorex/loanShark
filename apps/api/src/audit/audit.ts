import { and, desc, eq, type SQL } from "drizzle-orm";
import type { Db, Tx } from "../db/client";
import { auditLog } from "../db/schema";

/** Every audited action. Later tickets add theirs here, so the full set stays in one list. */
export type AuditAction =
  | "borrower.created"
  | "borrower.updated"
  | "borrower.deactivated"
  | "borrower.reactivated"
  | "borrower.password_reset"
  | "loan.created"
  | "loan.settled"
  | "loan.written_off"
  | "loan.cancelled"
  | "loan.schedule_edited"
  | "payment.manual_recorded"
  | "payment.approved"
  | "payment.rejected";

export type AuditEntity = "user" | "loan";

export type AuditInput = {
  actorId: number | null;
  action: AuditAction;
  entity: AuditEntity;
  entityId: number | null;
  /** Action-specific detail. Must never include secrets (passwords, hashes, tokens). */
  data?: Record<string, unknown>;
  /** Epoch ms, from the app clock. */
  at: number;
};

/**
 * Records an admin action. Pass the transaction the change itself runs in, so the change and its audit
 * entry are committed together or not at all.
 */
export function writeAudit(tx: Db | Tx, entry: AuditInput) {
  tx.insert(auditLog)
    .values({
      actorId: entry.actorId,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId,
      dataJson: entry.data ? JSON.stringify(entry.data) : null,
      createdAt: new Date(entry.at),
    })
    .run();
}

/** Audit entries, newest first, optionally for one record. */
export function listAuditEntries(db: Db, filter: { entity?: AuditEntity; entityId?: number } = {}) {
  const conditions: SQL[] = [];
  if (filter.entity) conditions.push(eq(auditLog.entity, filter.entity));
  if (filter.entityId !== undefined) conditions.push(eq(auditLog.entityId, filter.entityId));
  return db
    .select()
    .from(auditLog)
    .where(and(...conditions))
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .all()
    .map((row) => ({
      id: row.id,
      actorId: row.actorId,
      action: row.action as AuditAction,
      entity: row.entity as AuditEntity,
      entityId: row.entityId,
      data: row.dataJson ? (JSON.parse(row.dataJson) as Record<string, unknown>) : null,
      createdAt: row.createdAt.toISOString(),
    }));
}

import { AUDIT_PAGE_SIZE, type AuditAction, type AuditEntity, isIsoDate } from "@loanshark/shared";
import { and, asc, count, desc, eq, gte, isNotNull, lt, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { Db, Tx } from "../db/client";
import { auditLog, loans, users } from "../db/schema";

export type { AuditAction, AuditEntity };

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

export type AuditFilter = {
  actorId?: number;
  action?: AuditAction;
  entity?: AuditEntity;
  entityId?: number;
  /** Bangkok calendar dates (`YYYY-MM-DD`), both inclusive. */
  from?: string;
  to?: string;
  /** 1-based. */
  page?: number;
  pageSize?: number;
};

export class AuditFilterError extends Error {
  constructor(readonly code: "invalid_date") {
    super(code);
  }
}

/** Start of a Bangkok calendar day, in epoch ms. Bangkok has no DST. */
const bangkokDayStart = (isoDate: string) => Date.parse(`${isoDate}T00:00:00+07:00`);
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The admin's read-only view of the audit log. There is deliberately no way to change or delete an entry.
 * Each entry names its actor and its subject (the borrower the user or loan belongs to) as they are now.
 */
export function auditLogService(db: Db) {
  const actor = alias(users, "actor");
  const subjectUser = alias(users, "subject_user");
  const loanBorrower = alias(users, "loan_borrower");

  return {
    list(filter: AuditFilter = {}) {
      const page = filter.page ?? 1;
      const pageSize = filter.pageSize ?? AUDIT_PAGE_SIZE;
      for (const date of [filter.from, filter.to]) {
        if (date !== undefined && !isIsoDate(date)) throw new AuditFilterError("invalid_date");
      }

      const conditions: SQL[] = [];
      if (filter.actorId !== undefined) conditions.push(eq(auditLog.actorId, filter.actorId));
      if (filter.action) conditions.push(eq(auditLog.action, filter.action));
      if (filter.entity) conditions.push(eq(auditLog.entity, filter.entity));
      if (filter.entityId !== undefined) conditions.push(eq(auditLog.entityId, filter.entityId));
      if (filter.from) conditions.push(gte(auditLog.createdAt, new Date(bangkokDayStart(filter.from))));
      if (filter.to) conditions.push(lt(auditLog.createdAt, new Date(bangkokDayStart(filter.to) + DAY_MS)));
      const where = and(...conditions);

      const total = db.select({ n: count() }).from(auditLog).where(where).get()?.n ?? 0;
      const entries = db
        .select({
          entry: auditLog,
          actor: { id: actor.id, name: actor.name },
          subjectUser: { id: subjectUser.id, name: subjectUser.name },
          loanBorrower: { id: loanBorrower.id, name: loanBorrower.name },
        })
        .from(auditLog)
        .leftJoin(actor, eq(actor.id, auditLog.actorId))
        .leftJoin(subjectUser, and(eq(auditLog.entity, "user"), eq(subjectUser.id, auditLog.entityId)))
        .leftJoin(loans, and(eq(auditLog.entity, "loan"), eq(loans.id, auditLog.entityId)))
        .leftJoin(loanBorrower, eq(loanBorrower.id, loans.borrowerId))
        .where(where)
        .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
        .limit(pageSize)
        .offset((page - 1) * pageSize)
        .all()
        .map(({ entry, actor, subjectUser, loanBorrower }) => ({
          id: entry.id,
          at: entry.createdAt.toISOString(),
          actor: actor?.id == null ? null : actor,
          action: entry.action as AuditAction,
          entity: entry.entity as AuditEntity,
          entityId: entry.entityId,
          /** The borrower the entry is about (the user itself, or the loan's borrower), if the record still exists. */
          subject: subjectUser ?? loanBorrower ?? null,
          data: entry.dataJson ? (JSON.parse(entry.dataJson) as Record<string, unknown>) : null,
        }));

      /** Everyone who appears as an actor anywhere in the log, for the actor filter. */
      const actors = db
        .selectDistinct({ id: users.id, name: users.name })
        .from(auditLog)
        .innerJoin(users, eq(users.id, auditLog.actorId))
        .where(isNotNull(auditLog.actorId))
        .orderBy(asc(users.id))
        .all();

      return { entries, total, page, pageSize, actors };
    },
  };
}

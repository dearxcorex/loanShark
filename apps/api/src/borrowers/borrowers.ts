import { and, asc, eq, or, sql } from "drizzle-orm";
import { writeAudit } from "../audit/audit";
import { deleteUserSessions } from "../auth/sessions";
import {
  checkPasswordStrength,
  createUser,
  ensurePhoneFree,
  hashPassword,
  insertUnique,
  parseName,
  parsePhone,
} from "../auth/users";
import type { Db } from "../db/client";
import { type User, users } from "../db/schema";

/** What the admin sees of a borrower. Never includes the password hash. */
export function borrowerView(user: User) {
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    active: user.active,
    mustChangePw: user.mustChangePw,
    createdAt: user.createdAt.toISOString(),
  };
}
export type BorrowerView = ReturnType<typeof borrowerView>;

export class BorrowerNotFoundError extends Error {}

/** Borrower operations on behalf of an admin. Every change writes an audit entry in the same transaction. */
export function borrowerService(db: Db, now: () => number) {
  const findBorrower = (id: number): User => {
    const user = db
      .select()
      .from(users)
      .where(and(eq(users.id, id), eq(users.role, "borrower")))
      .get();
    if (!user) throw new BorrowerNotFoundError(`no borrower ${id}`);
    return user;
  };

  /** Activates or deactivates; a no-op (and no audit entry) if already in that state. */
  const setActive = (actorId: number, id: number, active: boolean) => {
    const borrower = findBorrower(id);
    if (borrower.active === active) return borrowerView(borrower);
    return borrowerView(
      db.transaction((tx) => {
        const updated = tx.update(users).set({ active }).where(eq(users.id, id)).returning().get();
        // Deactivation signs them out right away, not just at their next login.
        if (!active) deleteUserSessions(tx, id);
        writeAudit(tx, {
          actorId,
          action: active ? "borrower.reactivated" : "borrower.deactivated",
          entity: "user",
          entityId: id,
          at: now(),
        });
        return updated;
      }),
    );
  };

  return {
    /** All borrowers, by name. `query` matches part of the name or phone (phone in any common format). */
    list(query?: string): BorrowerView[] {
      return db
        .select()
        .from(users)
        .where(and(eq(users.role, "borrower"), searchCondition(query)))
        .orderBy(asc(users.name), asc(users.id))
        .all()
        .map(borrowerView);
    },

    get: (id: number) => borrowerView(findBorrower(id)),

    /** Creates a borrower with a temporary password they must change on first login. */
    async create(actorId: number, input: { name: string; phone: string; password: string }) {
      const user = await createUser(db, { ...input, role: "borrower", mustChangePw: true }, (tx, created) =>
        writeAudit(tx, {
          actorId,
          action: "borrower.created",
          entity: "user",
          entityId: created.id,
          data: { name: created.name, phone: created.phone },
          at: now(),
        }),
      );
      return borrowerView(user);
    },

    update(actorId: number, id: number, input: { name?: string; phone?: string }) {
      const borrower = findBorrower(id);
      const next = {
        name: input.name === undefined ? borrower.name : parseName(input.name),
        phone: input.phone === undefined ? borrower.phone : parsePhone(input.phone),
      };
      const changes: Record<string, { from: string; to: string }> = {};
      if (next.name !== borrower.name) changes.name = { from: borrower.name, to: next.name };
      if (next.phone !== borrower.phone) {
        ensurePhoneFree(db, next.phone, id);
        changes.phone = { from: borrower.phone, to: next.phone };
      }
      if (Object.keys(changes).length === 0) return borrowerView(borrower);

      return borrowerView(
        insertUnique(next.phone, () =>
          db.transaction((tx) => {
            const updated = tx.update(users).set(next).where(eq(users.id, id)).returning().get();
            writeAudit(tx, { actorId, action: "borrower.updated", entity: "user", entityId: id, data: changes, at: now() });
            return updated;
          }),
        ),
      );
    },

    deactivate: (actorId: number, id: number) => setActive(actorId, id, false),
    reactivate: (actorId: number, id: number) => setActive(actorId, id, true),

    /** Sets a new temporary password, signs the borrower out, and forces a change at next login. */
    async resetPassword(actorId: number, id: number, password: string) {
      findBorrower(id);
      checkPasswordStrength(password);
      const passwordHash = await hashPassword(password);
      return borrowerView(
        db.transaction((tx) => {
          const updated = tx
            .update(users)
            .set({ passwordHash, mustChangePw: true })
            .where(eq(users.id, id))
            .returning()
            .get();
          deleteUserSessions(tx, id);
          writeAudit(tx, { actorId, action: "borrower.password_reset", entity: "user", entityId: id, at: now() });
          return updated;
        }),
      );
    },
  };
}

export type BorrowerService = ReturnType<typeof borrowerService>;

/** Escapes LIKE wildcards so a search for "50%" matches literally. */
const likeContains = (value: string) => `%${value.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

function searchCondition(query: string | undefined) {
  const q = query?.trim();
  if (!q) return undefined;
  const byName = sql`${users.name} like ${likeContains(q)} escape '\\'`;
  // Phones are stored as 0XXXXXXXXX: match on digits only, and treat a leading +66 as 0.
  const digits = q.replace(/^\+66/, "0").replace(/\D/g, "");
  if (!digits) return byName;
  return or(byName, sql`${users.phone} like ${likeContains(digits)} escape '\\'`);
}

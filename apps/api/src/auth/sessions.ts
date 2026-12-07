import { and, eq, gt, lte, ne } from "drizzle-orm";
import type { Db, Tx } from "../db/client";
import { sessions, type User, users } from "../db/schema";

export const SESSION_COOKIE = "session";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** The session token from a request's cookies, if one was sent. */
export function sessionToken(cookie: Record<string, { value?: unknown } | undefined>): string | undefined {
  const value = cookie[SESSION_COOKIE]?.value;
  return typeof value === "string" && value ? value : undefined;
}

/** The cookie holds a random token; the database only stores its hash. */
function hashToken(token: string): string {
  return new Bun.CryptoHasher("sha256").update(token).digest("hex");
}

export function createSession(db: Db, userId: number, now: number) {
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
  const expiresAt = new Date(now + SESSION_TTL_MS);
  db.insert(sessions).values({ id: hashToken(token), userId, expiresAt }).run();
  return { token, expiresAt };
}

/** The active user behind a session token, or null if the session is unknown, expired or the user is inactive. */
export function findSessionUser(db: Db, token: string, now: number): User | null {
  const id = hashToken(token);
  const row = db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.id, id), gt(sessions.expiresAt, new Date(now))))
    .get();
  if (!row) {
    // Expired rows are useless; drop this one so the table does not grow forever.
    db.delete(sessions).where(and(eq(sessions.id, id), lte(sessions.expiresAt, new Date(now)))).run();
    return null;
  }
  return row.user.active ? row.user : null;
}

export function deleteSession(db: Db, token: string) {
  db.delete(sessions).where(eq(sessions.id, hashToken(token))).run();
}

/** Signs a user out everywhere, optionally keeping the session behind `keepToken` (the one making the request). */
export function deleteUserSessions(tx: Db | Tx, userId: number, keepToken?: string) {
  const keep = keepToken ? ne(sessions.id, hashToken(keepToken)) : undefined;
  tx.delete(sessions).where(and(eq(sessions.userId, userId), keep)).run();
}

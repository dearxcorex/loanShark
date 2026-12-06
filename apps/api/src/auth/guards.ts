import { Elysia, status } from "elysia";
import type { Db } from "../db/client";
import type { Role, User } from "../db/schema";
import { findSessionUser, sessionToken } from "./sessions";

export type AuthDeps = { db: Db; now: () => number };

/** The user fields safe to send to the browser. */
export function publicUser(user: User) {
  return { id: user.id, name: user.name, role: user.role, mustChangePw: user.mustChangePw };
}

/**
 * Route guards as Elysia macros. Add `{ requireUser: true }` or `{ requireAdmin: true }` to a route's
 * options; the handler then receives the signed-in `user`.
 * No valid session → 401. Signed in with the wrong role → 403.
 */
export function authGuards({ db, now }: AuthDeps) {
  const requireRole =
    (role?: Role) =>
    ({ cookie }: { cookie: Parameters<typeof sessionToken>[0] }) => {
      const token = sessionToken(cookie);
      const user = token ? findSessionUser(db, token, now()) : null;
      if (!user) return status(401, { error: "unauthenticated" as const });
      if (role && user.role !== role) return status(403, { error: "forbidden" as const });
      return { user };
    };

  return new Elysia().macro({
    requireUser: { resolve: requireRole() },
    requireAdmin: { resolve: requireRole("admin") },
  });
}

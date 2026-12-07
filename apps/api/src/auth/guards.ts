import { Elysia, status } from "elysia";
import type { Db } from "../db/client";
import type { Role, User } from "../db/schema";
import { findSessionUser, sessionToken } from "./sessions";

export type AuthDeps = { db: Db; now: () => number };

/** The user fields safe to send to the browser. */
export function publicUser(user: User) {
  return { id: user.id, name: user.name, phone: user.phone, role: user.role, mustChangePw: user.mustChangePw };
}

/**
 * Route guards as Elysia macros. Add one to a route's options; the handler then receives the signed-in `user`
 * and the request's `sessionToken`.
 * - `requireAdmin` / `requireBorrower` / `requireUser`: signed in (as that role), and has set their own password.
 * - `requireSession`: signed in, even with a temporary password. Only for the few routes needed to change it.
 * No valid session → 401. Wrong role → 403 `forbidden`. Temporary password → 403 `password_change_required`.
 */
export function authGuards({ db, now }: AuthDeps) {
  const guard =
    ({ role, allowTemporaryPassword = false }: { role?: Role; allowTemporaryPassword?: boolean }) =>
    ({ cookie }: { cookie: Parameters<typeof sessionToken>[0] }) => {
      const token = sessionToken(cookie);
      const user = token ? findSessionUser(db, token, now()) : null;
      if (!token || !user) return status(401, { error: "unauthenticated" as const });
      if (role && user.role !== role) return status(403, { error: "forbidden" as const });
      if (user.mustChangePw && !allowTemporaryPassword) {
        return status(403, { error: "password_change_required" as const });
      }
      return { user, sessionToken: token };
    };

  return new Elysia().macro({
    requireSession: { resolve: guard({ allowTemporaryPassword: true }) },
    requireUser: { resolve: guard({}) },
    requireAdmin: { resolve: guard({ role: "admin" }) },
    requireBorrower: { resolve: guard({ role: "borrower" }) },
  });
}

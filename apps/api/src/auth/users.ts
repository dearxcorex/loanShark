import { MIN_PASSWORD_LENGTH, normalizePhone } from "@loanshark/shared";
import { eq } from "drizzle-orm";
import type { Db, Tx } from "../db/client";
import { type Role, type User, users } from "../db/schema";
import { deleteUserSessions } from "./sessions";


export type NewUser = {
  role: Role;
  name: string;
  phone: string;
  password: string;
  mustChangePw?: boolean;
};

export type UserInputErrorCode = "invalid_input" | "invalid_phone" | "invalid_name" | "weak_password" | "phone_taken";

/** Bad input for a user record. `code` is what the API sends back; `message` is for logs and the CLI. */
export class UserInputError extends Error {
  constructor(
    message: string,
    readonly code: UserInputErrorCode = "invalid_input",
  ) {
    super(message);
  }
}

export function hashPassword(password: string) {
  return Bun.password.hash(password, { algorithm: "argon2id" });
}

/**
 * Validates and inserts a user. `inTransaction` runs in the same transaction as the insert (e.g. to write an
 * audit entry), so both are saved or neither is.
 */
export async function createUser(db: Db, input: NewUser, inTransaction?: (tx: Tx, user: User) => void): Promise<User> {
  const phone = parsePhone(input.phone);
  const name = parseName(input.name);
  checkPasswordStrength(input.password);
  ensurePhoneFree(db, phone);
  const passwordHash = await hashPassword(input.password);

  return insertUnique(phone, () =>
    db.transaction((tx) => {
      const user = tx
        .insert(users)
        .values({ role: input.role, name, phone, passwordHash, mustChangePw: input.mustChangePw ?? false })
        .returning()
        .get();
      inTransaction?.(tx, user);
      return user;
    }),
  );
}

export function parsePhone(input: string): string {
  const phone = normalizePhone(input);
  if (!phone) throw new UserInputError(`not a Thai mobile number: ${input}`, "invalid_phone");
  return phone;
}

export function parseName(input: string): string {
  const name = input.trim();
  if (!name) throw new UserInputError("name is required", "invalid_name");
  return name;
}

export function checkPasswordStrength(password: string) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new UserInputError(`password must be at least ${MIN_PASSWORD_LENGTH} characters`, "weak_password");
  }
}

/** Throws `phone_taken` if another user (not `exceptUserId`) already has this phone. */
export function ensurePhoneFree(db: Db, phone: string, exceptUserId?: number) {
  const existing = findUserByPhone(db, phone);
  if (existing && existing.id !== exceptUserId) {
    throw new UserInputError(`phone ${phone} is already registered`, "phone_taken");
  }
}

/**
 * Runs a write that may hit the unique phone index. The `ensurePhoneFree` check gives the friendly error in the
 * normal case; this catches the race where two requests claim the same phone at once.
 */
export function insertUnique<T>(phone: string, write: () => T): T {
  try {
    return write();
  } catch (err) {
    if (err instanceof Error && /UNIQUE constraint failed: users\.phone/.test(err.message)) {
      throw new UserInputError(`phone ${phone} is already registered`, "phone_taken");
    }
    throw err;
  }
}

export function findUserByPhone(db: Db, phone: string): User | undefined {
  return db.select().from(users).where(eq(users.phone, phone)).get();
}

/**
 * Sets the user's own password and clears `must_change_pw`. Signs out their other sessions (a temporary password
 * may have been seen by others) but keeps `currentToken`, so they carry on where they are.
 */
export async function changePassword(db: Db, userId: number, newPassword: string, currentToken: string) {
  const passwordHash = await hashPassword(newPassword);
  return db.transaction((tx) => {
    const user = tx.update(users).set({ passwordHash, mustChangePw: false }).where(eq(users.id, userId)).returning().get();
    deleteUserSessions(tx, userId, currentToken);
    return user;
  });
}

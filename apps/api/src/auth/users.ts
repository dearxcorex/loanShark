import { normalizePhone } from "@loanshark/shared";
import { eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { type Role, type User, users } from "../db/schema";

export const MIN_PASSWORD_LENGTH = 8;

export type NewUser = {
  role: Role;
  name: string;
  phone: string;
  password: string;
  mustChangePw?: boolean;
};

export class UserInputError extends Error {}

export function hashPassword(password: string) {
  return Bun.password.hash(password, { algorithm: "argon2id" });
}

export async function createUser(db: Db, input: NewUser): Promise<User> {
  const phone = normalizePhone(input.phone);
  if (!phone) throw new UserInputError(`not a Thai mobile number: ${input.phone}`);
  const name = input.name.trim();
  if (!name) throw new UserInputError("name is required");
  if (input.password.length < MIN_PASSWORD_LENGTH) {
    throw new UserInputError(`password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  if (findUserByPhone(db, phone)) throw new UserInputError(`phone ${phone} is already registered`);

  return db
    .insert(users)
    .values({
      role: input.role,
      name,
      phone,
      passwordHash: await hashPassword(input.password),
      mustChangePw: input.mustChangePw ?? false,
    })
    .returning()
    .get();
}

export function findUserByPhone(db: Db, phone: string): User | undefined {
  return db.select().from(users).where(eq(users.phone, phone)).get();
}

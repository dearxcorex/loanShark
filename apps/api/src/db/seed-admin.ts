import { parseArgs } from "node:util";
import { createUser, UserInputError } from "../auth/users";
import type { Db } from "./client";

type Env = Record<string, string | undefined>;

/**
 * Creates an admin account. `--name` and `--phone` come from argv (or ADMIN_NAME / ADMIN_PHONE);
 * the password only from ADMIN_PASSWORD, so it never lands in shell history or `ps` output.
 */
export async function seedAdmin(db: Db, argv: string[], env: Env) {
  const { values } = parseArgs({
    args: argv,
    options: { name: { type: "string" }, phone: { type: "string" } },
    strict: true,
  });
  const name = values.name ?? env.ADMIN_NAME;
  const phone = values.phone ?? env.ADMIN_PHONE;
  const password = env.ADMIN_PASSWORD;

  if (!name) throw new UserInputError("name is required (--name or ADMIN_NAME)");
  if (!phone) throw new UserInputError("phone is required (--phone or ADMIN_PHONE)");
  if (!password) throw new UserInputError("password is required (ADMIN_PASSWORD)");

  return createUser(db, { role: "admin", name, phone, password });
}

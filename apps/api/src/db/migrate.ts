import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { fileURLToPath } from "node:url";
import { openDb, type Db } from "./client";

const MIGRATIONS_DIR = fileURLToPath(new URL("../../drizzle", import.meta.url));

/** Applies any pending migrations from `apps/api/drizzle`. Idempotent. */
export function runMigrations(db: Db) {
  migrate(db, { migrationsFolder: MIGRATIONS_DIR });
}

/** Opens the database file (creating its directory) and brings it up to date. */
export function openMigratedDb(path: string): Db {
  mkdirSync(dirname(path), { recursive: true });
  const db = openDb(path);
  runMigrations(db);
  return db;
}

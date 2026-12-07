import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import * as schema from "./schema";

export function openDb(path: string) {
  const sqlite = new Database(path, { create: true });
  sqlite.exec("PRAGMA journal_mode = WAL;");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  return drizzle(sqlite, { schema });
}

export type Db = ReturnType<typeof openDb>;

/** The handle passed to `db.transaction(tx => …)`. Accepts the same queries as `Db`. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

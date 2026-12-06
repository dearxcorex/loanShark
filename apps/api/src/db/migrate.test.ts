import { describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { openDb } from "./client";
import { runMigrations } from "./migrate";

describe("runMigrations", () => {
  test("applies every migration to a fresh database", () => {
    const db = openDb(":memory:");

    runMigrations(db);

    const applied = db.all<{ n: number }>(sql`select count(*) as n from __drizzle_migrations`);
    expect(applied[0]?.n).toBeGreaterThanOrEqual(1);
  });

  test("is safe to run twice", () => {
    const db = openDb(":memory:");

    runMigrations(db);
    expect(() => runMigrations(db)).not.toThrow();
  });
});

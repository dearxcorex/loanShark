import { describe, expect, test } from "bun:test";
import { openMigratedDb } from "./migrate";
import { users } from "./schema";
import { seedAdmin } from "./seed-admin";

const migratedDb = () => openMigratedDb(":memory:");

describe("seedAdmin", () => {
  test("creates an active admin from CLI args, with the password from the environment", async () => {
    const db = migratedDb();

    const admin = await seedAdmin(db, ["--name", "เจ้าของ", "--phone", "081-111-1111"], {
      ADMIN_PASSWORD: "s3cret-pass",
    });

    expect(admin).toMatchObject({ role: "admin", name: "เจ้าของ", phone: "0811111111", active: true });
    expect(await Bun.password.verify("s3cret-pass", admin.passwordHash)).toBe(true);
  });

  test("everything can come from the environment instead", async () => {
    const db = migratedDb();

    const admin = await seedAdmin(db, [], {
      ADMIN_NAME: "เจ้าของ",
      ADMIN_PHONE: "0811111111",
      ADMIN_PASSWORD: "s3cret-pass",
    });

    expect(admin.phone).toBe("0811111111");
  });

  test("refuses missing fields, short passwords and an already-used phone", async () => {
    const db = migratedDb();
    const env = { ADMIN_PASSWORD: "s3cret-pass" };

    await expect(seedAdmin(db, ["--phone", "0811111111"], env)).rejects.toThrow(/name/);
    await expect(seedAdmin(db, ["--name", "A", "--phone", "0811111111"], { ADMIN_PASSWORD: "short" })).rejects.toThrow(
      /at least/,
    );
    await seedAdmin(db, ["--name", "A", "--phone", "0811111111"], env);
    await expect(seedAdmin(db, ["--name", "B", "--phone", "0811111111"], env)).rejects.toThrow(/already/);
    expect(db.select().from(users).all()).toHaveLength(1);
  });
});

import { afterEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBackup, restoreBackup } from "./backup";

const dirs: string[] = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), "loanshark-backup-test-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A live WAL database (left open, like the running server) with one row, plus one slip on disk. */
function liveSite() {
  const root = tempDir();
  const databasePath = join(root, "loanshark.db");
  const uploadDir = join(root, "uploads");
  const db = new Database(databasePath, { create: true });
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("create table notes (body text)");
  db.query("insert into notes values (?)").run("before backup");
  mkdirSync(uploadDir);
  writeFileSync(join(uploadDir, "slip.png"), "png-bytes");
  return { databasePath, uploadDir, db };
}

const at = (iso: string) => new Date(iso);

describe("createBackup + restoreBackup", () => {
  test("a backup taken while the database is open restores the same rows and slips", async () => {
    const site = liveSite();
    const backupDir = tempDir();

    const archive = await createBackup({ ...site, backupDir, now: at("2026-12-07T03:00:00+07:00") });
    site.db.query("insert into notes values (?)").run("after backup");

    const target = tempDir();
    const restored = { databasePath: join(target, "data", "loanshark.db"), uploadDir: join(target, "data", "uploads") };
    await restoreBackup({ archive, ...restored });

    const db = new Database(restored.databasePath, { readonly: true });
    expect(db.query("select body from notes").all()).toEqual([{ body: "before backup" }]);
    db.close();
    expect(await Bun.file(join(restored.uploadDir, "slip.png")).text()).toBe("png-bytes");
  });

  test("names archives by Bangkok time and keeps only the newest `keep`", async () => {
    const site = liveSite();
    const backupDir = tempDir();
    writeFileSync(join(backupDir, "unrelated.txt"), "leave me");

    for (const day of ["01", "02", "03", "04"]) {
      await createBackup({ ...site, backupDir, keep: 2, now: at(`2026-12-${day}T03:00:00+07:00`) });
    }

    expect(readdirSync(backupDir).sort()).toEqual([
      "loanshark-20261203-030000.tar.gz",
      "loanshark-20261204-030000.tar.gz",
      "unrelated.txt",
    ]);
  });

  test("backs up a site that has no slips yet", async () => {
    const site = liveSite();
    rmSync(site.uploadDir, { recursive: true });
    const backupDir = tempDir();

    const archive = await createBackup({ ...site, backupDir, now: at("2026-12-07T03:00:00+07:00") });

    const target = tempDir();
    const restored = { databasePath: join(target, "loanshark.db"), uploadDir: join(target, "uploads") };
    await restoreBackup({ archive, ...restored });
    expect(readdirSync(restored.uploadDir)).toEqual([]);
  });

  test("restore replaces the current database and slips, including stale WAL files", async () => {
    const site = liveSite();
    const archive = await createBackup({ ...site, backupDir: tempDir(), now: at("2026-12-07T03:00:00+07:00") });

    // The live site moves on: a new row (still in the WAL) and a new slip.
    site.db.query("insert into notes values (?)").run("after backup");
    writeFileSync(join(site.uploadDir, "newer.png"), "newer");
    site.db.close(false);
    writeFileSync(`${site.databasePath}-wal`, "stale wal");

    await restoreBackup({ archive, databasePath: site.databasePath, uploadDir: site.uploadDir });

    expect(existsSync(`${site.databasePath}-wal`)).toBe(false);
    const db = new Database(site.databasePath, { readonly: true });
    expect(db.query("select body from notes").all()).toEqual([{ body: "before backup" }]);
    db.close();
    expect(readdirSync(site.uploadDir)).toEqual(["slip.png"]);
  });

  test("refuses an archive whose database is corrupt, leaving the current data alone", async () => {
    const site = liveSite();
    site.db.close();
    const bad = tempDir();
    writeFileSync(join(bad, "loanshark.db"), "not a sqlite file at all");
    mkdirSync(join(bad, "uploads"));
    const archive = join(tempDir(), "bad.tar.gz");
    await Bun.$`tar -czf ${archive} -C ${bad} loanshark.db uploads`.quiet();

    await expect(restoreBackup({ archive, databasePath: site.databasePath, uploadDir: site.uploadDir })).rejects.toThrow(
      /not a valid LoanShark backup/,
    );

    const db = new Database(site.databasePath, { readonly: true });
    expect(db.query("select body from notes").all()).toEqual([{ body: "before backup" }]);
    db.close();
  });
});

import { Database } from "bun:sqlite";
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { APP_TIMEZONE } from "@loanshark/shared";

/** Archive layout: `loanshark.db` (a VACUUM INTO snapshot) and `uploads/` (every slip). */
const DB_ENTRY = "loanshark.db";
const UPLOADS_ENTRY = "uploads";
const ARCHIVE_NAME = /^loanshark-\d{8}-\d{6}\.tar\.gz$/;

export const DEFAULT_KEEP = 14;

export type BackupOptions = {
  databasePath: string;
  uploadDir: string;
  backupDir: string;
  /** How many archives to keep; older ones are deleted after a successful backup. */
  keep?: number;
  now?: Date;
};

/**
 * Writes `loanshark-YYYYMMDD-HHMMSS.tar.gz` (Bangkok time) into `backupDir` and prunes old archives. Safe to run
 * while the server is up: the database is copied with `VACUUM INTO`, which reads one consistent snapshot.
 * The snapshot is taken before the slips are archived, so every slip the snapshot refers to is in the archive.
 */
export async function createBackup({ databasePath, uploadDir, backupDir, keep = DEFAULT_KEEP, now = new Date() }: BackupOptions) {
  if (!Number.isInteger(keep) || keep < 1) throw new Error(`keep must be a positive integer, got ${keep}`);
  if (!existsSync(databasePath)) throw new Error(`database not found: ${databasePath}`);
  mkdirSync(backupDir, { recursive: true });

  const stage = mkdtempSync(join(tmpdir(), "loanshark-backup-"));
  const archive = join(backupDir, `loanshark-${stamp(now)}.tar.gz`);
  const partial = `${archive}.partial`;
  try {
    const db = new Database(databasePath, { readwrite: true, create: false });
    try {
      db.query("VACUUM INTO ?").run(join(stage, DB_ENTRY));
    } finally {
      db.close();
    }

    if (existsSync(uploadDir)) symlinkSync(resolve(uploadDir), join(stage, UPLOADS_ENTRY));
    else mkdirSync(join(stage, UPLOADS_ENTRY));

    // -h follows the uploads symlink, so the archive holds the real files under `uploads/`.
    await Bun.$`tar -czhf ${partial} -C ${stage} ${DB_ENTRY} ${UPLOADS_ENTRY}`.quiet();
    renameSync(partial, archive);
  } finally {
    rmSync(stage, { recursive: true, force: true });
    rmSync(partial, { force: true });
  }

  const archives = readdirSync(backupDir).filter((name) => ARCHIVE_NAME.test(name)).sort();
  for (const old of archives.slice(0, -keep)) rmSync(join(backupDir, old));
  return archive;
}

export type RestoreOptions = { archive: string; databasePath: string; uploadDir: string };

/**
 * Replaces the database and the slips directory with the contents of a backup archive. The server must be stopped.
 * The archive is unpacked and its database checked (`PRAGMA integrity_check`) before anything current is touched.
 */
export async function restoreBackup({ archive, databasePath, uploadDir }: RestoreOptions) {
  if (!existsSync(archive)) throw new Error(`backup not found: ${archive}`);
  const stage = mkdtempSync(join(tmpdir(), "loanshark-restore-"));
  try {
    await Bun.$`tar -xzf ${archive} -C ${stage}`.quiet();
    const stagedDb = join(stage, DB_ENTRY);
    const stagedUploads = join(stage, UPLOADS_ENTRY);
    const problem = checkDatabase(stagedDb) ?? (isDir(stagedUploads) ? null : `missing ${UPLOADS_ENTRY}/`);
    if (problem) throw new Error(`${archive} is not a valid LoanShark backup: ${problem}`);

    mkdirSync(dirname(databasePath), { recursive: true });
    const incomingDb = `${databasePath}.restoring`;
    copyFileSync(stagedDb, incomingDb);
    for (const suffix of ["-wal", "-shm"]) rmSync(databasePath + suffix, { force: true });
    renameSync(incomingDb, databasePath);

    // Copy the slips next to their final place first, then swap, so a failed copy never leaves the site without slips.
    mkdirSync(dirname(uploadDir), { recursive: true });
    const incoming = `${uploadDir}.restoring`;
    rmSync(incoming, { recursive: true, force: true });
    cpSync(stagedUploads, incoming, { recursive: true });
    chmodSync(incoming, 0o700);
    rmSync(uploadDir, { recursive: true, force: true });
    renameSync(incoming, uploadDir);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

/** Null when the file is a healthy SQLite database, otherwise what is wrong with it. */
function checkDatabase(path: string): string | null {
  if (!existsSync(path)) return `missing ${DB_ENTRY}`;
  try {
    const db = new Database(path, { readonly: true });
    try {
      const rows = db.query("PRAGMA integrity_check").all() as { integrity_check: string }[];
      const result = rows.map((r) => r.integrity_check).join("; ");
      return result === "ok" ? null : `integrity check failed: ${result}`;
    } finally {
      db.close();
    }
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

const isDir = (path: string) => existsSync(path) && statSync(path).isDirectory();

/** `YYYYMMDD-HHMMSS` in Bangkok time. */
function stamp(date: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: APP_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}${parts.month}${parts.day}-${parts.hour}${parts.minute}${parts.second}`;
}

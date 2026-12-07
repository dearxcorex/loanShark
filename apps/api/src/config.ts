import { dirname, join } from "node:path";
import { DEFAULT_KEEP } from "./backup/backup";

const databasePath = process.env.DATABASE_PATH || "./data/loanshark.db";

/** Runtime configuration, read once from the environment. Relative paths resolve from the working directory. */
export const config = {
  port: Number(process.env.PORT || 3000),
  databasePath,
  /** Uploaded slips. Defaults to `uploads/` next to the database, so the same volume holds both. */
  uploadDir: process.env.UPLOAD_DIR || join(dirname(databasePath), "uploads"),
  /** Where `bun run backup` writes archives. Defaults to `backups/` next to the database. */
  backupDir: process.env.BACKUP_DIR || join(dirname(databasePath), "backups"),
  /** How many backup archives to keep (newest first). */
  backupKeep: Number(process.env.BACKUP_KEEP || DEFAULT_KEEP),
  /** Built SPA directory. Unset in dev, where Vite serves the web app. */
  webDist: process.env.WEB_DIST || undefined,
  /** Session cookies are `Secure` in production (served over HTTPS). */
  secureCookies: process.env.NODE_ENV === "production",
  /** Set TRUST_PROXY=1 behind a reverse proxy so login rate limiting sees real client IPs. */
  trustProxy: process.env.TRUST_PROXY === "1",
};

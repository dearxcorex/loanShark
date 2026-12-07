import { config } from "../config";
import { createBackup } from "./backup";

// Usage: bun run backup   (safe while the server is running; see README "Backup & restore")
// Failures throw with a stack trace and a non-zero exit, which is what cron logs need.
const archive = await createBackup({
  databasePath: config.databasePath,
  uploadDir: config.uploadDir,
  backupDir: config.backupDir,
  keep: config.backupKeep,
});
console.log(`Backup written to ${archive} (keeping the newest ${config.backupKeep})`);

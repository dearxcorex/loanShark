import { config } from "../config";
import { restoreBackup } from "./backup";

// Usage: bun run restore -- <archive.tar.gz>   (stop the server first; see README "Backup & restore")
const archive = process.argv[2];
if (!archive) {
  console.error("Usage: bun run restore -- <path/to/loanshark-YYYYMMDD-HHMMSS.tar.gz>");
  process.exit(1);
}
await restoreBackup({ archive, databasePath: config.databasePath, uploadDir: config.uploadDir });
console.log(`Restored ${archive} into ${config.databasePath} and ${config.uploadDir}`);

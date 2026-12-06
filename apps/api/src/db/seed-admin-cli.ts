import { UserInputError } from "../auth/users";
import { config } from "../config";
import { openMigratedDb } from "./migrate";
import { seedAdmin } from "./seed-admin";

// Usage: ADMIN_PASSWORD=… bun run seed:admin -- --name "ชื่อ" --phone 0812345678
try {
  const admin = await seedAdmin(openMigratedDb(config.databasePath), process.argv.slice(2), process.env);
  console.log(`Admin "${admin.name}" (${admin.phone}) created in ${config.databasePath}`);
} catch (err) {
  const badArgs = err instanceof Error && "code" in err && String(err.code).startsWith("ERR_PARSE_ARGS");
  if (!(err instanceof UserInputError || badArgs)) throw err;
  console.error(`seed:admin: ${err.message}`);
  process.exit(1);
}

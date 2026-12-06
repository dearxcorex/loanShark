import { config } from "../config";
import { openMigratedDb } from "./migrate";

openMigratedDb(config.databasePath);
console.log(`Migrations applied to ${config.databasePath}`);

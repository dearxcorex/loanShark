import { createApp } from "./app";
import { config } from "./config";
import { openMigratedDb } from "./db/migrate";

const db = openMigratedDb(config.databasePath);

createApp({ db, webDist: config.webDist }).listen(config.port);
console.log(`LoanShark API listening on http://localhost:${config.port}`);

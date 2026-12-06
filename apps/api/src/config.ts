/** Runtime configuration, read once from the environment. Relative paths resolve from the working directory. */
export const config = {
  port: Number(process.env.PORT || 3000),
  databasePath: process.env.DATABASE_PATH || "./data/loanshark.db",
  /** Built SPA directory. Unset in dev, where Vite serves the web app. */
  webDist: process.env.WEB_DIST || undefined,
};

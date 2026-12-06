# 14 — Deploy + backups

**What to build:** LoanShark can be deployed to a VPS as a single container, and its data is protected:
- A Docker Compose file with persistent volumes for the SQLite database and the slips directory. Migrations run on start.
- A sample Caddy config for HTTPS with automatic certificates. Secure cookies are enabled in production.
- A nightly backup script: a consistent SQLite snapshot (`VACUUM INTO` or the `.backup` API, not a raw file copy) plus an archive of the slips folder, with rotation. There's a documented restore procedure, and it has been tested once.

**Blocked by:** 08 — Borrower uploads slip

**Status:** ready-for-agent

- [ ] `docker compose up` on a fresh machine serves the app; data survives a container rebuild
- [ ] Production env vars documented (session secret if any, data paths, admin seed)
- [ ] Backup script + cron example; restore steps verified by restoring into a fresh container
- [ ] README "Deploy" and "Backup & restore" sections

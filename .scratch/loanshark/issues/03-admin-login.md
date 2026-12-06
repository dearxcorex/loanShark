# 03 — Admin login

**What to build:** An admin can log in with phone + password and reach a protected admin area, then log out. The first admin is created by a CLI/seed script. Sessions are server-side rows in SQLite, referenced by an httpOnly, SameSite cookie (Secure in production). Passwords are hashed with `Bun.password` (argon2). Login is rate-limited. Route guards enforce role: borrowers can never reach admin APIs or pages.

**Blocked by:** 01 — Walking skeleton

**Status:** ready-for-agent

- [ ] `users` table (id, role admin|borrower, name, phone unique, password_hash, must_change_pw, active, created_at) and `sessions` table (id, user_id, expires_at)
- [ ] Seed script creates an admin from CLI args/env
- [ ] Login with a wrong password or an inactive user fails with a generic message; repeated failures are rate-limited per phone + IP
- [ ] Logout deletes the session server-side; expired sessions are rejected
- [ ] Reusable guards on the Elysia side: `requireUser`, `requireAdmin`
- [ ] Login page (Thai, Furrow-styled if 02 has landed) and a protected admin landing page
- [ ] API tests: unauthenticated → 401, borrower on an admin route → 403, admin → 200

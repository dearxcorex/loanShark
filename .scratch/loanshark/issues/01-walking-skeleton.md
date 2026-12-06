# 01 — Walking skeleton

**What to build:** A runnable end-to-end shell of LoanShark. A Bun-workspaces monorepo with a Vite + React SPA, an Elysia API, and a shared package. The SPA calls the API through Eden Treaty (end-to-end types) and shows "API OK" from a typed health call. SQLite is wired via Drizzle with migrations. `bun test` runs. A Dockerfile builds one image in which Elysia serves the built SPA plus the API.

Context for all tickets:
- Single lender. Roles: `admin` and `borrower`.
- Money is integer **satang**. Timezone is **Asia/Bangkok**. UI is Thai, THB only.
- Workspaces: `apps/web` (Vite + React), `apps/api` (Elysia), `packages/shared`.

**Blocked by:** None — can start immediately.

**Status:** ready-for-agent

- [ ] `bun install` at the root installs all workspaces
- [ ] One dev command runs API + web with hot reload; web proxies API calls in dev
- [ ] Web renders the health result via an Eden Treaty client (type error if the API shape changes)
- [ ] Drizzle configured for SQLite (`bun:sqlite`), with a migration command and an empty initial migration
- [ ] `bun test` runs in both api and shared, with at least one passing test
- [ ] Production build: the Docker image serves the SPA (with history-API fallback) and `/api/*` from one Elysia process
- [ ] README explains dev, test, and build commands

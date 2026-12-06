# LoanShark

Single-lender loan tracker. Thai UI, THB only, money stored as integer satang, all dates in `Asia/Bangkok`.

## Layout

Bun workspaces monorepo:

| Path              | What                                                              |
| ----------------- | ----------------------------------------------------------------- |
| `apps/api`        | Elysia API (`/api/*`), SQLite via Drizzle (`bun:sqlite`)          |
| `apps/web`        | Vite + React SPA; talks to the API through an Eden Treaty client  |
| `packages/shared` | Code shared by api and web                                        |

The web app imports the API's `App` type, so changing an API response shape is a type error in `apps/web`.

## Requirements

- [Bun](https://bun.sh) 1.3+
- Docker (for the production image)

## Develop

```sh
bun install      # installs every workspace
bun run dev      # API on :3000 (bun --watch) + web on :5173 (Vite HMR)
```

Open http://localhost:5173. Vite proxies `/api/*` to the API, so the browser only ever talks to one origin.
Vite does not typecheck — run `bun run typecheck` (also part of `bun run build`) to catch API/web contract breaks.

## UI

- Theme: Hallmark **Furrow**. Raw tokens (`--furrow-*`) live once in `apps/web/src/index.css` and are mapped
  onto shadcn/ui variables and Tailwind utilities. Components use semantic classes only (`bg-primary`,
  `text-destructive`, `shadow-card`, …), never literal colours.
- Fonts: Red Hat Display / Text / Mono, with IBM Plex Sans Thai as the Thai fallback in every stack (self-hosted via Fontsource).
- Components: shadcn/ui in `apps/web/src/components/ui` (add more with `bunx shadcn@latest add <name>` from `apps/web`).
  App-level pieces: `StatusBadge`, `Money` (uses `formatSatang` from shared), `DatePicker`.
- Copy: all Thai UI text lives in `apps/web/src/strings.ts`.
- Shells: admin at `/admin/*` (sidebar, desktop-first), borrower at `/me/*` (mobile-first, bottom tabs).
  In dev, `/admin/ui` shows a gallery of every base component.

## Test & typecheck

```sh
bun run test       # bun test in packages/shared and apps/api
bun run typecheck  # tsc --noEmit in every workspace
```

## Database

SQLite file at `DATABASE_PATH` (default `apps/api/data/loanshark.db`). Migrations live in `apps/api/drizzle/`.

```sh
bun run db:generate   # after editing apps/api/src/db/schema.ts, generate a migration
bun run db:migrate    # apply pending migrations
```

The server also applies pending migrations on startup.

## Build & run (production)

One image, one Elysia process: it serves `/api/*` and the built SPA, falling back to `index.html` for client-side routes.

```sh
docker build -t loanshark .
docker run -p 3000:3000 -v loanshark-data:/data loanshark
```

Environment variables:

| Variable        | Default (image)          | Purpose                                     |
| --------------- | ------------------------ | ------------------------------------------- |
| `PORT`          | `3000`                   | HTTP port                                   |
| `DATABASE_PATH` | `/data/loanshark.db`     | SQLite file; mount `/data` as a volume      |
| `WEB_DIST`      | `/app/apps/web/dist`     | Built SPA; unset in dev (Vite serves it)    |

Without Docker: `bun run build` builds the SPA, then `WEB_DIST=$PWD/apps/web/dist bun run start`
(the API runs from `apps/api`, so relative `WEB_DIST`/`DATABASE_PATH` resolve from there).

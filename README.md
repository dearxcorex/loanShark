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

## Accounts & login

Users log in with phone + password at `/login`. Admins land on `/admin`, borrowers on `/me`.

Create the first admin (the password is read only from the environment, never from argv):

```sh
ADMIN_PASSWORD='choose-a-long-one' bun run seed:admin -- --name "ชื่อผู้ดูแล" --phone 0812345678
```

- Sessions are rows in `sessions` (7 days). The browser holds only an httpOnly, SameSite=Lax `session` cookie
  (`Secure` when `NODE_ENV=production`, which the Docker image sets — so the image must be served over HTTPS,
  or browsers will drop the cookie and login silently fails). Logout deletes the row.
- Passwords are hashed with `Bun.password` (argon2id).
- 5 failed logins for the same phone + IP within 15 minutes lock that pair out for 15 minutes (in memory, per process).
  Behind a reverse proxy, set `TRUST_PROXY=1`; otherwise every client shares the proxy's IP and one person's failed
  attempts lock that phone out for everyone.
- API routes opt in to guards with `{ requireUser: true }`, `{ requireAdmin: true }` or `{ requireBorrower: true }` (`apps/api/src/auth/guards.ts`):
  no session → 401, wrong role → 403 `forbidden`.
- A user on a temporary password (`must_change_pw`) gets 403 `password_change_required` from every guarded route
  except the few marked `{ requireSession: true }` (`/auth/me`, `/auth/change-password`). The SPA sends them to
  `/change-password`. Changing the password signs out their other sessions.

## Borrowers

Admins manage borrowers at `/admin/borrowers` (API: `/api/admin/borrowers`). A new borrower gets a temporary
password from the admin and must set their own at first login. Resetting a password does the same and signs the
borrower out everywhere; deactivating signs them out and blocks login until reactivated.

## Loans

Admins create loans at `/admin/loans/new` (API: `POST /api/admin/loans`), with a live schedule preview, and see them at
`/admin/loans` (filter by borrower and status) and `/admin/loans/:id`. Only active borrowers can get a new loan.

The interest and schedule logic is `planLoan` in `packages/shared/src/schedule.ts`, shared by the form preview and
the API, so the preview is exactly what gets saved:

- **Flat interest**, frozen at creation: principal × rate × duration in the rate's period, rounded half-up to whole
  satang. Durations convert with 1 month = 30 days and 1 year = 365 days = 12 months.
- **Instalments** are equal amounts rounded **up** to whole baht; the last takes what is left
  (10,000 over 3 → 3,334 / 3,334 / 3,332; 5,350 over 30 → 179 × 29 and 159). If rounding up would leave the last
  instalment nothing (100 over 30: 4 × 29 > 100), they round down instead (3 × 29 and 13).
  If the total is under one baht per instalment, it splits in satang instead.
- **Due dates** step from the start date: the first is one period after it. Monthly loans keep the start day, using
  the month's last day when it has none (31 → Feb 28/29 → Mar 31).
- Limits: principal ≤ 100 million baht, rate ≤ 1,000% per period, 1–1,000 instalments (`loanTermsError`).

The loan, its instalments and the `loan.created` audit entry are written in one transaction.

## Borrower home & due alerts

Borrowers see their loans at `/me` (API: `GET /api/me/loans`) and each schedule at `/me/loans/:id`
(`GET /api/me/loans/:id`). These routes use the `requireBorrower` guard, so admins get 403. Every query is
scoped to the signed-in borrower, so another borrower's loan is a 404, the same as a loan that doesn't exist.
The admin's loan note is never sent to the borrower.

Due states come from `dueState` / `dueAlert` in `packages/shared/src/due.ts` and are worked out per request. There
is no cron. They are judged by the **Bangkok** calendar date:

- `overdue`: the due date is before today and the instalment isn't fully paid (a part-paid one still counts)
- `due_today`, or `due_soon` within `DUE_SOON_DAYS` (3) days; anything later is `upcoming`
- The banner shows the single most urgent instalment across active loans (the earliest due date still owed)
  and the amount still owed on it.

Only `active` loans alert. Settled, written-off and cancelled loans are listed under history.

The web client creates Eden Treaty with `parseDate: false`. Otherwise Eden turns any date-like string,
including `YYYY-MM-DD` due dates, into a `Date` at runtime while the types still say `string`.

## Payments

Admins record cash or other slip-less payments with **Record payment** on `/admin/loans/:id`
(API: `POST /api/admin/loans/:id/payments` with `amountSatang`, `transferredAt` as ISO 8601 with an offset, and an
optional `note`). Manual payments are approved on creation and applied at once. The loan detail response includes
`paidSatang`, `remainingSatang`, `overpaidSatang` and `payments` (newest first, each with its allocations).

**Punctuality.** Due dates stay as agreed; lateness comes from when the money was actually transferred. A paid
instalment's `paidOn` is the Bangkok date of the `transferredAt` of the approved payment that brought it to its full
amount, and `daysLate` is how far that falls after `dueDate` (0 when on time or early). Both loan detail responses
(admin `GET /api/admin/loans/:id` and borrower `GET /api/me/loans/:id`) carry these per instalment plus a
`punctuality` summary: `onTimeCount`, `lateCount`, `averageDaysLate`, `maxDaysLate`, `overdueCount` and
`maxOverdueDays`. Logic: `paymentPunctuality` in `packages/shared/src/punctuality.ts`. To record a late payment, set
the real transfer date in **Record payment**. Don't move the due date.

Allocation is `allocatePayment` in `packages/shared/src/allocate.ts`. The record-payment dialog uses it for a live
preview, and the API uses it when applying a payment:

- The oldest unpaid instalment (lowest `seq`) comes first, and a part-paid one is topped up before moving on.
- Money left after the final instalment is stored as `overpaid_satang` on the payment and flagged on the loan page.
  It is never discarded.
- Once every instalment is `paid`, the loan becomes `settled`. Only `active` loans take manual payments
  (otherwise 422 `loan_not_active`).

`applyPayment` (`apps/api/src/payments/payments.ts`) writes the allocations, instalment updates, settlement and the
`payment.manual_recorded` audit entry in one transaction, together with the payment row. Slip approval reuses it.

## Loan lifecycle

From the loan detail page an admin can end or reshape an **active** loan. Settled, written-off and cancelled are
final: every action below, manual payments, slip uploads and slip approvals on such a loan get 422 `loan_not_active`.
Each action has a confirmation dialog and writes an audit entry (`loan.settled`, `loan.written_off`,
`loan.cancelled`, `loan.schedule_edited`) with the state before and after, in the same transaction.
The rules live in `apps/api/src/loans/lifecycle.ts`.

- **Settle early** (`POST /api/admin/loans/:id/settle`): a final amount from 0 up to what is still owed
  (more is 422 `settlement_exceeds_remaining`). It is stored as an approved payment with source `settlement` and
  applied like any other; instalments still owed afterwards become `closed`. The difference is the discount.
- **Write off** (`POST …/write-off`): needs a reason. The schedule is kept as is, so what is left unpaid shows what was lost.
- **Cancel** (`POST …/cancel`): only while the loan has no approved payment (else 422 `loan_has_payments`).
  Nothing is deleted: the schedule is closed and the loan stays in history. Pending slips stay for the admin to reject.
- **Edit schedule** (`PATCH …/installments`): new due dates and amounts for instalments not fully paid, checked by
  `planScheduleEdit` (`packages/shared/src/schedule-edit.ts`), which the dialog also uses for its preview. A paid
  instalment's amount is locked but its due date can be corrected; closed instalments are fully locked; a part-paid
  one cannot go below `paid_satang`; due dates stay in order. If the
  schedule total changes, the dialog shows the difference before saving, and the loan page shows the new schedule
  total next to the contract total. If nothing is owed afterwards, the loan settles.

The loan keeps `closed_at` and `closed_reason` (write-off/cancel reason, or the settlement note). "Remaining" is
what is still owed on unpaid and part-paid instalments (`openOwedSatang`), so closed instalments no longer count.

## Slip uploads

Borrowers send transfer slips at `/me/upload` (**Upload slip** on the home screen), choosing one of their active loans.
The amount is pre-filled with what is still owed on that loan's next instalment. The API is `POST /api/me/payments`
(multipart: `loanId`, `amountSatang`, `transferredAt`, optional `note`, and the `slip` file). The payment is saved as
`pending` and is **not** applied to instalments until the admin approves it. Borrowers see all their payments, with
status and any rejection reason, at `/me/history` (`GET /api/me/payments`, `GET /api/me/payments/:id`).

- Files are checked by **content** (`uploadError` in `packages/shared/src/upload.ts`, which reads the leading bytes): JPG, PNG,
  WebP or PDF only, at most 5 MB. The name and claimed MIME type are ignored. The upload form checks size and type the same way
  before sending.
- Files are stored in `UPLOAD_DIR` (default `uploads/` next to the database, so on the `/data` volume in Docker) under
  random names (`apps/api/src/uploads/file-store.ts`). Nothing serves that directory statically.
- The SHA-256 of every slip is stored with a unique index. Uploading an identical file again gets 409 `duplicate_slip`.
  If saving the payment fails after the file was written, the file is deleted.
- `GET /api/payments/:id/slip` serves the file to the owning borrower or any admin (`nosniff`, `no-store`). Anyone else
  gets 404, the same as for a payment that doesn't exist. Another borrower's loan or payment is also 404.

## Audit log

Every admin change writes a row to `audit_log` with `writeAudit(tx, …)` (`apps/api/src/audit/audit.ts`), inside the
same transaction as the change. Add new action names to `AuditAction` there. Never put secrets in `data`.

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
| `TRUST_PROXY`   | unset                    | `1` behind a reverse proxy, so login rate limiting uses `X-Forwarded-For` |
| `UPLOAD_DIR`    | `/data/uploads`          | Uploaded slips; private, never served statically |
| `NODE_ENV`      | `production`             | `production` makes the session cookie `Secure` (HTTPS only) |
| `BACKUP_DIR`    | `/backups`               | Where `bun run backup` writes archives (outside the image: `backups/` next to the database) |
| `BACKUP_KEEP`   | `14`                     | How many backup archives to keep                |
| `ADMIN_PASSWORD`| unset                    | Only read by `seed:admin`, once, to create the first admin |

There is no session secret: sessions are random tokens stored in the database, so nothing else needs to be kept safe
besides the `/data` volume itself.

Without Docker: `bun run build` builds the SPA, then `WEB_DIST=$PWD/apps/web/dist bun run start`
(the API runs from `apps/api`, so relative `WEB_DIST`/`DATABASE_PATH` resolve from there).

## Deploy

On a VPS with Docker and Docker Compose, from a clone of this repo (e.g. in `/opt/loanshark`):

1. Point a DNS record (A/AAAA) for your domain at the server and open ports 80 and 443.
2. `cp .env.example .env` and set `DOMAIN` (and `BACKUP_KEEP` if 14 nightly backups is not what you want).
3. `docker compose up -d --build`

That starts two containers ([`docker-compose.yml`](docker-compose.yml)):

- **app**: the LoanShark image with `NODE_ENV=production` and `TRUST_PROXY=1`. It applies pending migrations on
  start. Its port is not published; only Caddy reaches it. Named volumes keep the data across rebuilds:
  `loanshark-data` (`/data`: the database and `uploads/`) and `loanshark-backups` (`/backups`).
- **caddy**: HTTPS in front of the app ([`deploy/Caddyfile`](deploy/Caddyfile)). It gets and renews a Let's Encrypt
  certificate for `DOMAIN` automatically and keeps it in the `caddy-data` volume. Without a `DOMAIN` it serves
  `https://localhost` with its own local CA (the browser will warn), which is enough to try the stack out.

Create the first admin (`read -s` keeps the password out of your shell history):

```sh
read -s ADMIN_PASSWORD && export ADMIN_PASSWORD
docker compose exec -e ADMIN_PASSWORD app bun run seed:admin -- --name "ชื่อผู้ดูแล" --phone 0812345678
unset ADMIN_PASSWORD
```

Updating: `git pull && docker compose up -d --build`. The volumes stay; new migrations run when the app starts.
Take a backup first.

Never `docker compose down -v`: `-v` deletes the volumes, and with them every loan, payment and slip.

## Backup & restore

`bun run backup` ([`apps/api/src/backup/backup.ts`](apps/api/src/backup/backup.ts)) writes one archive,
`loanshark-YYYYMMDD-HHMMSS.tar.gz` (Bangkok time), to `BACKUP_DIR`, then deletes all but the newest `BACKUP_KEEP`.
The archive holds:

- `loanshark.db`: a consistent snapshot made with SQLite's `VACUUM INTO`, not a copy of the file. It is safe to run
  while the app is serving, and nothing in the WAL is lost.
- `uploads/`: every slip and the payment QR. It is archived after the snapshot, so every file the snapshot refers to is
  included. A slip uploaded in between is in the archive but not in the database, and does no harm.

Run it nightly from the host's crontab ([`deploy/crontab.example`](deploy/crontab.example)):

```cron
0 3 * * * cd /opt/loanshark && docker compose exec -T app bun run backup >> /var/log/loanshark-backup.log 2>&1
```

The time is the server's: on a UTC server, `0 20 * * *` is 03:00 in Bangkok.

Archives hold everything in the database, including password hashes and live session tokens. Keep off-site copies
somewhere only you can read, and encrypt them if they leave machines you control.

Archives in the `loanshark-backups` volume sit on the same disk as the data. Copy them off the server too:
`rm -rf ./backups && docker compose cp app:/backups ./backups` mirrors them into `./backups` (git-ignored), which you
can then sync somewhere else.

### Restore

`bun run restore -- <archive>` unpacks the archive and runs `PRAGMA integrity_check` on its database. Only if that
passes does it replace the database (and remove any stale `-wal`/`-shm` files) and the whole `uploads/` directory.
**The app must be stopped**, or it will keep writing to the old database.

```sh
docker compose stop app
docker compose run --rm --no-deps -v "$PWD/backups/loanshark-20261207-030000.tar.gz:/restore.tar.gz:ro" \
  app bun run restore -- /restore.tar.gz
docker compose start app      # or `up -d` on a fresh machine
```

On a fresh machine, do steps 1–2 of [Deploy](#deploy), run the `restore` command above (it builds the image and
creates the volumes), then `docker compose up -d --build`. Sessions are in the database, so users stay signed in
across a restore unless their session has expired.

Tested on 2026-12-07: data and the QR file survived `docker compose up -d --build --force-recreate`. A backup taken
from the running stack, restored into a separate Compose project with new, empty volumes, gave a working app with the
same admin login, payment details and the QR file byte for byte.

Outside Docker, the same commands work against `DATABASE_PATH` / `UPLOAD_DIR` / `BACKUP_DIR`. They run from
`apps/api`, so give `restore` an absolute archive path.

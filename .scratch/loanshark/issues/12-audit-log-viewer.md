# 12 — Audit log viewer

**What to build:** An admin-only page listing audit entries, newest first: when, which admin, the action, and a link to the affected borrower/loan/payment, with the data expandable. Filters: actor, action, entity, date range. Paginated.

**Blocked by:** 04 — Borrower accounts + audit helper

**Status:** ready-for-agent

- [ ] Read-only; no API exists to edit or delete audit entries
- [ ] Filters and pagination work server-side
- [ ] Borrower cannot access (authorization test)

# 06 — Borrower home + due alerts

**What to build:** A borrower logs in on their phone and sees their active loans, each loan's schedule, and an **alert banner** for their most urgent instalment: "due in N days" (within 3 days), "due today", or "overdue N days", with the amount still owed. Alerts are worked out when the page is requested. There's no cron and no external channel.

The due/overdue logic is a pure function in `packages/shared`, built **test-first**. Overdue means the due date (Bangkok) is before today and the instalment isn't fully paid.

**Blocked by:** 05 — Create loan with schedule

**Status:** ready-for-agent

- [ ] Tests first: due-state for upcoming/3-day window/today/overdue/paid/partial, Bangkok date boundaries (around midnight UTC+7)
- [ ] Borrower API returns only the logged-in borrower's own loans
- [ ] Mobile-first borrower home: banner, next instalment card, loan list → schedule view with status badges
- [ ] Settled/written-off/cancelled loans appear under a "history" section without alerts
- [ ] **Authorization tests:** borrower A cannot fetch borrower B's loan or instalments by id (404/403); a borrower cannot reach admin endpoints

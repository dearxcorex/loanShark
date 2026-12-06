# 10 — Admin dashboard home

**What to build:** The admin's landing page gives the day's picture at a glance:
- **Summary cards:** total lent out (principal of active loans), total still owed, collected this month (approved payments, Bangkok month), overdue amount.
- **Slips waiting for review** at the top, linking into the ticket 09 queue.
- **Overdue list:** borrower, loan, days late, amount owed, with a link to the loan.
- **Due in the next 7 days** list.

**Blocked by:** 09 — Slip review

**Status:** ready-for-agent

- [ ] Aggregations computed server-side in satang; tests cover them with a seeded fixture (including partial payments and a written-off loan excluded from "still owed")
- [ ] Overdue and due-soon use the same shared due-state function as the borrower alerts
- [ ] Furrow-styled cards and tables; amounts use tabular numerals
- [ ] Empty states for each section

# 09 — Slip review

**What to build:** The admin has a **review queue** of pending slips. Each item shows a large slip preview next to the borrower, the loan, the amount they entered, and the transfer time. The admin can:
- **Approve**, optionally correcting the amount first. The payment is then applied using the allocation function from ticket 07.
- **Reject**, with a reason. The reason is required.

The borrower sees the result and any rejection reason in their payment history.

**Blocked by:** 07 — Manual payment + money allocation; 08 — Borrower uploads slip

**Status:** ready-for-agent

- [ ] Queue page, oldest first, with a count badge in the admin navigation
- [ ] Approve: status → approved, reviewed_by/at set, corrected amount stored, allocation applied — all in one transaction
- [ ] Reject: reason required; no money applied
- [ ] A payment can only be reviewed once (approving/rejecting a non-pending payment returns 409)
- [ ] Audit entries for approve (including original vs corrected amount) and reject
- [ ] Borrower's banner and schedule reflect the approved payment
- [ ] **Authorization tests:** a borrower cannot approve or reject

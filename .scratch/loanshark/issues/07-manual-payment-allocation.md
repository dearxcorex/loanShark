# 07 — Manual payment + money allocation

**What to build:** The admin records a cash or manual payment against a loan (amount, date/time, optional note; no slip required). It is applied immediately, and the loan's instalments update. The allocation logic is a pure function in `packages/shared`, built **test-first**, and is reused later by slip approval (ticket 09).

Allocation rules:
- Money goes to the **oldest unpaid instalment first**. A partial payment leaves that instalment `partial`. Anything left over moves on to the next instalment.
- Money left after the final instalment is recorded as **overpayment** on the payment and flagged for the admin. It is not silently discarded.
- Only **approved** payments are applied. Manual payments are approved as soon as they're created.
- When all instalments are paid, the loan becomes `settled`.

Tables: `payments(id, loan_id, submitted_by, amount_satang, transferred_at, slip_path, slip_sha256 unique nullable, status pending|approved|rejected, reject_reason, reviewed_by, reviewed_at, source slip|manual, note, overpaid_satang)`, `payment_allocations(payment_id, installment_id, amount_satang)`.

**Blocked by:** 05 — Create loan with schedule

**Status:** ready-for-agent

- [ ] Tests first: exact payment, partial, multi-instalment spill, overpayment, payment on an already-settled loan, sum of allocations == applied amount
- [ ] Allocation and instalment updates happen in one transaction
- [ ] Admin "record payment" dialog on the loan detail page; payment history list showing allocations
- [ ] Loan auto-settles when fully paid; overpayment visibly flagged
- [ ] Audit entry "manual payment recorded"

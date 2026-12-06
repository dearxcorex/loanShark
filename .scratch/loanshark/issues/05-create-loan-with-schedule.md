# 05 — Create loan with schedule

**What to build:** The admin creates a loan for a borrower and immediately sees its instalment schedule on a loan detail page. The schedule and interest logic is a pure module in `packages/shared`, built **test-first**.

Rules:
- **Inputs:** principal (satang), interest rate in basis points (0 = no interest), interest period (`month` | `year`), frequency (`daily` | `weekly` | `monthly`), instalment count, start date (Bangkok date), optional note.
- **Interest:** flat. Total interest = principal × rate × duration expressed in the interest period, rounded to whole satang. It is calculated at creation and **frozen** on the loan.
- **Instalment amounts:** total = principal + interest, split into equal instalments. The **last instalment absorbs the rounding** (e.g. 10,000 over 3 → 3,333 / 3,333 / 3,334 baht).
- **Due dates:** step from the start date by the frequency. For monthly loans, if the anchor day doesn't exist in a month, use that month's last day (anchor 31 → Feb 28/29 → Mar 31).
- **Statuses:** loan status starts `active`. Instalments start `unpaid` with `paid_satang = 0`.

Tables: `loans(id, borrower_id, principal_satang, interest_bp, interest_period, total_interest_satang, frequency, installment_count, start_date, status, note, created_at)`, `installments(id, loan_id, seq, due_date, amount_satang, paid_satang, status)`.

**Blocked by:** 04 — Borrower accounts + audit helper

**Status:** ready-for-agent

- [ ] Tests first for schedule generation: each frequency, rounding remainder on the last instalment, month-end anchoring, leap year, zero interest, monthly vs yearly rate
- [ ] Sum of instalments always equals principal + total interest (property-style test)
- [ ] Create-loan form with a live schedule preview before saving
- [ ] Loan and instalments are created in one transaction; audit entry "loan created"
- [ ] Loan list (filter by borrower and status) and loan detail page showing the schedule with status badges
- [ ] Validation: positive principal, count ≥ 1, the borrower must be active

# 11 — Loan lifecycle actions

**What to build:** From the loan detail page the admin can:
- **Settle early:** record a final amount, which may be a discount or a full payoff. The loan becomes `settled` and the remaining instalments are closed.
- **Write off:** the loan becomes `written_off`, with a reason.
- **Edit unpaid instalments:** change due dates and amounts. Fully paid instalments are locked. If the total changes, a confirmation shows the difference.
- **Cancel/archive:** allowed only when the loan has no approved payments. **No hard delete** once any payment exists.

**Blocked by:** 07 — Manual payment + money allocation

**Status:** ready-for-agent

- [ ] Each action has a confirmation dialog and writes an audit entry with before/after data
- [ ] Editing partial instalments cannot reduce them below `paid_satang`
- [ ] Non-active loans reject new slips and manual payments
- [ ] Tests for each state transition and its forbidden transitions

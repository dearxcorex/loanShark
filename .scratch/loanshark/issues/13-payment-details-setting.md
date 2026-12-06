# 13 — Payment details setting

**What to build:** On a Settings page, the admin enters where borrowers should send money: bank name, account name, account number, PromptPay ID, and optionally a PromptPay QR image. The borrower home and upload screen show these details, with a copy button for the account number and PromptPay ID, so borrowers know where to transfer before they upload a slip.

Uses a `settings(key, value)` table.

**Blocked by:** 06 — Borrower home + due alerts

**Status:** ready-for-agent

- [ ] Admin can edit and save; audit entry "settings updated"
- [ ] Borrower sees the details (read-only) on the home and upload screens; hidden gracefully if not set
- [ ] The QR image upload uses the same type/size validation as slips

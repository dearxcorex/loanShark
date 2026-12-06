# 04 — Borrower accounts + audit helper

**What to build:** The admin manages borrowers. They can create a borrower (name, phone, temporary password), list and search them, deactivate or reactivate them, and reset a password. On first login (or after a reset), a borrower is forced to set a new password before doing anything else. Deactivating a borrower ends their sessions right away.

This ticket also adds the **audit-log helper** that every later admin action uses: `audit_log(id, actor_id, action, entity, entity_id, data_json, created_at)`. All admin actions in this ticket write entries.

**Blocked by:** 03 — Admin login

**Status:** ready-for-agent

- [ ] Admin pages: borrower list (search by name/phone) and create/edit borrower form
- [ ] Phone numbers are normalised (Thai format) and unique
- [ ] Reset password sets a new temp password and `must_change_pw`; the borrower is redirected to change-password until done
- [ ] Deactivate revokes all of that user's sessions; inactive users cannot log in
- [ ] Audit entries written for: borrower created, updated, deactivated/reactivated, password reset
- [ ] Borrower login lands on a (placeholder) borrower home
- [ ] API tests cover the forced password change and that a borrower cannot call borrower-management endpoints

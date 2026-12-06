# 08 — Borrower uploads slip

**What to build:** From their home screen, a borrower taps **Upload slip**, chooses one of their active loans, attaches the slip image, and enters the amount, transfer date/time and an optional note. The payment is saved as `pending`, which doesn't affect instalments yet. The borrower sees it in their payment history as "pending review".

Slip storage:
- Files are saved on disk outside any public/static directory, under random names.
- Files are served only through an authenticated endpoint: the owning borrower or any admin. Everyone else gets 404.
- Allowed types are JPG/PNG/WebP/PDF, checked by file content and not only the extension. Max size 5 MB.
- The SHA-256 of the file is stored. Uploading an identical file again is rejected with a clear message.

**Blocked by:** 06 — Borrower home + due alerts

**Status:** ready-for-agent

- [ ] Mobile-friendly upload form (camera/gallery picker, image preview), with the amount pre-filled with the next amount due
- [ ] Server validates type, size, ownership of the loan, positive amount, and that the loan is active
- [ ] Duplicate hash is rejected; the stored file is not left orphaned on failure
- [ ] Payment history shows pending/approved/rejected status
- [ ] **Authorization tests:** borrower B cannot fetch borrower A's slip file or payment, and cannot upload against A's loan

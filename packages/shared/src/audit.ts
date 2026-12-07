/** Every audited admin action, as a dotted verb. New actions are added here, so the full set stays in one list. */
export const AUDIT_ACTIONS = [
  "borrower.created",
  "borrower.updated",
  "borrower.deactivated",
  "borrower.reactivated",
  "borrower.password_reset",
  "loan.created",
  "loan.settled",
  "loan.written_off",
  "loan.cancelled",
  "loan.schedule_edited",
  "payment.manual_recorded",
  "payment.approved",
  "payment.rejected",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/** Kind of record an audit entry is about. Payment actions are recorded against their loan, with `paymentId` in the data. */
export const AUDIT_ENTITIES = ["user", "loan"] as const;
export type AuditEntity = (typeof AUDIT_ENTITIES)[number];

/** Audit entries per page in the admin viewer. */
export const AUDIT_PAGE_SIZE = 50;

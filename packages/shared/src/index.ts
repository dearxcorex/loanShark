export { formatSatang, parseBaht, parsePercentToBp, satangToBahtInput } from "./money.ts";

export { APP_TIMEZONE } from "./timezone.ts";
export { bangkokDate, isIsoDate } from "./dates.ts";
export {
  type Allocation,
  type AllocationResult,
  type AllocInput,
  allocatePayment,
  installmentStatus,
  isValidPaymentAmount,
  MAX_PAYMENT_SATANG,
} from "./allocate.ts";
export {
  type AlertState,
  DASHBOARD_DUE_DAYS,
  daysUntilDue,
  DUE_SOON_DAYS, type DueAlert, type DueInput, type DueState, dueAlert, dueState, owedSatang } from "./due.ts";

/** Every API route is mounted under this prefix; everything else is the SPA. */
export const API_BASE_PATH = "/api";
export {
  type InstallmentTiming,
  type PaidEvent,
  paymentPunctuality,
  type PunctualityInput,
  type PunctualityStats,
} from "./punctuality.ts";
export { formatPhone, normalizePhone } from "./phone.ts";

/** Shortest password the API accepts. */
export const MIN_PASSWORD_LENGTH = 8;

export {
  FREQUENCIES,
  type Frequency,
  INSTALLMENT_STATUSES,
  type InstallmentStatus,
  INTEREST_PERIODS,
  type InterestPeriod,
  LOAN_STATUSES,
  type LoanStatus,
  type LoanPlan,
  type LoanTerms,
  type LoanTermsErrorCode,
  PAYMENT_SOURCES,
  PAYMENT_STATUSES,
  type PaymentSource,
  type PaymentStatus,
  loanTermsError,
  MAX_INSTALLMENTS,
  MAX_INTEREST_BP,
  MAX_PRINCIPAL_SATANG,
  type PlannedInstallment,
  planLoan,
} from "./schedule.ts";
export {
  type EditableInstallment,
  type InstallmentEdit,
  isLockedInstallment,
  isDueDateLocked,
  isOpenInstallment,
  openOwedSatang,
  type PayInstallmentsOption,
  payInstallmentsOptions,
  planScheduleEdit,
  type ScheduleChange,
  type ScheduleEditErrorCode,
  type ScheduleEditPlan,
} from "./schedule-edit.ts";
export {
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_MB,
  sniffUploadType,
  UPLOAD_ACCEPT,
  type UploadErrorCode,
  type UploadExt,
  UPLOAD_MIME,
  type UploadType,
  uploadError,
} from "./upload.ts";
export { AUDIT_ACTIONS, AUDIT_ENTITIES, AUDIT_PAGE_SIZE, type AuditAction, type AuditEntity } from "./audit.ts";
export {
  checkPaymentDetails,
  digitsOnly,
  MAX_PAYMENT_NAME_LENGTH,
  type PaymentDetailsErrorCode,
  type PaymentDetailsFields,
  type PaymentDetailsInput,
} from "./payment-details.ts";

/**
 * Canonical form of a Thai mobile number: 10 digits starting 06, 08 or 09 (e.g. "0812345678").
 * Accepts the spacing, dashes and +66 prefix people actually type. Returns null if it is not a Thai mobile.
 */
export function normalizePhone(input: string): string | null {
  const compact = input.trim().replace(/[\s\-.()]/g, "");
  const local = compact.replace(/^\+?66(?=[689]\d{8}$)/, "0");
  return /^0[689]\d{8}$/.test(local) ? local : null;
}

/** Display form of a stored phone: "0812345678" → "081-234-5678". Other input is returned unchanged. */
export function formatPhone(phone: string): string {
  const match = /^(0[689]\d)(\d{3})(\d{4})$/.exec(phone);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : phone;
}

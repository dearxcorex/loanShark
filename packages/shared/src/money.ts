const bahtFormat = new Intl.NumberFormat("th-TH", {
  style: "currency",
  currency: "THB",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Format an integer amount of satang (1/100 baht) for display, e.g. 123450 → "฿1,234.50". */
export function formatSatang(satang: number): string {
  if (!Number.isSafeInteger(satang)) throw new RangeError(`satang must be a safe integer, got ${satang}`);
  return bahtFormat.format(satang / 100);
}

/** Parses a non-negative decimal with up to two decimals ("1234.5") into hundredths (123450). */
function parseHundredths(input: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(input);
  if (!match) return null;
  const value = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(value) ? value : null;
}

/** An amount of baht as typed ("1,234.50", "฿99") → satang. Null if it is not a plain amount with ≤ 2 decimals. */
export function parseBaht(input: string): number | null {
  return parseHundredths(input.trim().replace(/^฿/, "").replace(/,/g, ""));
}

/** A percentage as typed ("1.5", "12%") → basis points (150, 1200). Null for negatives or > 2 decimals. */
export function parsePercentToBp(input: string): number | null {
  return parseHundredths(input.trim().replace(/%$/, "").trim());
}

/** Satang → the plain baht text a form input is pre-filled with ("1234.50"): no symbol or grouping. */
export function satangToBahtInput(satang: number): string {
  return (satang / 100).toFixed(2);
}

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

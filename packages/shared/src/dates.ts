import { APP_TIMEZONE } from "./timezone.ts";

const isoDateInBangkok = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** True for a real calendar date written `YYYY-MM-DD`. */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** The Bangkok calendar date (`YYYY-MM-DD`) at an instant, e.g. "today" for `Date.now()`. */
export function bangkokDate(epochMs: number): string {
  return isoDateInBangkok.format(epochMs);
}

import { APP_TIMEZONE, bangkokDate } from "@loanshark/shared";

const thaiDate = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeZone: APP_TIMEZONE });

/** Short Thai date in Bangkok time with Buddhist-era year, e.g. "5 ธ.ค. 2569". */
export function formatThaiDate(date: Date): string {
  return thaiDate.format(date);
}

/** A Bangkok calendar date (`YYYY-MM-DD`) as the instant it starts, for date pickers and `formatThaiDate`. */
export function isoDateToDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00+07:00`);
}

/** The Bangkok calendar date of a picked `Date`, as `YYYY-MM-DD`. */
export function dateToIsoDate(date: Date): string {
  return bangkokDate(date.getTime());
}

/** A Bangkok calendar date (`YYYY-MM-DD`) in short Thai form, e.g. "1 ม.ค. 2570". */
export function formatThaiDay(isoDate: string): string {
  return formatThaiDate(isoDateToDate(isoDate));
}

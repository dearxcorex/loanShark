import { APP_TIMEZONE, bangkokDate } from "@loanshark/shared";

const thaiDate = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeZone: APP_TIMEZONE });
const thaiDateTime = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: APP_TIMEZONE });
const bangkokClock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: APP_TIMEZONE,
});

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

/** Thai date and time in Bangkok, e.g. "1 ธ.ค. 2569 08:30". */
export function formatThaiDateTime(date: Date): string {
  return thaiDateTime.format(date);
}

/** The Bangkok wall-clock time of an instant as `HH:mm`, for time inputs. */
export function bangkokTime(epochMs: number): string {
  return bangkokClock.format(epochMs);
}

/** A Bangkok date (`YYYY-MM-DD`) and wall-clock time (`HH:mm`) as an ISO instant with the +07:00 offset. */
export function bangkokInstant(isoDate: string, time: string): string {
  return `${isoDate}T${time}:00+07:00`;
}

import { APP_TIMEZONE } from "@loanshark/shared";

const thaiDate = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeZone: APP_TIMEZONE });

/** Short Thai date in Bangkok time with Buddhist-era year, e.g. "5 ธ.ค. 2569". */
export function formatThaiDate(date: Date): string {
  return thaiDate.format(date);
}

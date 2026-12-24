/** Dates come from files, so they can be a day, a month, a year or nothing: "2023-02-07", "2023-02", "2023" or "". */
const DATE = /^(\d{4})(?:-(0[1-9]|1[0-2]))?(?:-(0[1-9]|[12]\d|3[01]))?$/;

export const isDate = (date: string) => DATE.test(date);

/** Whether one date is certainly before another. "2023" is not before "2023-05", because it might be later that year. */
export function isBefore(a: string, b: string): boolean {
  const length = Math.min(a.length, b.length);
  return a.slice(0, length) < b.slice(0, length);
}

/** The fewest years that can lie between two dates, so vague dates and leap years never make a gap look longer than it is. */
export function yearsBetween(a: string, b: string): number {
  const end = a.length === 4 ? `${a}-12-31` : a.length === 7 ? `${a}-28` : a;
  const start = b.length === 4 ? `${b}-01-01` : b.length === 7 ? `${b}-01` : b;
  return (Date.parse(start) - Date.parse(end)) / (366 * 24 * 3600 * 1000);
}

/** "2023-02-07" becomes "Feb 7, 2023", "2023-02" becomes "Feb 2023", and anything else stays as it is. */
export function shortDate(date: string): string {
  const [, year, month, day] = DATE.exec(date) ?? [];
  if (!year) return date || "No date";
  if (!month) return year;
  return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day ?? 1))).toLocaleDateString("en-US", { timeZone: "UTC", year: "numeric", month: "short", ...(day ? { day: "numeric" } : {}) });
}

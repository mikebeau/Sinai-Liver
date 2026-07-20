// Date helpers. We use plain 'YYYY-MM-DD' date strings and 'YYYY-MM' month
// strings everywhere to sidestep timezone bugs. All parsing is done in local
// time via explicit y/m/d construction.

export type DateStr = string; // YYYY-MM-DD
export type MonthStr = string; // YYYY-MM

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function toDateStr(year: number, month1: number, day: number): DateStr {
  return `${year}-${pad2(month1)}-${pad2(day)}`;
}

export function parseDate(d: DateStr): { y: number; m: number; day: number } {
  const [y, m, day] = d.split("-").map(Number);
  return { y, m, day };
}

/** Native Date at local midnight for a date string. */
export function asDate(d: DateStr): Date {
  const { y, m, day } = parseDate(d);
  return new Date(y, m - 1, day);
}

/** The calendar day before `d`, which may fall in the previous month. */
export function previousDay(d: DateStr): DateStr {
  const { y, m, day } = parseDate(d);
  const prev = new Date(y, m - 1, day - 1);
  return toDateStr(prev.getFullYear(), prev.getMonth() + 1, prev.getDate());
}

export function monthOf(d: DateStr): MonthStr {
  return d.slice(0, 7);
}

export function currentMonth(): MonthStr {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
}

/** All date strings in a given YYYY-MM month, in order. */
export function daysInMonth(month: MonthStr): DateStr[] {
  const [y, m] = month.split("-").map(Number);
  const count = new Date(y, m, 0).getDate(); // day 0 of next month = last day
  const out: DateStr[] = [];
  for (let day = 1; day <= count; day++) out.push(toDateStr(y, m, day));
  return out;
}

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function dayOfWeek(d: DateStr): number {
  return asDate(d).getDay(); // 0 = Sun ... 6 = Sat
}

export function weekdayName(d: DateStr): string {
  return WEEKDAY_NAMES[dayOfWeek(d)];
}

export function isWeekend(d: DateStr): boolean {
  const dow = dayOfWeek(d);
  return dow === 0 || dow === 6;
}

export function dayNumber(d: DateStr): number {
  return parseDate(d).day;
}

export function monthLabel(month: MonthStr): string {
  const [y, m] = month.split("-").map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

export function shiftMonth(month: MonthStr, delta: number): MonthStr {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

export function prettyDate(d: DateStr): string {
  const { day } = parseDate(d);
  return `${weekdayName(d)} ${day}`;
}

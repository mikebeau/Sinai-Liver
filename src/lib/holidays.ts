import { toDateStr, type DateStr, type MonthStr } from "./dates";

// US federal holidays, computed (no data entry needed). We mark the actual
// calendar date of each holiday; that date then uses the weekend/holiday shift
// schedule. weekday: 0 = Sunday … 6 = Saturday.

function nthWeekday(year: number, month1: number, weekday: number, n: number): DateStr {
  const firstDow = new Date(year, month1 - 1, 1).getDay();
  const offset = (weekday - firstDow + 7) % 7;
  return toDateStr(year, month1, 1 + offset + (n - 1) * 7);
}

function lastWeekday(year: number, month1: number, weekday: number): DateStr {
  const lastDay = new Date(year, month1, 0).getDate();
  const lastDow = new Date(year, month1 - 1, lastDay).getDay();
  const offset = (lastDow - weekday + 7) % 7;
  return toDateStr(year, month1, lastDay - offset);
}

/** Every US federal holiday in a given year, keyed by date → display name. */
export function federalHolidaysForYear(year: number): Map<DateStr, string> {
  const m = new Map<DateStr, string>();
  m.set(toDateStr(year, 1, 1), "New Year's Day");
  m.set(nthWeekday(year, 1, 1, 3), "MLK Jr. Day"); // 3rd Monday of January
  m.set(nthWeekday(year, 2, 1, 3), "Presidents' Day"); // 3rd Monday of February
  m.set(lastWeekday(year, 5, 1), "Memorial Day"); // last Monday of May
  m.set(toDateStr(year, 6, 19), "Juneteenth");
  m.set(toDateStr(year, 7, 4), "Independence Day");
  m.set(nthWeekday(year, 9, 1, 1), "Labor Day"); // 1st Monday of September
  m.set(nthWeekday(year, 10, 1, 2), "Columbus Day"); // 2nd Monday of October
  m.set(toDateStr(year, 11, 11), "Veterans Day");
  m.set(nthWeekday(year, 11, 4, 4), "Thanksgiving"); // 4th Thursday of November
  m.set(toDateStr(year, 12, 25), "Christmas Day");
  return m;
}

/** Federal holidays falling within a given YYYY-MM month. */
export function federalHolidaysForMonth(month: MonthStr): Map<DateStr, string> {
  const year = Number(month.slice(0, 4));
  const out = new Map<DateStr, string>();
  for (const [date, name] of federalHolidaysForYear(year)) {
    if (date.slice(0, 7) === month) out.set(date, name);
  }
  return out;
}

/**
 * Merge admin-entered holidays with the automatic federal ones for a month.
 * Returns the full holiday date set plus a date → name map (federal names only;
 * manually-added dates have no name and display as a generic "Holiday").
 */
export function mergedHolidays(
  month: MonthStr,
  stored: Iterable<DateStr>,
): { set: Set<DateStr>; names: Map<DateStr, string> } {
  const names = federalHolidaysForMonth(month);
  const set = new Set<DateStr>(names.keys());
  // Shift shapes depend on whether the *previous* day was a holiday, so the set
  // has to reach one day past each end of the month. The names map stays
  // in-month — it only drives display.
  const [y, m] = month.split("-").map(Number);
  const dayBefore = new Date(y, m - 1, 0); // day 0 = last day of previous month
  const dayAfter = new Date(y, m, 1); // first day of next month
  for (const d of [dayBefore, dayAfter]) {
    const iso = toDateStr(d.getFullYear(), d.getMonth() + 1, d.getDate());
    if (federalHolidaysForYear(d.getFullYear()).has(iso)) set.add(iso);
  }
  for (const d of stored) set.add(d);
  return { set, names };
}

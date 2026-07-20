import {
  dayNumber,
  daysInMonth,
  isWeekend as isWeekendDate,
  weekdayName,
  type DateStr,
  type MonthStr,
} from "./dates";
import { shiftsForDate, type ShiftDef } from "./shifts";
import type { Role } from "./types";
import { mergedHolidays } from "./holidays";

export interface DayView {
  date: DateStr;
  dayNum: number;
  weekday: string;
  isWeekend: boolean;
  isHoliday: boolean;
  holidayName: string | null;
  usesWeekendSchedule: boolean;
  shifts: ShiftDef[];
}

// Precomputes the calendar structure for a month so client components don't
// need date logic. Weekend/holiday days carry the 2-shift schedule. The passed
// `holidays` set is the admin-entered ones; federal holidays are merged in
// automatically. `role` decides which shifts each day carries — perfusionists
// run the same two 12-hour shifts every day.
export function buildMonthView(
  month: MonthStr,
  holidays: Set<DateStr>,
  role: Role = "monitor",
): DayView[] {
  const { set, names } = mergedHolidays(month, holidays);
  return daysInMonth(month).map((date) => {
    const weekend = isWeekendDate(date);
    const holiday = set.has(date);
    return {
      date,
      dayNum: dayNumber(date),
      weekday: weekdayName(date),
      isWeekend: weekend,
      isHoliday: holiday,
      holidayName: names.get(date) ?? null,
      usesWeekendSchedule: weekend || holiday,
      shifts: shiftsForDate(date, set, role),
    };
  });
}

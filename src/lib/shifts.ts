import { isWeekend, type DateStr } from "./dates";

// A shift template. `key` is stable and stored in the DB.
export interface ShiftDef {
  key: string;
  label: string;
  time: string;
  start: number; // start hour, used for ordering
}

// Weekday: three 8-hour shifts.
export const WEEKDAY_SHIFTS: ShiftDef[] = [
  { key: "wd_night", label: "Overnight", time: "12 AM – 8 AM", start: 0 },
  { key: "wd_day", label: "Day", time: "8 AM – 4 PM", start: 8 },
  { key: "wd_eve", label: "Evening", time: "4 PM – 12 AM", start: 16 },
];

// Weekend & holidays: two 12-hour shifts.
export const WEEKEND_SHIFTS: ShiftDef[] = [
  { key: "we_day", label: "Day (12h)", time: "8 AM – 8 PM", start: 8 },
  { key: "we_night", label: "Night (12h)", time: "8 PM – 8 AM", start: 20 },
];

export const ALL_SHIFTS: ShiftDef[] = [...WEEKDAY_SHIFTS, ...WEEKEND_SHIFTS];

const SHIFT_BY_KEY: Record<string, ShiftDef> = Object.fromEntries(
  ALL_SHIFTS.map((s) => [s.key, s]),
);

export function shiftByKey(key: string): ShiftDef | undefined {
  return SHIFT_BY_KEY[key];
}

/** True when a date uses the weekend/holiday 2-shift schedule. */
export function usesWeekendSchedule(date: DateStr, holidays: Set<string>): boolean {
  return isWeekend(date) || holidays.has(date);
}

/** The shifts applicable to a given date, honoring the holiday set. */
export function shiftsForDate(date: DateStr, holidays: Set<string>): ShiftDef[] {
  return usesWeekendSchedule(date, holidays) ? WEEKEND_SHIFTS : WEEKDAY_SHIFTS;
}

/** Maximum number of shift columns any day can have (for grid layout). */
export const MAX_SHIFT_COLS = 3;

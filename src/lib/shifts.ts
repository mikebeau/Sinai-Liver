import { isWeekend, previousDay, type DateStr } from "./dates";
import type { Role } from "./types";

// A shift template. `key` is stable and stored in the DB.
export interface ShiftDef {
  key: string;
  label: string;
  /**
   * Compact form for calendar chips, where a day cell is barely 100px wide.
   * Falls back to `label` when the full name already fits.
   */
  short?: string;
  time: string;
  start: number; // start hour, used for ordering
  role: Role;
}

/** The label to show inside a calendar chip. */
export function chipLabel(shift: Pick<ShiftDef, "label" | "short"> | undefined): string {
  return shift?.short ?? shift?.label ?? "";
}

// The 8-hour overnight slot. It belongs to whichever day it starts on, and only
// exists when the previous day didn't run a 12-hour night shift.
export const OVERNIGHT_SHIFT: ShiftDef = {
  key: "wd_night",
  label: "Overnight",
  time: "12 AM – 8 AM",
  start: 0,
  role: "monitor",
};

// Monitors, weekday: three 8-hour shifts.
export const WEEKDAY_SHIFTS: ShiftDef[] = [
  OVERNIGHT_SHIFT,
  { key: "wd_day", label: "Day", time: "8 AM – 4 PM", start: 8, role: "monitor" },
  { key: "wd_eve", label: "Evening", time: "4 PM – 12 AM", start: 16, role: "monitor" },
];

// Monitors, weekend & holidays: two 12-hour shifts.
export const WEEKEND_SHIFTS: ShiftDef[] = [
  { key: "we_day", label: "Day (12h)", time: "8 AM – 8 PM", start: 8, role: "monitor" },
  { key: "we_night", label: "Night (12h)", time: "8 PM – 8 AM", start: 20, role: "monitor" },
];

// Perfusionists run the same two 12-hour shifts every day of the week —
// weekends and holidays included — so their coverage never changes shape.
export const PERFUSIONIST_SHIFTS: ShiftDef[] = [
  {
    key: "pf_day",
    label: "Perfusion Day",
    short: "Perf Day",
    time: "8 AM – 8 PM",
    start: 8,
    role: "perfusionist",
  },
  {
    key: "pf_night",
    label: "Perfusion Night",
    short: "Perf Night",
    time: "8 PM – 8 AM",
    start: 20,
    role: "perfusionist",
  },
];

export const ALL_SHIFTS: ShiftDef[] = [
  ...WEEKDAY_SHIFTS,
  ...WEEKEND_SHIFTS,
  ...PERFUSIONIST_SHIFTS,
];

const SHIFT_BY_KEY: Record<string, ShiftDef> = Object.fromEntries(
  ALL_SHIFTS.map((s) => [s.key, s]),
);

export function shiftByKey(key: string): ShiftDef | undefined {
  return SHIFT_BY_KEY[key];
}

/** Which role a stored shift key belongs to. Unknown keys read as monitor. */
export function roleOfShift(key: string): Role {
  return SHIFT_BY_KEY[key]?.role ?? "monitor";
}

/** True when a date uses the weekend/holiday 2-shift monitor schedule. */
export function usesWeekendSchedule(date: DateStr, holidays: Set<string>): boolean {
  return isWeekend(date) || holidays.has(date);
}

/**
 * The shifts applicable to a given date for one role, honoring the holiday set.
 *
 * Perfusionists always run the same two 12-hour shifts. For monitors, the
 * overnight 12 AM – 8 AM slot only exists when the *previous* day ran the
 * weekday schedule, because a 12-hour night shift (8 PM – 8 AM) already covers
 * the following morning. So Saturday has three slots (Friday evening ends at
 * midnight) while Sunday and the day after a holiday have two.
 */
export function shiftsForDate(
  date: DateStr,
  holidays: Set<string>,
  role: Role = "monitor",
): ShiftDef[] {
  if (role === "perfusionist") return PERFUSIONIST_SHIFTS;
  const twelveHour = usesWeekendSchedule(date, holidays);
  const coveredByPreviousNight = usesWeekendSchedule(previousDay(date), holidays);
  const rest = twelveHour ? WEEKEND_SHIFTS : WEEKDAY_SHIFTS.filter((s) => s.start !== 0);
  return coveredByPreviousNight ? rest : [OVERNIGHT_SHIFT, ...rest];
}

/** Every slot on a date, across both roles — monitors first, then perfusion. */
export function allShiftsForDate(date: DateStr, holidays: Set<string>): ShiftDef[] {
  return [...shiftsForDate(date, holidays, "monitor"), ...PERFUSIONIST_SHIFTS];
}

/**
 * Resolves the "Monitor 1st/2nd/3rd" rows of the team's spreadsheets to a shift
 * on a given date. The sheets number the rows by position in the day, so which
 * shift a row means depends on that day's shape — and the 1st row is simply not
 * a slot on days whose overnight is covered by the previous night shift.
 */
export function shiftForOrdinal(
  date: DateStr,
  ordinal: 1 | 2 | 3,
  holidays: Set<string>,
): ShiftDef | null {
  const shifts = shiftsForDate(date, holidays, "monitor");
  if (ordinal === 1) return shifts.find((s) => s.start === 0) ?? null;
  if (ordinal === 2) return shifts.find((s) => s.start === 8) ?? null;
  return shifts.find((s) => s.start >= 16) ?? null;
}

/** Maximum number of shift columns any day can have (for grid layout). */
export const MAX_SHIFT_COLS = 3;

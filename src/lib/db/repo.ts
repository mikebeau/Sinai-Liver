import type { DateStr, MonthStr } from "../dates";
import type {
  Assignment,
  AvailabilityEntry,
  Monitor,
  MonitorMonth,
  Preference,
  ScheduleMeta,
  SwapRequest,
  SwapRole,
} from "../types";

// The full data-access surface. Implemented twice: an in-memory store for local
// development (no accounts needed) and a Supabase/Postgres store for hosting.
export interface Repo {
  // Monitors
  listMonitors(): Promise<Monitor[]>;
  getOrCreateMonitor(name: string): Promise<Monitor>;
  getMonitor(id: string): Promise<Monitor | null>;
  // Ensures a monitor row exists for an id already held in a session cookie.
  ensureMonitor(id: string, name: string): Promise<void>;

  // Holidays (global, keyed by date string)
  listHolidays(): Promise<DateStr[]>;
  setHoliday(date: DateStr, on: boolean): Promise<void>;

  // Availability
  getAvailability(month: MonthStr): Promise<AvailabilityEntry[]>;
  getMonitorAvailability(month: MonthStr, monitorId: string): Promise<AvailabilityEntry[]>;
  // Replaces the monitor's entire set of entries for the month.
  saveMonitorAvailability(
    month: MonthStr,
    monitorId: string,
    entries: { date: DateStr; shiftKey: string; preference: Preference }[],
  ): Promise<void>;

  // Max shifts per monitor per month
  getMonitorMonth(month: MonthStr, monitorId: string): Promise<MonitorMonth | null>;
  listMonitorMonths(month: MonthStr): Promise<MonitorMonth[]>;
  setMaxShifts(month: MonthStr, monitorId: string, maxShifts: number): Promise<void>;

  // Schedule
  getAssignments(month: MonthStr): Promise<Assignment[]>;
  replaceAssignments(month: MonthStr, assignments: Omit<Assignment, "id">[]): Promise<void>;
  updateAssignment(
    id: string,
    patch: { primaryId?: string | null; backupId?: string | null },
  ): Promise<void>;
  getScheduleMeta(month: MonthStr): Promise<ScheduleMeta>;
  setScheduleStatus(month: MonthStr, status: ScheduleMeta["status"]): Promise<void>;

  // Swaps
  listSwaps(month: MonthStr): Promise<SwapRequest[]>;
  createSwap(input: {
    month: MonthStr;
    assignmentId: string;
    role: SwapRole;
    fromId: string;
    toId: string | null;
    note: string;
  }): Promise<SwapRequest>;
  acceptSwap(id: string, acceptorId: string): Promise<void>;
  cancelSwap(id: string): Promise<void>;
}

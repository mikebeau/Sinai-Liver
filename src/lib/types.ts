import type { DateStr, MonthStr } from "./dates";

export type Preference = "want" | "flexible";

export interface Monitor {
  id: string;
  name: string;
}

// One monitor's stated availability for one shift slot. Absence of a row means
// "unavailable" — we only store the cells a monitor actively marked.
export interface AvailabilityEntry {
  monitorId: string;
  month: MonthStr;
  date: DateStr;
  shiftKey: string;
  preference: Preference;
}

// Per-monitor, per-month cap on how many shifts they want to work.
export interface MonitorMonth {
  monitorId: string;
  month: MonthStr;
  maxShifts: number;
}

export type ScheduleStatus = "draft" | "published";

// One filled (or partially filled) shift slot in the master schedule.
export interface Assignment {
  id: string;
  month: MonthStr;
  date: DateStr;
  shiftKey: string;
  primaryId: string | null;
  backupId: string | null;
}

export interface ScheduleMeta {
  month: MonthStr;
  status: ScheduleStatus;
  updatedAt: string;
}

export type SwapRole = "primary" | "backup";
export type SwapStatus = "open" | "accepted" | "cancelled";

// A monitor offering to give up / trade one of their assigned shifts.
export interface SwapRequest {
  id: string;
  month: MonthStr;
  assignmentId: string;
  role: SwapRole;
  fromId: string;
  toId: string | null; // null = open to anyone
  status: SwapStatus;
  note: string;
  createdAt: string;
}

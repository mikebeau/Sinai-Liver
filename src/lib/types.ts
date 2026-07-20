import type { DateStr, MonthStr } from "./dates";

export type Preference = "want" | "flexible";

// The two jobs on the roster. A person can hold both — several people cover
// monitor shifts some months and perfusionist shifts others.
export type Role = "monitor" | "perfusionist";

export const ROLES: Role[] = ["monitor", "perfusionist"];

export const ROLE_LABELS: Record<Role, string> = {
  monitor: "Monitor",
  perfusionist: "Perfusionist",
};

export function isRole(value: string): value is Role {
  return value === "monitor" || value === "perfusionist";
}

export interface Person {
  id: string;
  name: string;
  /** Which shifts they can be scheduled for. Never empty. */
  roles: Role[];
  /**
   * Inactive people keep their history but drop out of scheduling, the
   * availability chase-up list, and the assignment pickers. It's a standing
   * switch the coordinator flips when someone joins or leaves the rota.
   */
  active: boolean;
}

// One person's stated availability for one shift slot. Absence of a row means
// "unavailable" — we only store the cells someone actively marked.
export interface AvailabilityEntry {
  personId: string;
  month: MonthStr;
  date: DateStr;
  shiftKey: string;
  preference: Preference;
}

// Per-person, per-month cap on how many shifts they want to work.
export interface PersonMonth {
  personId: string;
  month: MonthStr;
  maxShifts: number;
}

export type ScheduleStatus = "draft" | "published";

// One filled (or partially filled) shift slot in the master schedule. Which
// role the slot belongs to is implied by `shiftKey` — see `roleOfShift`.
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

// Someone offering to give up / trade one of their assigned shifts.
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

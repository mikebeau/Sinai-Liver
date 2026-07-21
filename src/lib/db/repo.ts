import type { DateStr, MonthStr } from "../dates";
import type {
  Assignment,
  AvailabilityEntry,
  Person,
  PersonMonth,
  Preference,
  Role,
  ScheduleMeta,
  SwapRequest,
  SwapRole,
} from "../types";

// The full data-access surface. Implemented twice: an in-memory store for local
// development (no accounts needed) and a Supabase/Postgres store for hosting.
export interface Repo {
  // People (monitors and perfusionists — role is a property, not a table)
  listPeople(): Promise<Person[]>;
  /**
   * Finds a person by name (case-insensitive) or creates them. Any roles given
   * are added to an existing person rather than replacing theirs, so importing
   * a perfusionist sheet can grant a second role without losing the first.
   */
  getOrCreatePerson(name: string, roles?: Role[]): Promise<Person>;
  getPerson(id: string): Promise<Person | null>;
  // Ensures a person row exists for an id already held in a session cookie.
  ensurePerson(id: string, name: string, roles?: Role[]): Promise<void>;
  updatePerson(
    id: string,
    patch: { name?: string; roles?: Role[]; active?: boolean },
  ): Promise<void>;

  // Holidays (global, keyed by date string)
  listHolidays(): Promise<DateStr[]>;
  setHoliday(date: DateStr, on: boolean): Promise<void>;

  // Availability
  getAvailability(month: MonthStr): Promise<AvailabilityEntry[]>;
  getPersonAvailability(month: MonthStr, personId: string): Promise<AvailabilityEntry[]>;
  /**
   * Replaces the person's entries for the month. When `shiftKeys` is given only
   * those slots are replaced, which lets someone save one role's grid without
   * wiping the other role's answers.
   */
  savePersonAvailability(
    month: MonthStr,
    personId: string,
    entries: { date: DateStr; shiftKey: string; preference: Preference }[],
    shiftKeys?: string[],
  ): Promise<void>;

  // Max shifts per person per month
  getPersonMonth(month: MonthStr, personId: string): Promise<PersonMonth | null>;
  listPersonMonths(month: MonthStr): Promise<PersonMonth[]>;
  setMaxShifts(month: MonthStr, personId: string, maxShifts: number): Promise<void>;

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
  getSwap(id: string): Promise<SwapRequest | null>;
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

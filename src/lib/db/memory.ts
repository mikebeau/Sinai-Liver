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
import type { Repo } from "./repo";

// In-memory store used when Supabase env vars are not set. Great for local dev
// and demos: the Next dev server is a single long-running process, so data
// persists for the session. We stash it on globalThis so hot-reloads of route
// modules don't wipe it. Not for production (serverless has many instances) —
// production uses the Supabase implementation.

interface Store {
  people: Map<string, Person>;
  holidays: Set<DateStr>;
  availability: AvailabilityEntry[];
  personMonths: PersonMonth[];
  assignments: Map<string, Assignment>;
  scheduleMeta: Map<MonthStr, ScheduleMeta>;
  swaps: Map<string, SwapRequest>;
  seq: number;
}

const g = globalThis as unknown as { __liverStore?: Store };

function store(): Store {
  if (!g.__liverStore) {
    g.__liverStore = {
      people: new Map(),
      holidays: new Set(),
      availability: [],
      personMonths: [],
      assignments: new Map(),
      scheduleMeta: new Map(),
      swaps: new Map(),
      seq: 1,
    };
  }
  return g.__liverStore;
}

function id(prefix: string): string {
  const s = store();
  return `${prefix}_${s.seq++}`;
}

function nowIso(): string {
  // Date is fine at runtime here (not a workflow script).
  return new Date().toISOString();
}

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

function mergeRoles(existing: Role[], added: Role[] | undefined): Role[] {
  if (!added || added.length === 0) return existing;
  const set = new Set<Role>([...existing, ...added]);
  return [...set];
}

export const memoryRepo: Repo = {
  async listPeople() {
    return [...store().people.values()].sort((a, b) => a.name.localeCompare(b.name));
  },

  async getOrCreatePerson(rawName: string, roles?: Role[]) {
    const name = normalizeName(rawName);
    const existing = [...store().people.values()].find(
      (p) => p.name.toLowerCase() === name.toLowerCase(),
    );
    if (existing) {
      existing.roles = mergeRoles(existing.roles, roles);
      return existing;
    }
    const p: Person = {
      id: id("person"),
      name,
      roles: roles?.length ? [...new Set(roles)] : ["monitor"],
      active: true,
    };
    store().people.set(p.id, p);
    return p;
  },

  async getPerson(pid: string) {
    return store().people.get(pid) ?? null;
  },

  async ensurePerson(pid: string, name: string, roles?: Role[]) {
    const s = store();
    const existing = s.people.get(pid);
    if (existing) {
      existing.roles = mergeRoles(existing.roles, roles);
      return;
    }
    s.people.set(pid, {
      id: pid,
      name,
      roles: roles?.length ? [...new Set(roles)] : ["monitor"],
      active: true,
    });
  },

  async updatePerson(pid, patch) {
    const p = store().people.get(pid);
    if (!p) return;
    if (patch.name !== undefined) p.name = normalizeName(patch.name);
    if (patch.roles !== undefined && patch.roles.length > 0) p.roles = [...new Set(patch.roles)];
    if (patch.active !== undefined) p.active = patch.active;
  },

  async listHolidays() {
    return [...store().holidays].sort();
  },

  async setHoliday(date: DateStr, on: boolean) {
    if (on) store().holidays.add(date);
    else store().holidays.delete(date);
  },

  async getAvailability(month: MonthStr) {
    return store().availability.filter((a) => a.month === month);
  },

  async getPersonAvailability(month: MonthStr, personId: string) {
    return store().availability.filter((a) => a.month === month && a.personId === personId);
  },

  async savePersonAvailability(
    month: MonthStr,
    personId: string,
    entries: { date: DateStr; shiftKey: string; preference: Preference }[],
    shiftKeys?: string[],
  ) {
    const s = store();
    const scope = shiftKeys ? new Set(shiftKeys) : null;
    s.availability = s.availability.filter(
      (a) =>
        !(
          a.month === month &&
          a.personId === personId &&
          (scope === null || scope.has(a.shiftKey))
        ),
    );
    for (const e of entries) {
      s.availability.push({
        personId,
        month,
        date: e.date,
        shiftKey: e.shiftKey,
        preference: e.preference,
      });
    }
  },

  async getPersonMonth(month: MonthStr, personId: string) {
    return (
      store().personMonths.find((m) => m.month === month && m.personId === personId) ?? null
    );
  },

  async listPersonMonths(month: MonthStr) {
    return store().personMonths.filter((m) => m.month === month);
  },

  async setMaxShifts(month: MonthStr, personId: string, maxShifts: number) {
    const s = store();
    const existing = s.personMonths.find((m) => m.month === month && m.personId === personId);
    if (existing) existing.maxShifts = maxShifts;
    else s.personMonths.push({ month, personId, maxShifts });
  },

  async getAssignments(month: MonthStr) {
    return [...store().assignments.values()].filter((a) => a.month === month);
  },

  async replaceAssignments(month: MonthStr, assignments: Omit<Assignment, "id">[]) {
    const s = store();
    for (const [key, a] of s.assignments) {
      if (a.month === month) s.assignments.delete(key);
    }
    for (const a of assignments) {
      const full: Assignment = { ...a, id: id("asg") };
      s.assignments.set(full.id, full);
    }
  },

  async updateAssignment(aid: string, patch) {
    const a = store().assignments.get(aid);
    if (!a) return;
    if (patch.primaryId !== undefined) a.primaryId = patch.primaryId;
    if (patch.backupId !== undefined) a.backupId = patch.backupId;
  },

  async getScheduleMeta(month: MonthStr) {
    return (
      store().scheduleMeta.get(month) ?? { month, status: "draft", updatedAt: nowIso() }
    );
  },

  async setScheduleStatus(month: MonthStr, status: ScheduleMeta["status"]) {
    store().scheduleMeta.set(month, { month, status, updatedAt: nowIso() });
  },

  async getSwap(id: string) {
    return store().swaps.get(id) ?? null;
  },

  async listSwaps(month: MonthStr) {
    return [...store().swaps.values()]
      .filter((s) => s.month === month)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async createSwap(input: {
    month: MonthStr;
    assignmentId: string;
    role: SwapRole;
    fromId: string;
    toId: string | null;
    note: string;
  }) {
    const swap: SwapRequest = {
      id: id("swap"),
      month: input.month,
      assignmentId: input.assignmentId,
      role: input.role,
      fromId: input.fromId,
      toId: input.toId,
      status: "open",
      note: input.note,
      createdAt: nowIso(),
    };
    store().swaps.set(swap.id, swap);
    return swap;
  },

  async acceptSwap(sid: string, acceptorId: string) {
    const s = store();
    const swap = s.swaps.get(sid);
    if (!swap || swap.status !== "open") return;
    const assignment = s.assignments.get(swap.assignmentId);
    if (assignment) {
      if (swap.role === "primary") assignment.primaryId = acceptorId;
      else assignment.backupId = acceptorId;
    }
    swap.status = "accepted";
    swap.toId = acceptorId;
  },

  async cancelSwap(sid: string) {
    const swap = store().swaps.get(sid);
    if (swap && swap.status === "open") swap.status = "cancelled";
  },
};

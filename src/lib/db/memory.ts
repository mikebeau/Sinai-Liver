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
import type { Repo } from "./repo";

// In-memory store used when Supabase env vars are not set. Great for local dev
// and demos: the Next dev server is a single long-running process, so data
// persists for the session. We stash it on globalThis so hot-reloads of route
// modules don't wipe it. Not for production (serverless has many instances) —
// production uses the Supabase implementation.

interface Store {
  monitors: Map<string, Monitor>;
  holidays: Set<DateStr>;
  availability: AvailabilityEntry[];
  monitorMonths: MonitorMonth[];
  assignments: Map<string, Assignment>;
  scheduleMeta: Map<MonthStr, ScheduleMeta>;
  swaps: Map<string, SwapRequest>;
  seq: number;
}

const g = globalThis as unknown as { __liverStore?: Store };

function store(): Store {
  if (!g.__liverStore) {
    g.__liverStore = {
      monitors: new Map(),
      holidays: new Set(),
      availability: [],
      monitorMonths: [],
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

export const memoryRepo: Repo = {
  async listMonitors() {
    return [...store().monitors.values()].sort((a, b) => a.name.localeCompare(b.name));
  },

  async getOrCreateMonitor(rawName: string) {
    const name = normalizeName(rawName);
    const existing = [...store().monitors.values()].find(
      (m) => m.name.toLowerCase() === name.toLowerCase(),
    );
    if (existing) return existing;
    const m: Monitor = { id: id("mon"), name };
    store().monitors.set(m.id, m);
    return m;
  },

  async getMonitor(mid: string) {
    return store().monitors.get(mid) ?? null;
  },

  async ensureMonitor(mid: string, name: string) {
    const s = store();
    if (!s.monitors.has(mid)) s.monitors.set(mid, { id: mid, name });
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

  async getMonitorAvailability(month: MonthStr, monitorId: string) {
    return store().availability.filter((a) => a.month === month && a.monitorId === monitorId);
  },

  async saveMonitorAvailability(
    month: MonthStr,
    monitorId: string,
    entries: { date: DateStr; shiftKey: string; preference: Preference }[],
  ) {
    const s = store();
    s.availability = s.availability.filter(
      (a) => !(a.month === month && a.monitorId === monitorId),
    );
    for (const e of entries) {
      s.availability.push({ monitorId, month, date: e.date, shiftKey: e.shiftKey, preference: e.preference });
    }
  },

  async getMonitorMonth(month: MonthStr, monitorId: string) {
    return (
      store().monitorMonths.find((m) => m.month === month && m.monitorId === monitorId) ?? null
    );
  },

  async listMonitorMonths(month: MonthStr) {
    return store().monitorMonths.filter((m) => m.month === month);
  },

  async setMaxShifts(month: MonthStr, monitorId: string, maxShifts: number) {
    const s = store();
    const existing = s.monitorMonths.find((m) => m.month === month && m.monitorId === monitorId);
    if (existing) existing.maxShifts = maxShifts;
    else s.monitorMonths.push({ month, monitorId, maxShifts });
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

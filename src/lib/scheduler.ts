import { asDate, daysInMonth, toDateStr, type DateStr, type MonthStr } from "./dates";
import { shiftsForDate } from "./shifts";
import type { Assignment, AvailabilityEntry } from "./types";

/** The day before and the day after a date, as date strings. */
function neighborDates(date: DateStr): [DateStr, DateStr] {
  const base = asDate(date);
  const fmt = (offset: number) => {
    const d = new Date(base);
    d.setDate(d.getDate() + offset);
    return toDateStr(d.getFullYear(), d.getMonth() + 1, d.getDate());
  };
  return [fmt(-1), fmt(1)];
}

export interface GenerateInput {
  month: MonthStr;
  holidays: Set<DateStr>;
  availability: AvailabilityEntry[];
  // monitorId -> max shifts they want this month (absent = no explicit cap)
  maxByMonitor: Map<string, number>;
  // whether to also try to fill a backup monitor per slot
  assignBackups: boolean;
  // prefer non-consecutive days for each monitor (default true)
  spreadDays?: boolean;
}

export interface MonitorLoad {
  monitorId: string;
  primary: number;
  backup: number;
}

export interface GenerateResult {
  assignments: Omit<Assignment, "id">[];
  stats: {
    totalSlots: number;
    filledPrimary: number;
    filledBackup: number;
    unfilled: { date: DateStr; shiftKey: string }[];
    perMonitor: MonitorLoad[];
  };
}

interface Candidate {
  monitorId: string;
  want: boolean; // true = "want", false = "flexible"
}

interface Slot {
  date: DateStr;
  shiftKey: string;
  candidates: Candidate[];
}

/**
 * Greedy auto-scheduler.
 *
 * Rules honored:
 *  - Only assigns a monitor who marked the slot (want or flexible).
 *  - Prefers "want" over "flexible".
 *  - Respects each monitor's monthly max (primary assignments only).
 *  - At most one assignment per monitor per day (either role) — the "one shift
 *    a day" preference. If that leaves a slot unfillable, it's left open rather
 *    than double-booking someone.
 *  - Spreads each person's shifts out: when several candidates are otherwise
 *    equal, it prefers someone who did NOT work the adjacent day (before/after),
 *    so people aren't scheduled on back-to-back days when it can be avoided.
 *  - Balances load fairly (by fill ratio against each monitor's max).
 *
 * Slots are filled scarcest-first so hard-to-cover shifts get first pick.
 *
 * This is a fast greedy heuristic, not a global optimum — good enough for a
 * monthly monitor roster, and each rule above is a soft preference layered into
 * the candidate ranking rather than a hard constraint that could leave gaps.
 */
export function generateSchedule(input: GenerateInput): GenerateResult {
  const { month, holidays, availability, maxByMonitor, assignBackups } = input;
  const spreadDays = input.spreadDays !== false;

  // Index availability: `${date}|${shiftKey}` -> candidates
  const bySlot = new Map<string, Candidate[]>();
  for (const a of availability) {
    const key = `${a.date}|${a.shiftKey}`;
    const list = bySlot.get(key) ?? [];
    list.push({ monitorId: a.monitorId, want: a.preference === "want" });
    bySlot.set(key, list);
  }

  // Build the full slot list for the month.
  const slots: Slot[] = [];
  for (const date of daysInMonth(month)) {
    for (const shift of shiftsForDate(date, holidays)) {
      const key = `${date}|${shift.key}`;
      slots.push({ date, shiftKey: shift.key, candidates: bySlot.get(key) ?? [] });
    }
  }

  const primaryLoad = new Map<string, number>();
  const backupLoad = new Map<string, number>();
  const usedOnDay = new Map<DateStr, Set<string>>(); // date -> monitorIds working (any role)
  const primaryOnDay = new Map<DateStr, Set<string>>(); // date -> monitorIds working a primary

  const maxOf = (id: string) => maxByMonitor.get(id) ?? Number.POSITIVE_INFINITY;
  const loadOf = (id: string) => primaryLoad.get(id) ?? 0;
  const ratioOf = (id: string) => {
    const max = maxOf(id);
    return max === Number.POSITIVE_INFINITY ? loadOf(id) / 1000 : loadOf(id) / max;
  };
  const dayUsers = (d: DateStr) => {
    let s = usedOnDay.get(d);
    if (!s) {
      s = new Set();
      usedOnDay.set(d, s);
    }
    return s;
  };
  const dayUsersPrimary = (d: DateStr) => {
    let s = primaryOnDay.get(d);
    if (!s) {
      s = new Set();
      primaryOnDay.set(d, s);
    }
    return s;
  };
  // How many adjacent days (yesterday/tomorrow) this monitor already works a
  // primary shift on — 0, 1, or 2. Lower is better (more spread out).
  const adjacencyOf = (id: string, date: DateStr) => {
    const [prev, next] = neighborDates(date);
    return (
      (primaryOnDay.get(prev)?.has(id) ? 1 : 0) + (primaryOnDay.get(next)?.has(id) ? 1 : 0)
    );
  };

  // Order candidates for a slot: want first, then fewest adjacent-day conflicts
  // (spread out), then lowest fill ratio (fairness), then lowest absolute load,
  // then stable by id.
  function ranked(cands: Candidate[], date: DateStr): Candidate[] {
    return [...cands].sort((a, b) => {
      if (a.want !== b.want) return a.want ? -1 : 1;
      if (spreadDays) {
        const aa = adjacencyOf(a.monitorId, date);
        const ab = adjacencyOf(b.monitorId, date);
        if (aa !== ab) return aa - ab;
      }
      const ra = ratioOf(a.monitorId);
      const rb = ratioOf(b.monitorId);
      if (ra !== rb) return ra - rb;
      const la = loadOf(a.monitorId);
      const lb = loadOf(b.monitorId);
      if (la !== lb) return la - lb;
      return a.monitorId.localeCompare(b.monitorId);
    });
  }

  // Fill scarcest slots first (fewest candidates). Ties keep chronological order.
  const order = slots
    .map((s, i) => ({ s, i }))
    .sort((x, y) => {
      if (x.s.candidates.length !== y.s.candidates.length)
        return x.s.candidates.length - y.s.candidates.length;
      return x.i - y.i;
    });

  const result = new Map<string, Omit<Assignment, "id">>();
  for (const slot of slots) {
    result.set(`${slot.date}|${slot.shiftKey}`, {
      month,
      date: slot.date,
      shiftKey: slot.shiftKey,
      primaryId: null,
      backupId: null,
    });
  }

  for (const { s: slot } of order) {
    const rec = result.get(`${slot.date}|${slot.shiftKey}`)!;
    const used = dayUsers(slot.date);

    // Primary: not already working that day, under their max.
    const primaryPick = ranked(slot.candidates, slot.date).find(
      (c) => !used.has(c.monitorId) && loadOf(c.monitorId) < maxOf(c.monitorId),
    );
    if (primaryPick) {
      rec.primaryId = primaryPick.monitorId;
      primaryLoad.set(primaryPick.monitorId, loadOf(primaryPick.monitorId) + 1);
      used.add(primaryPick.monitorId);
      dayUsersPrimary(slot.date).add(primaryPick.monitorId);
    }

    if (assignBackups) {
      // Backup: a different monitor, also free that day. We don't strictly cap
      // backups by max (a backup may never actually work) but still prefer
      // people with spare primary capacity via the ranking.
      const backupPick = ranked(slot.candidates, slot.date).find((c) => !used.has(c.monitorId));
      if (backupPick) {
        rec.backupId = backupPick.monitorId;
        backupLoad.set(backupPick.monitorId, (backupLoad.get(backupPick.monitorId) ?? 0) + 1);
        used.add(backupPick.monitorId);
      }
    }
  }

  const assignments = [...result.values()];
  const unfilled = assignments
    .filter((a) => !a.primaryId)
    .map((a) => ({ date: a.date, shiftKey: a.shiftKey }));

  const monitorIds = new Set<string>();
  for (const id of primaryLoad.keys()) monitorIds.add(id);
  for (const id of backupLoad.keys()) monitorIds.add(id);
  const perMonitor: MonitorLoad[] = [...monitorIds].map((monitorId) => ({
    monitorId,
    primary: primaryLoad.get(monitorId) ?? 0,
    backup: backupLoad.get(monitorId) ?? 0,
  }));

  return {
    assignments,
    stats: {
      totalSlots: assignments.length,
      filledPrimary: assignments.filter((a) => a.primaryId).length,
      filledBackup: assignments.filter((a) => a.backupId).length,
      unfilled,
      perMonitor,
    },
  };
}

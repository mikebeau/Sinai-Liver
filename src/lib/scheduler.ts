import { asDate, daysInMonth, toDateStr, type DateStr, type MonthStr } from "./dates";
import { allShiftsForDate } from "./shifts";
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
  // personId -> max shifts they want this month (absent = no explicit cap)
  maxByPerson: Map<string, number>;
  // whether to also try to fill a backup per slot
  assignBackups: boolean;
  // prefer non-consecutive days for each person (default true)
  spreadDays?: boolean;
  /**
   * Ids allowed to be scheduled. Availability already implies eligibility (you
   * can only mark shifts your role has), but passing the active people keeps
   * someone who has since been switched off out of a fresh draft.
   */
  eligible?: Set<string>;
}

export interface PersonLoad {
  personId: string;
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
    perPerson: PersonLoad[];
  };
}

interface Candidate {
  personId: string;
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
 * Covers both roles in one pass: monitor slots and perfusionist slots are built
 * for every day, and the shift key a person marked decides which they compete
 * for. Someone who holds both roles is therefore ranked for both, but the
 * one-shift-a-day rule still stops them working a monitor and a perfusionist
 * shift on the same date.
 *
 * Rules honored:
 *  - Only assigns someone who marked the slot (want or flexible).
 *  - Prefers "want" over "flexible".
 *  - Respects each person's monthly max (primary assignments only).
 *  - At most one assignment per person per day (either primary or backup) — the
 *    "one shift a day" preference. If that leaves a slot unfillable, it's left
 *    open rather than double-booking someone.
 *  - Spreads each person's shifts out: when several candidates are otherwise
 *    equal, it prefers someone who did NOT work the adjacent day (before/after),
 *    so people aren't scheduled on back-to-back days when it can be avoided.
 *  - Balances load fairly (by fill ratio against each person's max).
 *
 * Slots are filled scarcest-first so hard-to-cover shifts get first pick.
 *
 * This is a fast greedy heuristic, not a global optimum — good enough for a
 * monthly monitor roster, and each rule above is a soft preference layered into
 * the candidate ranking rather than a hard constraint that could leave gaps.
 */
export function generateSchedule(input: GenerateInput): GenerateResult {
  const { month, holidays, availability, maxByPerson, assignBackups, eligible } = input;
  const spreadDays = input.spreadDays !== false;

  // Index availability: `${date}|${shiftKey}` -> candidates
  const bySlot = new Map<string, Candidate[]>();
  for (const a of availability) {
    if (eligible && !eligible.has(a.personId)) continue;
    const key = `${a.date}|${a.shiftKey}`;
    const list = bySlot.get(key) ?? [];
    list.push({ personId: a.personId, want: a.preference === "want" });
    bySlot.set(key, list);
  }

  // Build the full slot list for the month, both roles.
  const slots: Slot[] = [];
  for (const date of daysInMonth(month)) {
    for (const shift of allShiftsForDate(date, holidays)) {
      const key = `${date}|${shift.key}`;
      slots.push({ date, shiftKey: shift.key, candidates: bySlot.get(key) ?? [] });
    }
  }

  const primaryLoad = new Map<string, number>();
  const backupLoad = new Map<string, number>();
  const usedOnDay = new Map<DateStr, Set<string>>(); // date -> ids working that day
  const primaryOnDay = new Map<DateStr, Set<string>>(); // date -> ids working a primary

  const maxOf = (id: string) => maxByPerson.get(id) ?? Number.POSITIVE_INFINITY;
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
  // How many adjacent days (yesterday/tomorrow) this person already works a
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
        const aa = adjacencyOf(a.personId, date);
        const ab = adjacencyOf(b.personId, date);
        if (aa !== ab) return aa - ab;
      }
      const ra = ratioOf(a.personId);
      const rb = ratioOf(b.personId);
      if (ra !== rb) return ra - rb;
      const la = loadOf(a.personId);
      const lb = loadOf(b.personId);
      if (la !== lb) return la - lb;
      return a.personId.localeCompare(b.personId);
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
      (c) => !used.has(c.personId) && loadOf(c.personId) < maxOf(c.personId),
    );
    if (primaryPick) {
      rec.primaryId = primaryPick.personId;
      primaryLoad.set(primaryPick.personId, loadOf(primaryPick.personId) + 1);
      used.add(primaryPick.personId);
      dayUsersPrimary(slot.date).add(primaryPick.personId);
    }

    if (assignBackups) {
      // Backup: a different person, also free that day. We don't strictly cap
      // backups by max (a backup may never actually work) but still prefer
      // people with spare primary capacity via the ranking.
      const backupPick = ranked(slot.candidates, slot.date).find((c) => !used.has(c.personId));
      if (backupPick) {
        rec.backupId = backupPick.personId;
        backupLoad.set(backupPick.personId, (backupLoad.get(backupPick.personId) ?? 0) + 1);
        used.add(backupPick.personId);
      }
    }
  }

  const assignments = [...result.values()];
  const unfilled = assignments
    .filter((a) => !a.primaryId)
    .map((a) => ({ date: a.date, shiftKey: a.shiftKey }));

  const personIds = new Set<string>();
  for (const id of primaryLoad.keys()) personIds.add(id);
  for (const id of backupLoad.keys()) personIds.add(id);
  const perPerson: PersonLoad[] = [...personIds].map((personId) => ({
    personId,
    primary: primaryLoad.get(personId) ?? 0,
    backup: backupLoad.get(personId) ?? 0,
  }));

  return {
    assignments,
    stats: {
      totalSlots: assignments.length,
      filledPrimary: assignments.filter((a) => a.primaryId).length,
      filledBackup: assignments.filter((a) => a.backupId).length,
      unfilled,
      perPerson,
    },
  };
}

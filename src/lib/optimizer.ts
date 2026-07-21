import { daysInMonth, isWeekend, type DateStr } from "./dates";
import { allShiftsForDate, shiftByKey } from "./shifts";
import { generateSchedule, type GenerateInput, type GenerateResult, type PersonLoad } from "./scheduler";
import type { Assignment } from "./types";

// A slower scheduler that keeps looking for a better answer.
//
// The greedy pass in scheduler.ts makes one decision per slot and never
// revisits it, so an early choice can strand a later slot. This starts from
// that answer and then trades assignments around, keeping whatever scores
// better, until it runs out of time.
//
// Coverage is never traded away: a schedule that fills more shifts always beats
// one that fills fewer, no matter how happy it makes people. Only among
// equally-covered schedules do preference and fairness decide.

export interface OptimizeInput extends GenerateInput {
  /** How long to keep searching. Longer finds a little more, with diminishing returns. */
  timeBudgetMs?: number;
  /**
   * Share of the score given to people getting shifts they asked for; the rest
   * goes to spreading the unpopular shifts evenly. 0.7 by default.
   */
  preferenceWeight?: number;
  /** Fixed seed so the same input yields the same schedule. */
  seed?: number;
}

export interface OptimizeResult extends GenerateResult {
  quality: {
    /** Fraction of filled slots where the person had marked "want", not just "flexible". */
    preferenceScore: number;
    /** 1.0 = the unpopular shifts are spread perfectly evenly. */
    fairnessScore: number;
    /** Nights, weekends and holidays per person — what fairness is measured over. */
    hardShiftsByPerson: { personId: string; count: number }[];
    /** How the greedy pass scored, for comparison. */
    baseline: { filledPrimary: number; preferenceScore: number; fairnessScore: number };
    iterations: number;
  };
}

/** Nights, weekends and holidays — the shifts people don't volunteer for. */
function isHardShift(date: DateStr, shiftKey: string, holidays: Set<DateStr>): boolean {
  if (isWeekend(date) || holidays.has(date)) return true;
  const def = shiftByKey(shiftKey);
  if (!def) return false;
  // Anything starting at or after 4 PM, plus the midnight overnight.
  return def.start === 0 || def.start >= 16;
}

interface OptSlot {
  date: DateStr;
  shiftKey: string;
  hard: boolean;
  /** Candidate ids, parallel to `want`. */
  ids: string[];
  want: boolean[];
}

/** Deterministic RNG, so a given input always produces the same schedule. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

export function optimizeSchedule(input: OptimizeInput): OptimizeResult {
  const { month, holidays, availability, maxByPerson, assignBackups, eligible } = input;
  const prefW = input.preferenceWeight ?? 0.7;
  const fairW = 1 - prefW;
  const budget = input.timeBudgetMs ?? 5000;
  const random = rng(input.seed ?? 12345);

  // Candidates per slot, same eligibility rules the greedy pass uses.
  const bySlot = new Map<string, { ids: string[]; want: boolean[] }>();
  for (const a of availability) {
    if (eligible && !eligible.has(a.personId)) continue;
    const key = `${a.date}|${a.shiftKey}`;
    const e = bySlot.get(key) ?? { ids: [], want: [] };
    e.ids.push(a.personId);
    e.want.push(a.preference === "want");
    bySlot.set(key, e);
  }

  const slots: OptSlot[] = [];
  for (const date of daysInMonth(month)) {
    for (const shift of allShiftsForDate(date, holidays)) {
      const e = bySlot.get(`${date}|${shift.key}`) ?? { ids: [], want: [] };
      slots.push({
        date,
        shiftKey: shift.key,
        hard: isHardShift(date, shift.key, holidays),
        ids: e.ids,
        want: e.want,
      });
    }
  }
  const slotIndex = new Map(slots.map((s, i) => [`${s.date}|${s.shiftKey}`, i]));

  const everyone = new Set<string>();
  for (const s of slots) for (const id of s.ids) everyone.add(id);
  const maxOf = (id: string) => maxByPerson.get(id) ?? Number.POSITIVE_INFINITY;

  // ---- mutable state -------------------------------------------------
  const assign: (string | null)[] = new Array(slots.length).fill(null);
  const load = new Map<string, number>();
  const hardLoad = new Map<string, number>();
  const dayUse = new Map<DateStr, Map<string, number>>();

  const dayMap = (d: DateStr) => {
    let m = dayUse.get(d);
    if (!m) {
      m = new Map();
      dayUse.set(d, m);
    }
    return m;
  };

  function place(i: number, id: string) {
    assign[i] = id;
    load.set(id, (load.get(id) ?? 0) + 1);
    if (slots[i].hard) hardLoad.set(id, (hardLoad.get(id) ?? 0) + 1);
    const m = dayMap(slots[i].date);
    m.set(id, (m.get(id) ?? 0) + 1);
  }

  function clear(i: number) {
    const id = assign[i];
    if (!id) return;
    assign[i] = null;
    load.set(id, (load.get(id) ?? 1) - 1);
    if (slots[i].hard) hardLoad.set(id, (hardLoad.get(id) ?? 1) - 1);
    const m = dayMap(slots[i].date);
    m.set(id, (m.get(id) ?? 1) - 1);
  }

  /** One shift per person per day, and nobody past their monthly max. */
  function canPlace(i: number, id: string): boolean {
    if ((load.get(id) ?? 0) >= maxOf(id)) return false;
    return (dayMap(slots[i].date).get(id) ?? 0) === 0;
  }

  // ---- scoring -------------------------------------------------------
  function score(): number {
    let filled = 0;
    let wants = 0;
    for (let i = 0; i < slots.length; i++) {
      const id = assign[i];
      if (!id) continue;
      filled++;
      const at = slots[i].ids.indexOf(id);
      if (at >= 0 && slots[i].want[at]) wants++;
    }
    const pref = filled ? wants / filled : 0;

    // Fairness: mean absolute deviation of hard-shift counts, normalised. Only
    // people who could actually take a hard shift are counted, so someone with
    // no availability doesn't drag the average down.
    let sum = 0;
    let n = 0;
    for (const id of everyone) {
      sum += hardLoad.get(id) ?? 0;
      n++;
    }
    let fair = 1;
    if (n > 0 && sum > 0) {
      const mean = sum / n;
      let dev = 0;
      for (const id of everyone) dev += Math.abs((hardLoad.get(id) ?? 0) - mean);
      fair = Math.max(0, 1 - dev / n / mean);
    }

    // Coverage dominates: filling one more shift beats any preference gain.
    return filled * 1000 + (prefW * pref + fairW * fair);
  }

  // ---- start from the greedy answer ----------------------------------
  const greedy = generateSchedule({ ...input, assignBackups: false });
  for (const a of greedy.assignments) {
    if (!a.primaryId) continue;
    const i = slotIndex.get(`${a.date}|${a.shiftKey}`);
    if (i === undefined) continue;
    if (canPlace(i, a.primaryId)) place(i, a.primaryId);
  }
  const baselineScore = score();
  const baselineFilled = assign.filter(Boolean).length;
  const baselineParts = qualityParts();

  // ---- local search --------------------------------------------------
  let best = [...assign];
  let bestScore = baselineScore;
  let current = bestScore;
  let iterations = 0;
  const deadline = Date.now() + budget;

  while (Date.now() < deadline) {
    iterations++;
    const kind = random();
    const i = Math.floor(random() * slots.length);
    const slot = slots[i];
    if (slot.ids.length === 0) continue;

    if (kind < 0.6) {
      // Move: hand this slot to a different candidate (or empty it and see).
      const pick = slot.ids[Math.floor(random() * slot.ids.length)];
      const before = assign[i];
      if (pick === before) continue;
      clear(i);
      if (!canPlace(i, pick)) {
        if (before) place(i, before);
        continue;
      }
      place(i, pick);
      const s = score();
      if (s >= current) current = s;
      else {
        clear(i);
        if (before) place(i, before);
      }
    } else {
      // Swap: trade two slots' people, which can escape a dead end a single
      // move can't — each person alone may be blocked, but together they fit.
      const j = Math.floor(random() * slots.length);
      if (j === i) continue;
      const a = assign[i];
      const b = assign[j];
      if (!a || !b || a === b) continue;
      if (!slots[j].ids.includes(a) || !slots[i].ids.includes(b)) continue;
      clear(i);
      clear(j);
      if (canPlace(i, b) && canPlace(j, a)) {
        place(i, b);
        place(j, a);
        const s = score();
        if (s >= current) {
          current = s;
        } else {
          clear(i);
          clear(j);
          place(i, a);
          place(j, b);
        }
      } else {
        clear(i);
        clear(j);
        place(i, a);
        place(j, b);
      }
    }

    if (current > bestScore) {
      bestScore = current;
      best = [...assign];
    }
  }

  // Restore the best solution found.
  for (let i = 0; i < slots.length; i++) clear(i);
  for (let i = 0; i < slots.length; i++) {
    const id = best[i];
    if (id && canPlace(i, id)) place(i, id);
  }

  function qualityParts() {
    let filled = 0;
    let wants = 0;
    for (let i = 0; i < slots.length; i++) {
      const id = assign[i];
      if (!id) continue;
      filled++;
      const at = slots[i].ids.indexOf(id);
      if (at >= 0 && slots[i].want[at]) wants++;
    }
    let sum = 0;
    let n = 0;
    for (const id of everyone) {
      sum += hardLoad.get(id) ?? 0;
      n++;
    }
    let fair = 1;
    if (n > 0 && sum > 0) {
      const mean = sum / n;
      let dev = 0;
      for (const id of everyone) dev += Math.abs((hardLoad.get(id) ?? 0) - mean);
      fair = Math.max(0, 1 - dev / n / mean);
    }
    return { filled, preferenceScore: filled ? wants / filled : 0, fairnessScore: fair };
  }

  // ---- backups, filled greedily around the settled primaries ----------
  const assignments: Omit<Assignment, "id">[] = slots.map((s, i) => ({
    month,
    date: s.date,
    shiftKey: s.shiftKey,
    primaryId: assign[i],
    backupId: null,
  }));

  const backupLoad = new Map<string, number>();
  if (assignBackups) {
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const taken = dayMap(slot.date);
      const pick = [...slot.ids]
        .filter((id) => id !== assign[i] && (taken.get(id) ?? 0) === 0)
        .sort((x, y) => (backupLoad.get(x) ?? 0) - (backupLoad.get(y) ?? 0) || x.localeCompare(y))[0];
      if (pick) {
        assignments[i].backupId = pick;
        backupLoad.set(pick, (backupLoad.get(pick) ?? 0) + 1);
        taken.set(pick, (taken.get(pick) ?? 0) + 1);
      }
    }
  }

  const final = qualityParts();
  const personIds = new Set<string>([...load.keys(), ...backupLoad.keys()]);
  const perPerson: PersonLoad[] = [...personIds]
    .filter((id) => (load.get(id) ?? 0) > 0 || (backupLoad.get(id) ?? 0) > 0)
    .map((personId) => ({
      personId,
      primary: load.get(personId) ?? 0,
      backup: backupLoad.get(personId) ?? 0,
    }));

  return {
    assignments,
    stats: {
      totalSlots: assignments.length,
      filledPrimary: assignments.filter((a) => a.primaryId).length,
      filledBackup: assignments.filter((a) => a.backupId).length,
      unfilled: assignments
        .filter((a) => !a.primaryId)
        .map((a) => ({ date: a.date, shiftKey: a.shiftKey })),
      perPerson,
    },
    quality: {
      preferenceScore: final.preferenceScore,
      fairnessScore: final.fairnessScore,
      hardShiftsByPerson: [...everyone]
        .map((personId) => ({ personId, count: hardLoad.get(personId) ?? 0 }))
        .sort((a, b) => b.count - a.count),
      baseline: {
        filledPrimary: baselineFilled,
        preferenceScore: baselineParts.preferenceScore,
        fairnessScore: baselineParts.fairnessScore,
      },
      iterations,
    },
  };
}

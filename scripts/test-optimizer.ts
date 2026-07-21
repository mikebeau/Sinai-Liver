import { optimizeSchedule } from "../src/lib/optimizer";
import { generateSchedule } from "../src/lib/scheduler";
import { daysInMonth } from "../src/lib/dates";
import { allShiftsForDate, shiftByKey } from "../src/lib/shifts";
import { mergedHolidays } from "../src/lib/holidays";
import type { AvailabilityEntry, Preference } from "../src/lib/types";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) console.log(`  ✓ ${name}`);
  else {
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
    failures++;
  }
}

const MONTH = "2026-09";
const holidays = mergedHolidays(MONTH, new Set<string>()).set;

// A plausible team: 11 monitors, 7 perfusionists, each marking a subset of the
// month with a mix of want/flexible. Deterministic so runs are comparable.
let seed = 42;
function rand() {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}

const monitors = Array.from({ length: 11 }, (_, i) => `mon_${i}`);
const perfusionists = Array.from({ length: 7 }, (_, i) => `perf_${i}`);

const availability: AvailabilityEntry[] = [];
for (const date of daysInMonth(MONTH)) {
  for (const shift of allShiftsForDate(date, holidays)) {
    const pool = shift.role === "perfusionist" ? perfusionists : monitors;
    for (const personId of pool) {
      const r = rand();
      if (r > 0.55) continue; // not available
      const preference: Preference = r > 0.3 ? "flexible" : "want";
      availability.push({ personId, month: MONTH, date, shiftKey: shift.key, preference });
    }
  }
}

const maxByPerson = new Map<string, number>();
for (const id of [...monitors, ...perfusionists]) maxByPerson.set(id, 15);
const eligible = new Set([...monitors, ...perfusionists]);

const common = {
  month: MONTH,
  holidays,
  availability,
  maxByPerson,
  assignBackups: true,
  eligible,
};

console.log(`\nInput: ${availability.length} availability marks, 18 people`);

const greedy = generateSchedule(common);
const opt = optimizeSchedule({ ...common, timeBudgetMs: 3000, preferenceWeight: 0.7, seed: 7 });

function prefScoreOf(assignments: { date: string; shiftKey: string; primaryId: string | null }[]) {
  const wantSet = new Set(
    availability.filter((a) => a.preference === "want").map((a) => `${a.date}|${a.shiftKey}|${a.personId}`),
  );
  const filled = assignments.filter((a) => a.primaryId);
  const wants = filled.filter((a) => wantSet.has(`${a.date}|${a.shiftKey}|${a.primaryId}`)).length;
  return filled.length ? wants / filled.length : 0;
}

const greedyPref = prefScoreOf(greedy.assignments);
console.log(`
  greedy    filled ${greedy.stats.filledPrimary}/${greedy.stats.totalSlots}  want-match ${(greedyPref * 100).toFixed(1)}%`);
console.log(
  `  optimized filled ${opt.stats.filledPrimary}/${opt.stats.totalSlots}  want-match ${(opt.quality.preferenceScore * 100).toFixed(1)}%  fairness ${(opt.quality.fairnessScore * 100).toFixed(1)}%  (${opt.quality.iterations.toLocaleString()} iterations)`,
);

console.log("\nCoverage and quality");
check(
  "optimizer fills at least as many slots as greedy",
  opt.stats.filledPrimary >= greedy.stats.filledPrimary,
  `${opt.stats.filledPrimary} vs ${greedy.stats.filledPrimary}`,
);
check(
  "optimizer improves the weighted score over its own baseline",
  0.7 * opt.quality.preferenceScore + 0.3 * opt.quality.fairnessScore >=
    0.7 * opt.quality.baseline.preferenceScore + 0.3 * opt.quality.baseline.fairnessScore,
);
check("it actually iterated", opt.quality.iterations > 1000, `${opt.quality.iterations}`);

console.log("\nHard constraints");
{
  const perDay = new Map<string, Set<string>>();
  let doubleBooked = 0;
  for (const a of opt.assignments) {
    for (const id of [a.primaryId, a.backupId]) {
      if (!id) continue;
      const s = perDay.get(a.date) ?? new Set<string>();
      if (s.has(id)) doubleBooked++;
      s.add(id);
      perDay.set(a.date, s);
    }
  }
  check("nobody works two shifts on the same day", doubleBooked === 0, `${doubleBooked} collisions`);

  const load = new Map<string, number>();
  for (const a of opt.assignments) {
    if (a.primaryId) load.set(a.primaryId, (load.get(a.primaryId) ?? 0) + 1);
  }
  const over = [...load.entries()].filter(([id, n]) => n > (maxByPerson.get(id) ?? Infinity));
  check("nobody exceeds their monthly max", over.length === 0, JSON.stringify(over));

  const marked = new Set(availability.map((a) => `${a.date}|${a.shiftKey}|${a.personId}`));
  const unmarked = opt.assignments.filter(
    (a) => a.primaryId && !marked.has(`${a.date}|${a.shiftKey}|${a.primaryId}`),
  );
  check("only assigns people who marked the slot", unmarked.length === 0, `${unmarked.length} bad`);

  const roleMismatch = opt.assignments.filter((a) => {
    if (!a.primaryId) return false;
    const role = shiftByKey(a.shiftKey)?.role;
    return role === "perfusionist" ? !a.primaryId.startsWith("perf_") : !a.primaryId.startsWith("mon_");
  });
  check("nobody is scheduled outside their role", roleMismatch.length === 0, `${roleMismatch.length}`);

  const selfBackup = opt.assignments.filter((a) => a.primaryId && a.primaryId === a.backupId);
  check("nobody is their own backup", selfBackup.length === 0);
}

console.log("\nDeterminism");
{
  const again = optimizeSchedule({ ...common, timeBudgetMs: 300, preferenceWeight: 0.7, seed: 7 });
  const once = optimizeSchedule({ ...common, timeBudgetMs: 300, preferenceWeight: 0.7, seed: 7 });
  check(
    "same seed and budget give the same coverage",
    again.stats.filledPrimary === once.stats.filledPrimary,
  );
}

console.log("\nWeighting");
{
  const prefHeavy = optimizeSchedule({ ...common, timeBudgetMs: 2000, preferenceWeight: 1, seed: 3 });
  const fairHeavy = optimizeSchedule({ ...common, timeBudgetMs: 2000, preferenceWeight: 0, seed: 3 });
  console.log(
    `  preferenceWeight=1 -> want-match ${(prefHeavy.quality.preferenceScore * 100).toFixed(1)}%, fairness ${(prefHeavy.quality.fairnessScore * 100).toFixed(1)}%`,
  );
  console.log(
    `  preferenceWeight=0 -> want-match ${(fairHeavy.quality.preferenceScore * 100).toFixed(1)}%, fairness ${(fairHeavy.quality.fairnessScore * 100).toFixed(1)}%`,
  );
  check(
    "weighting moves the outcome in the expected direction",
    prefHeavy.quality.preferenceScore >= fairHeavy.quality.preferenceScore &&
      fairHeavy.quality.fairnessScore >= prefHeavy.quality.fairnessScore,
  );
}

console.log(failures === 0 ? "\nAll optimizer checks passed.\n" : `\n${failures} optimizer check(s) FAILED.\n`);
process.exit(failures === 0 ? 0 : 1);

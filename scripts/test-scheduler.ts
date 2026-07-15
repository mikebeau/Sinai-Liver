// Standalone correctness check for the auto-scheduler. Run: node scripts/test-scheduler.ts
import { generateSchedule } from "../src/lib/scheduler.ts";
import { daysInMonth } from "../src/lib/dates.ts";
import { shiftsForDate } from "../src/lib/shifts.ts";
import type { AvailabilityEntry } from "../src/lib/types.ts";

const month = "2026-07";
const holidays = new Set<string>(["2026-07-03"]); // a Friday holiday -> weekend schedule

const monitors = ["A", "B", "C", "D", "E"];
// Everyone marks every shift: A/B "want", others "flexible".
const availability: AvailabilityEntry[] = [];
for (const date of daysInMonth(month)) {
  for (const shift of shiftsForDate(date, holidays)) {
    for (const m of monitors) {
      availability.push({
        monitorId: m,
        month,
        date,
        shiftKey: shift.key,
        preference: m === "A" || m === "B" ? "want" : "flexible",
      });
    }
  }
}

const maxByMonitor = new Map<string, number>([
  ["A", 10],
  ["B", 10],
  ["C", 12],
  ["D", 12],
  ["E", 12],
]);

const { assignments, stats } = generateSchedule({
  month,
  holidays,
  availability,
  maxByMonitor,
  assignBackups: true,
});

let failures = 0;
function check(cond: boolean, msg: string) {
  if (!cond) {
    console.error("  ✗ " + msg);
    failures++;
  } else {
    console.log("  ✓ " + msg);
  }
}

// 1. One shift per day per monitor (across primary+backup)
const perDay = new Map<string, Map<string, number>>();
for (const a of assignments) {
  const m = perDay.get(a.date) ?? new Map();
  for (const id of [a.primaryId, a.backupId]) if (id) m.set(id, (m.get(id) ?? 0) + 1);
  perDay.set(a.date, m);
}
let doubleBooked = 0;
for (const [, m] of perDay) for (const [, c] of m) if (c > 1) doubleBooked++;
check(doubleBooked === 0, `no monitor double-booked on a day (found ${doubleBooked})`);

// 2. Max shifts respected for primary
const primaryCount = new Map<string, number>();
for (const a of assignments) if (a.primaryId) primaryCount.set(a.primaryId, (primaryCount.get(a.primaryId) ?? 0) + 1);
let overMax = 0;
for (const [id, c] of primaryCount) if (c > (maxByMonitor.get(id) ?? Infinity)) overMax++;
check(overMax === 0, `no monitor exceeds their max primary shifts (found ${overMax})`);

// 3. Only assigns people who marked availability (everyone did here, so all filled possible)
check(stats.filledPrimary > 0, `assigned some primaries (${stats.filledPrimary}/${stats.totalSlots})`);

// 4. Holiday uses weekend (2-shift) schedule
const holidaySlots = assignments.filter((a) => a.date === "2026-07-03");
check(holidaySlots.length === 2, `holiday 2026-07-03 has 2 shifts (found ${holidaySlots.length})`);

// 5. A normal weekday has 3 shifts
const weekdaySlots = assignments.filter((a) => a.date === "2026-07-06"); // Monday
check(weekdaySlots.length === 3, `weekday 2026-07-06 has 3 shifts (found ${weekdaySlots.length})`);

console.log("\nWorkload:", stats.perMonitor.map((p) => `${p.monitorId}:${p.primary}(+${p.backup})`).join("  "));
console.log(`Slots: ${stats.filledPrimary}/${stats.totalSlots} primary filled, ${stats.filledBackup} backups, ${stats.unfilled.length} unfilled`);

if (failures > 0) {
  console.error(`\n${failures} check(s) FAILED`);
  process.exit(1);
}
console.log("\nAll scheduler checks passed.");

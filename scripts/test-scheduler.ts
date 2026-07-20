// Standalone correctness check for the auto-scheduler. Run: node scripts/test-scheduler.ts
import { generateSchedule } from "../src/lib/scheduler.ts";
import { daysInMonth } from "../src/lib/dates.ts";
import { shiftsForDate } from "../src/lib/shifts.ts";
import type { Role } from "../src/lib/types.ts";
import type { AvailabilityEntry } from "../src/lib/types.ts";

const month = "2026-07";
const holidays = new Set<string>(["2026-07-03"]); // a Friday holiday -> weekend schedule

// A–E cover monitor shifts, P/Q perfusion. Everyone marks every shift their
// role has: A/B "want", the rest "flexible".
const people: { id: string; roles: Role[] }[] = [
  { id: "A", roles: ["monitor"] },
  { id: "B", roles: ["monitor"] },
  { id: "C", roles: ["monitor"] },
  { id: "D", roles: ["monitor"] },
  { id: "E", roles: ["monitor"] },
  { id: "P", roles: ["perfusionist"] },
  { id: "Q", roles: ["perfusionist"] },
];

const availability: AvailabilityEntry[] = [];
for (const date of daysInMonth(month)) {
  for (const person of people) {
    for (const role of person.roles) {
      for (const shift of shiftsForDate(date, holidays, role)) {
        availability.push({
          personId: person.id,
          month,
          date,
          shiftKey: shift.key,
          preference: person.id === "A" || person.id === "B" ? "want" : "flexible",
        });
      }
    }
  }
}

const maxByPerson = new Map<string, number>([
  ["A", 10],
  ["B", 10],
  ["C", 12],
  ["D", 12],
  ["E", 12],
  ["P", 20],
  ["Q", 20],
]);

const { assignments, stats } = generateSchedule({
  month,
  holidays,
  availability,
  maxByPerson,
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

// 1. One shift per day per person (across primary+backup)
const perDay = new Map<string, Map<string, number>>();
for (const a of assignments) {
  const m = perDay.get(a.date) ?? new Map();
  for (const id of [a.primaryId, a.backupId]) if (id) m.set(id, (m.get(id) ?? 0) + 1);
  perDay.set(a.date, m);
}
let doubleBooked = 0;
for (const [, m] of perDay) for (const [, c] of m) if (c > 1) doubleBooked++;
check(doubleBooked === 0, `nobody double-booked on a day (found ${doubleBooked})`);

// 2. Max shifts respected for primary
const primaryCount = new Map<string, number>();
for (const a of assignments) if (a.primaryId) primaryCount.set(a.primaryId, (primaryCount.get(a.primaryId) ?? 0) + 1);
let overMax = 0;
for (const [id, c] of primaryCount) if (c > (maxByPerson.get(id) ?? Infinity)) overMax++;
check(overMax === 0, `nobody exceeds their max primary shifts (found ${overMax})`);

// 3. Only assigns people who marked availability (everyone did here, so all filled possible)
check(stats.filledPrimary > 0, `assigned some primaries (${stats.filledPrimary}/${stats.totalSlots})`);

// --- Monitor slots only, for the shift-shape checks below.
const monitorAssignments = assignments.filter((a) => !a.shiftKey.startsWith("pf_"));

// 4. A holiday runs 12-hour shifts. 2026-07-03 is a Friday, so the preceding
//    Thursday's evening shift ends at midnight and the overnight slot survives:
//    12 AM – 8 AM, then the two 12-hour shifts.
const holidaySlots = monitorAssignments.filter((a) => a.date === "2026-07-03");
check(holidaySlots.length === 3, `holiday Fri 2026-07-03 has 3 slots (found ${holidaySlots.length})`);
check(
  holidaySlots.some((a) => a.shiftKey === "we_day") &&
    holidaySlots.some((a) => a.shiftKey === "we_night"),
  "holiday 2026-07-03 uses the 12-hour shifts",
);

// 5. The day after a 12-hour night shift has no overnight slot. 2026-07-06 is
//    the Monday after a Sunday, whose 8 PM – 8 AM shift covers Monday morning.
const mondaySlots = monitorAssignments.filter((a) => a.date === "2026-07-06");
check(mondaySlots.length === 2, `Mon 2026-07-06 has 2 slots (found ${mondaySlots.length})`);
check(
  !mondaySlots.some((a) => a.shiftKey === "wd_night"),
  "Mon 2026-07-06 has no overnight slot (Sunday night covers it)",
);

// 6. A weekday following a weekday keeps all three 8-hour shifts.
const midweekSlots = monitorAssignments.filter((a) => a.date === "2026-07-08"); // Wednesday
check(midweekSlots.length === 3, `Wed 2026-07-08 has 3 slots (found ${midweekSlots.length})`);

// 7. Saturday keeps its overnight slot, because Friday's evening shift ends at
//    midnight — three slots, not two.
const saturdaySlots = monitorAssignments.filter((a) => a.date === "2026-07-11");
check(saturdaySlots.length === 3, `Sat 2026-07-11 has 3 slots (found ${saturdaySlots.length})`);
check(
  saturdaySlots.some((a) => a.shiftKey === "wd_night"),
  "Sat 2026-07-11 keeps the 12 AM – 8 AM slot",
);

// 8. Perfusion runs the same two 12-hour slots every day, and only P/Q get them.
const perfusion = assignments.filter((a) => a.shiftKey.startsWith("pf_"));
check(
  perfusion.length === daysInMonth(month).length * 2,
  `perfusion has 2 slots every day (${perfusion.length} of ${daysInMonth(month).length * 2})`,
);
check(
  perfusion.every((a) => !a.primaryId || a.primaryId === "P" || a.primaryId === "Q"),
  "only perfusionists are placed on perfusion shifts",
);
check(
  monitorAssignments.every((a) => a.primaryId !== "P" && a.primaryId !== "Q"),
  "perfusionists are never placed on monitor shifts",
);

console.log("\nWorkload:", stats.perPerson.map((p) => `${p.personId}:${p.primary}(+${p.backup})`).join("  "));
console.log(`Slots: ${stats.filledPrimary}/${stats.totalSlots} primary filled, ${stats.filledBackup} backups, ${stats.unfilled.length} unfilled`);

if (failures > 0) {
  console.error(`\n${failures} check(s) FAILED`);
  process.exit(1);
}
console.log("\nAll scheduler checks passed.");

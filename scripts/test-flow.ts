// End-to-end data-flow check against the in-memory repository. Mirrors what the
// server actions do, minus the HTTP/cookie layer. Run: npx tsx scripts/test-flow.ts
import { memoryRepo as repo } from "../src/lib/db/memory.ts";
import { generateSchedule } from "../src/lib/scheduler.ts";
import { daysInMonth } from "../src/lib/dates.ts";
import { shiftsForDate } from "../src/lib/shifts.ts";

const month = "2026-08";
let failures = 0;
function check(cond: boolean, msg: string) {
  console.log((cond ? "  ✓ " : "  ✗ ") + msg);
  if (!cond) failures++;
}

async function main() {
  // 1. Sign-in (getOrCreateMonitor) — case-insensitive dedupe
  const alice = await repo.getOrCreateMonitor("Alice Smith");
  const aliceAgain = await repo.getOrCreateMonitor("alice smith");
  check(alice.id === aliceAgain.id, "same name (any case) resolves to one monitor");
  const bob = await repo.getOrCreateMonitor("Bob Jones");
  const cara = await repo.getOrCreateMonitor("Cara Lee");

  // 2. Each marks availability for the whole month + a max
  const days = daysInMonth(month);
  const holidays = new Set<string>();
  for (const m of [alice, bob, cara]) {
    const cells = [];
    for (const date of days) {
      for (const shift of shiftsForDate(date, holidays)) {
        cells.push({ date, shiftKey: shift.key, preference: "flexible" as const });
      }
    }
    await repo.saveMonitorAvailability(month, m.id, cells);
    await repo.setMaxShifts(month, m.id, 8);
  }
  const avail = await repo.getAvailability(month);
  check(avail.length > 0, `availability saved (${avail.length} cells)`);

  // Re-saving replaces rather than appends
  await repo.saveMonitorAvailability(month, alice.id, [
    { date: days[0], shiftKey: "wd_night", preference: "want" },
  ]);
  const aliceAvail = await repo.getMonitorAvailability(month, alice.id);
  check(aliceAvail.length === 1, `re-save replaces a monitor's entries (${aliceAvail.length})`);

  // 3. Generate schedule (admin) and persist
  const freshAvail = await repo.getAvailability(month);
  const mm = await repo.listMonitorMonths(month);
  const { assignments } = generateSchedule({
    month,
    holidays,
    availability: freshAvail,
    maxByMonitor: new Map(mm.map((x) => [x.monitorId, x.maxShifts])),
    assignBackups: true,
  });
  await repo.replaceAssignments(month, assignments);
  await repo.setScheduleStatus(month, "draft");
  const saved = await repo.getAssignments(month);
  check(saved.length === assignments.length, `assignments persisted (${saved.length})`);

  // 4. Manual edit: force a slot's primary to Cara
  const slot = saved.find((a) => a.primaryId && a.primaryId !== cara.id);
  if (slot) {
    await repo.updateAssignment(slot.id, { primaryId: cara.id });
    const reread = (await repo.getAssignments(month)).find((a) => a.id === slot.id)!;
    check(reread.primaryId === cara.id, "manual reassignment sticks");
  } else {
    check(false, "found a slot to reassign");
  }

  // 5. Publish
  await repo.setScheduleStatus(month, "published");
  const meta = await repo.getScheduleMeta(month);
  check(meta.status === "published", "schedule publishes");

  // 6. Swap: Cara offers a shift, Bob takes it
  const caraShift = (await repo.getAssignments(month)).find((a) => a.primaryId === cara.id)!;
  const swap = await repo.createSwap({
    month,
    assignmentId: caraShift.id,
    role: "primary",
    fromId: cara.id,
    toId: null,
    note: "trade please",
  });
  check((await repo.listSwaps(month)).some((s) => s.id === swap.id && s.status === "open"), "swap request created (open)");

  await repo.acceptSwap(swap.id, bob.id);
  const afterSwap = (await repo.getAssignments(month)).find((a) => a.id === caraShift.id)!;
  const swapNow = (await repo.listSwaps(month)).find((s) => s.id === swap.id)!;
  check(afterSwap.primaryId === bob.id, "accepting a swap reassigns the shift to Bob");
  check(swapNow.status === "accepted", "swap marked accepted");

  // 7. Holiday toggling
  await repo.setHoliday("2026-08-15", true);
  check((await repo.listHolidays()).includes("2026-08-15"), "holiday added");
  await repo.setHoliday("2026-08-15", false);
  check(!(await repo.listHolidays()).includes("2026-08-15"), "holiday removed");

  if (failures > 0) {
    console.error(`\n${failures} check(s) FAILED`);
    process.exit(1);
  }
  console.log("\nAll data-flow checks passed.");
}

main();

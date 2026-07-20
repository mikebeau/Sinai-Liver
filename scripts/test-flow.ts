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
  // 1. Sign-in (getOrCreatePerson) — case-insensitive dedupe
  const alice = await repo.getOrCreatePerson("Alice Smith", ["monitor"]);
  const aliceAgain = await repo.getOrCreatePerson("alice smith");
  check(alice.id === aliceAgain.id, "same name (any case) resolves to one person");
  const bob = await repo.getOrCreatePerson("Bob Jones", ["monitor"]);
  const cara = await repo.getOrCreatePerson("Cara Lee", ["monitor"]);
  // Dana covers both jobs; Erik is on the books but currently inactive.
  const dana = await repo.getOrCreatePerson("Dana Kim", ["perfusionist"]);
  const danaBoth = await repo.getOrCreatePerson("Dana Kim", ["monitor"]);
  check(
    danaBoth.roles.includes("monitor") && danaBoth.roles.includes("perfusionist"),
    `a second role is added, not replaced (${danaBoth.roles.join("+")})`,
  );
  const erik = await repo.getOrCreatePerson("Erik Vance", ["monitor"]);
  await repo.updatePerson(erik.id, { active: false });
  check((await repo.getPerson(erik.id))!.active === false, "a person can be made inactive");

  // 2. Each marks availability for the whole month + a max
  const days = daysInMonth(month);
  const holidays = new Set<string>();
  for (const m of [alice, bob, cara, dana, erik]) {
    const cells = [];
    for (const date of days) {
      for (const role of m.roles) {
        for (const shift of shiftsForDate(date, holidays, role)) {
          cells.push({ date, shiftKey: shift.key, preference: "flexible" as const });
        }
      }
    }
    await repo.savePersonAvailability(month, m.id, cells);
    await repo.setMaxShifts(month, m.id, 8);
  }
  const avail = await repo.getAvailability(month);
  check(avail.length > 0, `availability saved (${avail.length} cells)`);

  // Saving one role's grid leaves the other role's answers alone.
  const danaBefore = await repo.getPersonAvailability(month, dana.id);
  await repo.savePersonAvailability(
    month,
    dana.id,
    [{ date: days[0], shiftKey: "pf_day", preference: "want" }],
    ["pf_day", "pf_night"],
  );
  const danaAfter = await repo.getPersonAvailability(month, dana.id);
  const danaMonitorCells = danaAfter.filter((a) => !a.shiftKey.startsWith("pf_"));
  check(
    danaAfter.filter((a) => a.shiftKey.startsWith("pf_")).length === 1 &&
      danaMonitorCells.length === danaBefore.filter((a) => !a.shiftKey.startsWith("pf_")).length,
    `saving one role's grid keeps the other role's answers (${danaMonitorCells.length} monitor cells kept)`,
  );

  // Re-saving without a scope replaces everything for that person
  await repo.savePersonAvailability(month, alice.id, [
    { date: days[0], shiftKey: "wd_night", preference: "want" },
  ]);
  const aliceAvail = await repo.getPersonAvailability(month, alice.id);
  check(aliceAvail.length === 1, `re-save replaces a person's entries (${aliceAvail.length})`);

  // 3. Generate schedule (admin) and persist
  const freshAvail = await repo.getAvailability(month);
  const mm = await repo.listPersonMonths(month);
  const people = await repo.listPeople();
  const { assignments } = generateSchedule({
    month,
    holidays,
    availability: freshAvail,
    maxByPerson: new Map(mm.map((x) => [x.personId, x.maxShifts])),
    assignBackups: true,
    eligible: new Set(people.filter((p) => p.active).map((p) => p.id)),
  });
  check(
    assignments.some((a) => a.shiftKey.startsWith("pf_")),
    "perfusionist slots are part of the generated schedule",
  );
  check(
    !assignments.some((a) => a.primaryId === erik.id || a.backupId === erik.id),
    "an inactive person is never scheduled",
  );
  check(
    !assignments.some((a) => a.shiftKey.startsWith("pf_") && a.primaryId === alice.id),
    "a monitor-only person is never put on a perfusion shift",
  );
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

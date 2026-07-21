import { checkSwapAcceptance } from "../src/lib/swapRules";
import { shiftsOverlap } from "../src/lib/shifts";
import type { Assignment, Person } from "../src/lib/types";

let failures = 0;
function check(name: string, cond: boolean) {
  if (cond) console.log(`  ✓ ${name}`);
  else {
    console.log(`  ✗ ${name}`);
    failures++;
  }
}

const monitor: Person = { id: "m1", name: "Mona", roles: ["monitor"], active: true };
const perfusionist: Person = { id: "p1", name: "Perry", roles: ["perfusionist"], active: true };
const both: Person = { id: "b1", name: "Bo", roles: ["monitor", "perfusionist"], active: true };
const inactive: Person = { id: "i1", name: "Ivy", roles: ["monitor"], active: false };

function slot(over: Partial<Assignment> = {}): Assignment {
  return {
    id: "a1",
    month: "2026-07",
    date: "2026-07-15",
    shiftKey: "wd_day",
    primaryId: null,
    backupId: null,
    ...over,
  };
}

const none: Assignment[] = [];

console.log("\nRole rules");
{
  const perfSlot = slot({ shiftKey: "pf_day" });
  check(
    "monitor cannot take a perfusion shift",
    checkSwapAcceptance({ acceptor: monitor, assignment: perfSlot, role: "primary", otherAssignments: none })
      .blocks.length === 1,
  );
  check(
    "perfusionist can take a perfusion shift",
    checkSwapAcceptance({ acceptor: perfusionist, assignment: perfSlot, role: "primary", otherAssignments: none })
      .blocks.length === 0,
  );
  check(
    "perfusionist CAN take a monitor shift",
    checkSwapAcceptance({ acceptor: perfusionist, assignment: slot(), role: "primary", otherAssignments: none })
      .blocks.length === 0,
  );
  check(
    "monitor can take a monitor shift",
    checkSwapAcceptance({ acceptor: monitor, assignment: slot(), role: "primary", otherAssignments: none })
      .blocks.length === 0,
  );
  check(
    "dual-role person can take either",
    checkSwapAcceptance({ acceptor: both, assignment: perfSlot, role: "primary", otherAssignments: none })
      .blocks.length === 0 &&
      checkSwapAcceptance({ acceptor: both, assignment: slot(), role: "primary", otherAssignments: none })
        .blocks.length === 0,
  );
}

console.log("\nActive rule");
{
  check(
    "inactive person is blocked",
    checkSwapAcceptance({ acceptor: inactive, assignment: slot(), role: "primary", otherAssignments: none })
      .blocks.length === 1,
  );
}

console.log("\nBackup rule (same slot)");
{
  check(
    "backup cannot also take primary",
    checkSwapAcceptance({
      acceptor: monitor,
      assignment: slot({ backupId: monitor.id }),
      role: "primary",
      otherAssignments: none,
    }).blocks.length === 1,
  );
  check(
    "primary cannot also take backup",
    checkSwapAcceptance({
      acceptor: monitor,
      assignment: slot({ primaryId: monitor.id }),
      role: "backup",
      otherAssignments: none,
    }).blocks.length === 1,
  );
  check(
    "someone else's backup is fine",
    checkSwapAcceptance({
      acceptor: monitor,
      assignment: slot({ backupId: "someone-else" }),
      role: "primary",
      otherAssignments: none,
    }).blocks.length === 0,
  );
}

console.log("\nOverlap arithmetic");
{
  check(
    "night 8 PM–8 AM overlaps next-day overnight 12–8 AM",
    shiftsOverlap("2026-07-15", "we_night", "2026-07-16", "wd_night"),
  );
  check(
    "night 8 PM–8 AM does NOT overlap next-day 8 AM–4 PM",
    !shiftsOverlap("2026-07-15", "we_night", "2026-07-16", "wd_day"),
  );
  check("day and evening on same date do not overlap", !shiftsOverlap("2026-07-15", "wd_day", "2026-07-15", "wd_eve"));
  check(
    "perfusion day overlaps monitor day",
    shiftsOverlap("2026-07-15", "pf_day", "2026-07-15", "wd_day"),
  );
  check(
    "shifts on unrelated dates do not overlap",
    !shiftsOverlap("2026-07-15", "wd_day", "2026-07-20", "wd_day"),
  );
}

console.log("\nDouble-booking warning");
{
  // Bo already works the perfusion night of the 15th; taking the overnight of
  // the 16th (12–8 AM) collides with it.
  const existing = slot({ id: "other", date: "2026-07-15", shiftKey: "pf_night", primaryId: both.id });
  const res = checkSwapAcceptance({
    acceptor: both,
    assignment: slot({ id: "target", date: "2026-07-16", shiftKey: "wd_night" }),
    role: "primary",
    otherAssignments: [existing],
  });
  check("overlap produces a warning, not a block", res.blocks.length === 0 && res.warnings.length === 1);

  const asBackup = slot({ id: "other", date: "2026-07-15", shiftKey: "pf_night", backupId: both.id });
  check(
    "being backup on the overlapping shift also warns",
    checkSwapAcceptance({
      acceptor: both,
      assignment: slot({ id: "target", date: "2026-07-16", shiftKey: "wd_night" }),
      role: "primary",
      otherAssignments: [asBackup],
    }).warnings.length === 1,
  );

  check(
    "the slot being taken never warns about itself",
    checkSwapAcceptance({
      acceptor: monitor,
      assignment: slot({ id: "same" }),
      role: "primary",
      otherAssignments: [slot({ id: "same", primaryId: monitor.id })],
    }).warnings.length === 0,
  );

  check(
    "someone else's overlapping shift is irrelevant",
    checkSwapAcceptance({
      acceptor: monitor,
      assignment: slot({ id: "target", shiftKey: "wd_day" }),
      role: "primary",
      otherAssignments: [slot({ id: "other", shiftKey: "pf_day", primaryId: "someone-else" })],
    }).warnings.length === 0,
  );
}

console.log(
  failures === 0 ? "\nAll swap-rule checks passed.\n" : `\n${failures} swap-rule check(s) FAILED.\n`,
);
process.exit(failures === 0 ? 0 : 1);

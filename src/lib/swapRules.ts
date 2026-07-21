import { prettyDate } from "./dates";
import { roleOfShift, shiftByKey, shiftsOverlap } from "./shifts";
import type { Assignment, Person, SwapRole } from "./types";

// Rules for who may pick up a shift off the swap board.
//
// Two tiers. `blocks` are refusals the server enforces — the shift does not
// change hands. `warnings` are things the person taking the shift should know
// but may legitimately choose to do anyway, so the UI asks and then proceeds.
//
// Kept free of I/O so the schedule page can grey out ineligible offers using
// exactly the logic the server will apply.

export interface SwapCheck {
  blocks: string[];
  warnings: string[];
}

export interface SwapCheckInput {
  acceptor: Person;
  /** The slot being picked up. */
  assignment: Assignment;
  /** Which half of that slot — its primary, or its backup. */
  role: SwapRole;
  /**
   * Everything the acceptor might already be working. Should span the
   * neighbouring months too: a shift on the 1st can collide with a night shift
   * that started on the last of the previous month.
   */
  otherAssignments: Assignment[];
}

export function checkSwapAcceptance(input: SwapCheckInput): SwapCheck {
  const { acceptor, assignment, role, otherAssignments } = input;
  const blocks: string[] = [];
  const warnings: string[] = [];

  if (!acceptor.active) {
    blocks.push(`${acceptor.name} is marked inactive and can't pick up shifts.`);
  }

  // Perfusion work needs the perfusion role. Monitor shifts are open to
  // everyone, so a perfusionist can cover a monitor slot but not vice versa.
  if (roleOfShift(assignment.shiftKey) === "perfusionist" && !acceptor.roles.includes("perfusionist")) {
    blocks.push("Only perfusionists can take a perfusion shift.");
  }

  // One person as both primary and backup is a slot with no fallback at all —
  // if they call out, nobody is covering it.
  const holdsOtherHalf =
    role === "primary" ? assignment.backupId === acceptor.id : assignment.primaryId === acceptor.id;
  if (holdsOtherHalf) {
    const other = role === "primary" ? "backup" : "primary";
    blocks.push(`You're already the ${other} on this shift — taking both would leave it without a backup.`);
  }

  for (const a of otherAssignments) {
    if (a.id === assignment.id) continue;
    if (a.primaryId !== acceptor.id && a.backupId !== acceptor.id) continue;
    if (!shiftsOverlap(assignment.date, assignment.shiftKey, a.date, a.shiftKey)) continue;
    const def = shiftByKey(a.shiftKey);
    const asRole = a.primaryId === acceptor.id ? "" : " (as backup)";
    warnings.push(
      `Overlaps ${def?.label ?? a.shiftKey} on ${prettyDate(a.date)}, ${def?.time ?? ""}${asRole}.`,
    );
  }

  return { blocks, warnings };
}

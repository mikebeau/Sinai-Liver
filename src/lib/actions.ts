"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getRepo } from "./db";
import {
  checkAdminPassword,
  checkSitePassword,
  clearPersonSession,
  getPersonSession,
  grantAdmin,
  grantSite,
  isAdmin,
  revokeAdmin,
  setPersonSession,
} from "./auth";
import { generateSchedule } from "./scheduler";
import { optimizeSchedule } from "./optimizer";
import { mergedHolidays } from "./holidays";
import { shiftsForDate } from "./shifts";
import { checkSwapAcceptance } from "./swapRules";
import { daysInMonth, shiftMonth, type DateStr, type MonthStr } from "./dates";
import { isRole, type Preference, type Role, type SwapRole } from "./types";

async function requireAdmin() {
  if (!(await isAdmin())) throw new Error("Not authorized");
}

// ---- Site access gate -------------------------------------------------

function safeNext(next: string): string {
  // Only allow same-site relative paths, to avoid open redirects.
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export async function enterSite(formData: FormData) {
  const password = String(formData.get("password") ?? "");
  const next = safeNext(String(formData.get("next") ?? "/"));
  if (!checkSitePassword(password)) {
    redirect(`/gate?error=1&next=${encodeURIComponent(next)}`);
  }
  await grantSite();
  redirect(next);
}

// ---- Sign-in ----------------------------------------------------------

/** Reads the role checkboxes off a form, falling back to monitor. */
function rolesFromForm(formData: FormData): Role[] {
  const picked = formData.getAll("roles").map(String).filter(isRole);
  return picked.length ? picked : ["monitor"];
}

export async function signIn(formData: FormData) {
  const repo = getRepo();
  const personId = String(formData.get("personId") ?? "");

  // Returning people are picked from the roster by id, so a typo can't create a
  // duplicate. Only someone new supplies a name and roles.
  if (personId && personId !== "__new__") {
    const existing = await repo.getPerson(personId);
    if (existing) {
      await setPersonSession({ id: existing.id, name: existing.name });
      redirect("/availability");
    }
  }

  const name = String(formData.get("name") ?? "").trim();
  // A picked id that no longer exists (a wiped demo store, someone deleted)
  // would otherwise leave the form doing nothing at all. Send them back to a
  // freshly-rendered roster instead.
  if (!name) redirect("/");
  const person = await repo.getOrCreatePerson(name, rolesFromForm(formData));
  await setPersonSession({ id: person.id, name: person.name });
  redirect("/availability");
}

export async function signOut() {
  await clearPersonSession();
  redirect("/");
}

// ---- Availability -----------------------------------------------------

export interface AvailabilityCell {
  date: DateStr;
  shiftKey: string;
  preference: Preference;
}

export async function saveAvailability(input: {
  month: MonthStr;
  cells: AvailabilityCell[];
  maxShifts: number;
  /** Which role's grid was saved, so the other role's answers are left alone. */
  role: Role;
}) {
  const session = await getPersonSession();
  if (!session) throw new Error("Not signed in");
  const repo = getRepo();
  // Make sure a person record exists for this session before storing
  // availability against its id — otherwise the entries would be orphaned and
  // show up as "Unknown" in the admin overview.
  await repo.ensurePerson(session.id, session.name, [input.role]);
  await repo.savePersonAvailability(
    input.month,
    session.id,
    input.cells,
    shiftKeysForRole(input.month, input.role),
  );
  await repo.setMaxShifts(input.month, session.id, Math.max(0, Math.floor(input.maxShifts) || 0));
  revalidatePath("/availability");
  return { ok: true, savedCount: input.cells.length };
}

/** Every shift key a role can use in a month — the scope of one grid's save. */
function shiftKeysForRole(month: MonthStr, role: Role): string[] {
  const keys = new Set<string>();
  for (const date of daysInMonth(month)) {
    // Holidays only ever swap one monitor key for another, and we want the full
    // set regardless, so an empty holiday set is fine here.
    for (const shift of shiftsForDate(date, new Set(), role)) keys.add(shift.key);
    for (const shift of shiftsForDate(date, new Set([date]), role)) keys.add(shift.key);
  }
  return [...keys];
}

// ---- Admin auth -------------------------------------------------------

export async function adminLogin(formData: FormData) {
  const password = String(formData.get("password") ?? "");
  if (!checkAdminPassword(password)) {
    redirect("/admin?error=1");
  }
  await grantAdmin();
  redirect("/admin");
}

export async function adminLogout() {
  await revokeAdmin();
  redirect("/admin");
}

// ---- Holidays ---------------------------------------------------------

export async function toggleHoliday(formData: FormData) {
  await requireAdmin();
  const date = String(formData.get("date") ?? "");
  const on = String(formData.get("on") ?? "") === "true";
  if (!date) return;
  await getRepo().setHoliday(date, on);
  revalidatePath("/admin/holidays");
  revalidatePath("/admin/schedule");
}

// ---- Max shifts (admin override) -------------------------------------

export async function setMaxShiftsAdmin(formData: FormData) {
  await requireAdmin();
  const month = String(formData.get("month") ?? "");
  const personId = String(formData.get("personId") ?? "");
  const maxShifts = Number(formData.get("maxShifts") ?? 0);
  if (!month || !personId) return;
  await getRepo().setMaxShifts(month, personId, Math.max(0, Math.floor(maxShifts) || 0));
  revalidatePath("/admin/availability");
}

// ---- People (admin) ---------------------------------------------------

export async function addPerson(formData: FormData) {
  await requireAdmin();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  await getRepo().getOrCreatePerson(name, rolesFromForm(formData));
  revalidatePath("/admin/people");
  revalidatePath("/admin/availability");
}

export async function updatePersonAction(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("personId") ?? "");
  if (!id) return;
  const name = String(formData.get("name") ?? "").trim();
  const roles = formData.getAll("roles").map(String).filter(isRole);
  await getRepo().updatePerson(id, {
    ...(name ? { name } : {}),
    ...(roles.length ? { roles } : {}),
    active: formData.get("active") === "on",
  });
  revalidatePath("/admin/people");
  revalidatePath("/admin/availability");
  revalidatePath("/admin/schedule");
}

export async function setPersonActive(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("personId") ?? "");
  if (!id) return;
  await getRepo().updatePerson(id, { active: String(formData.get("active")) === "true" });
  revalidatePath("/admin/people");
  revalidatePath("/admin/availability");
}

// ---- Schedule generation & editing -----------------------------------

export async function generateScheduleAction(input: {
  month: MonthStr;
  assignBackups: boolean;
  /**
   * "fast" is the one-pass greedy. "optimized" keeps trading assignments around
   * for a few seconds looking for a better fit — same constraints, better
   * answer, and it never fills fewer shifts.
   */
  mode?: "fast" | "optimized";
  /** Seconds the optimizer may spend. Ignored by the fast mode. */
  effortSeconds?: number;
}) {
  await requireAdmin();
  const repo = getRepo();
  const [availability, holidayList, personMonths, people] = await Promise.all([
    repo.getAvailability(input.month),
    repo.listHolidays(),
    repo.listPersonMonths(input.month),
    repo.listPeople(),
  ]);
  const maxByPerson = new Map(personMonths.map((m) => [m.personId, m.maxShifts]));
  const shared = {
    month: input.month,
    holidays: mergedHolidays(input.month, holidayList).set,
    availability,
    maxByPerson,
    assignBackups: input.assignBackups,
    // Someone switched to inactive keeps their history but stays out of new drafts.
    eligible: new Set(people.filter((p) => p.active).map((p) => p.id)),
  };

  const optimizedResult =
    input.mode === "optimized"
      ? optimizeSchedule({
          ...shared,
          // Clamped: the action still has to return inside the request timeout.
          timeBudgetMs: Math.min(Math.max(input.effortSeconds ?? 5, 1), 20) * 1000,
          preferenceWeight: 0.7,
        })
      : null;
  const result = optimizedResult ?? generateSchedule(shared);

  await repo.replaceAssignments(input.month, result.assignments);
  await repo.setScheduleStatus(input.month, "draft");
  revalidatePath("/admin/schedule");
  return { ...result.stats, quality: optimizedResult?.quality ?? null };
}

export async function assignSlot(input: {
  assignmentId: string;
  role: "primary" | "backup";
  personId: string | null;
}) {
  await requireAdmin();
  const patch =
    input.role === "primary"
      ? { primaryId: input.personId }
      : { backupId: input.personId };
  await getRepo().updateAssignment(input.assignmentId, patch);
  revalidatePath("/admin/schedule");
  return { ok: true };
}

export async function publishSchedule(formData: FormData) {
  await requireAdmin();
  const month = String(formData.get("month") ?? "");
  if (!month) return;
  await getRepo().setScheduleStatus(month, "published");
  revalidatePath("/admin/schedule");
  revalidatePath("/schedule");
}

export async function unpublishSchedule(formData: FormData) {
  await requireAdmin();
  const month = String(formData.get("month") ?? "");
  if (!month) return;
  await getRepo().setScheduleStatus(month, "draft");
  revalidatePath("/admin/schedule");
  revalidatePath("/schedule");
}

// ---- Swaps ------------------------------------------------------------

export async function createSwapRequest(input: {
  month: MonthStr;
  assignmentId: string;
  role: SwapRole;
  toId: string | null;
  note: string;
}) {
  const session = await getPersonSession();
  if (!session) throw new Error("Not signed in");
  await getRepo().createSwap({
    month: input.month,
    assignmentId: input.assignmentId,
    role: input.role,
    fromId: session.id,
    toId: input.toId,
    note: input.note,
  });
  revalidatePath("/schedule");
  return { ok: true };
}

/**
 * Picking up a shift off the swap board.
 *
 * Validated here rather than only in the UI, because this is a server action —
 * anything the client can call, it can call with whatever arguments it likes.
 * `acknowledgeWarnings` carries the answer to the "take it anyway?" prompt; it
 * can wave through overlaps but never a block.
 */
export async function acceptSwapRequest(input: {
  swapId: string;
  acknowledgeWarnings?: boolean;
}) {
  const session = await getPersonSession();
  if (!session) throw new Error("Not signed in");
  const repo = getRepo();

  const swap = await repo.getSwap(input.swapId);
  if (!swap || swap.status !== "open") {
    return { ok: false as const, blocks: ["That shift is no longer available."], warnings: [] };
  }
  const acceptor = await repo.getPerson(session.id);
  if (!acceptor) throw new Error("Not signed in");

  // The neighbouring months matter: a night shift starting on the last day of
  // one month runs into the first morning of the next.
  const [thisMonth, prev, next] = await Promise.all([
    repo.getAssignments(swap.month),
    repo.getAssignments(shiftMonth(swap.month, -1)),
    repo.getAssignments(shiftMonth(swap.month, 1)),
  ]);
  const assignment = thisMonth.find((a) => a.id === swap.assignmentId);
  if (!assignment) {
    return { ok: false as const, blocks: ["That shift no longer exists."], warnings: [] };
  }

  const { blocks, warnings } = checkSwapAcceptance({
    acceptor,
    assignment,
    role: swap.role,
    otherAssignments: [...thisMonth, ...prev, ...next],
  });

  if (blocks.length) return { ok: false as const, blocks, warnings };
  if (warnings.length && !input.acknowledgeWarnings) {
    return { ok: false as const, needsConfirm: true, blocks: [], warnings };
  }

  await repo.acceptSwap(input.swapId, session.id);
  revalidatePath("/schedule");
  return { ok: true as const, blocks: [], warnings };
}

export async function cancelSwapRequest(input: { swapId: string }) {
  const session = await getPersonSession();
  if (!session) throw new Error("Not signed in");
  await getRepo().cancelSwap(input.swapId);
  revalidatePath("/schedule");
  return { ok: true };
}

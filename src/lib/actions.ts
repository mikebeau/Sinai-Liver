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
import { mergedHolidays } from "./holidays";
import { shiftsForDate } from "./shifts";
import { daysInMonth, type DateStr, type MonthStr } from "./dates";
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
  const { assignments, stats } = generateSchedule({
    month: input.month,
    holidays: mergedHolidays(input.month, holidayList).set,
    availability,
    maxByPerson,
    assignBackups: input.assignBackups,
    // Someone switched to inactive keeps their history but stays out of new drafts.
    eligible: new Set(people.filter((p) => p.active).map((p) => p.id)),
  });
  await repo.replaceAssignments(input.month, assignments);
  await repo.setScheduleStatus(input.month, "draft");
  revalidatePath("/admin/schedule");
  return stats;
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

export async function acceptSwapRequest(input: { swapId: string }) {
  const session = await getPersonSession();
  if (!session) throw new Error("Not signed in");
  await getRepo().acceptSwap(input.swapId, session.id);
  revalidatePath("/schedule");
  return { ok: true };
}

export async function cancelSwapRequest(input: { swapId: string }) {
  const session = await getPersonSession();
  if (!session) throw new Error("Not signed in");
  await getRepo().cancelSwap(input.swapId);
  revalidatePath("/schedule");
  return { ok: true };
}

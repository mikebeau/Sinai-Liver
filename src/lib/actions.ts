"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getRepo } from "./db";
import {
  checkAdminPassword,
  checkSitePassword,
  clearMonitorSession,
  getMonitorSession,
  grantAdmin,
  grantSite,
  isAdmin,
  revokeAdmin,
  setMonitorSession,
} from "./auth";
import { generateSchedule } from "./scheduler";
import { mergedHolidays } from "./holidays";
import type { DateStr, MonthStr } from "./dates";
import type { Preference, SwapRole } from "./types";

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

// ---- Monitor sign-in --------------------------------------------------

export async function signIn(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  const monitor = await getRepo().getOrCreateMonitor(name);
  await setMonitorSession({ id: monitor.id, name: monitor.name });
  redirect("/availability");
}

export async function signOut() {
  await clearMonitorSession();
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
}) {
  const session = await getMonitorSession();
  if (!session) throw new Error("Not signed in");
  const repo = getRepo();
  // Make sure a monitor record exists for this session before storing
  // availability against its id — otherwise the entries would be orphaned and
  // show up as "Unknown" in the admin overview.
  await repo.ensureMonitor(session.id, session.name);
  await repo.saveMonitorAvailability(input.month, session.id, input.cells);
  await repo.setMaxShifts(input.month, session.id, Math.max(0, Math.floor(input.maxShifts) || 0));
  revalidatePath("/availability");
  return { ok: true, savedCount: input.cells.length };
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
  const monitorId = String(formData.get("monitorId") ?? "");
  const maxShifts = Number(formData.get("maxShifts") ?? 0);
  if (!month || !monitorId) return;
  await getRepo().setMaxShifts(month, monitorId, Math.max(0, Math.floor(maxShifts) || 0));
  revalidatePath("/admin/availability");
}

// ---- Schedule generation & editing -----------------------------------

export async function generateScheduleAction(input: {
  month: MonthStr;
  assignBackups: boolean;
}) {
  await requireAdmin();
  const repo = getRepo();
  const [availability, holidayList, monitorMonths] = await Promise.all([
    repo.getAvailability(input.month),
    repo.listHolidays(),
    repo.listMonitorMonths(input.month),
  ]);
  const maxByMonitor = new Map(monitorMonths.map((m) => [m.monitorId, m.maxShifts]));
  const { assignments, stats } = generateSchedule({
    month: input.month,
    holidays: mergedHolidays(input.month, holidayList).set,
    availability,
    maxByMonitor,
    assignBackups: input.assignBackups,
  });
  await repo.replaceAssignments(input.month, assignments);
  await repo.setScheduleStatus(input.month, "draft");
  revalidatePath("/admin/schedule");
  return stats;
}

export async function assignSlot(input: {
  assignmentId: string;
  role: "primary" | "backup";
  monitorId: string | null;
}) {
  await requireAdmin();
  const patch =
    input.role === "primary"
      ? { primaryId: input.monitorId }
      : { backupId: input.monitorId };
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
  const session = await getMonitorSession();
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
  const session = await getMonitorSession();
  if (!session) throw new Error("Not signed in");
  await getRepo().acceptSwap(input.swapId, session.id);
  revalidatePath("/schedule");
  return { ok: true };
}

export async function cancelSwapRequest(input: { swapId: string }) {
  const session = await getMonitorSession();
  if (!session) throw new Error("Not signed in");
  await getRepo().cancelSwap(input.swapId);
  revalidatePath("/schedule");
  return { ok: true };
}

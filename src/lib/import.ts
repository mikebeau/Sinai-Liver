import type { Repo } from "./db";
import type { DateStr, MonthStr } from "./dates";
import type { ParsedRequest } from "./excel/parseRequest";
import type { ParsedScheduleMonth } from "./excel/parseSchedule";
import { roleOfShift } from "./shifts";
import { ROLES, type Role } from "./types";

// Turns parsed spreadsheet data into database writes. Every import is
// "preview then apply": the preview runs the same parse and reports exactly
// what would change, because applying replaces a whole month at once.

export interface SchedulePreview {
  month: MonthStr;
  sheetName: string;
  shiftCount: number;
  monitorShiftCount: number;
  perfusionistShiftCount: number;
  filledDays: number;
  /** Names found on the sheet, per role. */
  namesByRole: Record<Role, string[]>;
  /** Names not yet on the site — importing creates them. */
  newNames: string[];
  /** People who gain a second role from this import. */
  roleAdditions: string[];
  /** Weekdays the sheet runs on 12-hour shifts. */
  detectedHolidays: DateStr[];
  /** Assignments this import would overwrite. */
  existingShiftCount: number;
  alreadyPublished: boolean;
  warnings: string[];
}

export interface RequestPreview {
  month: MonthStr;
  sheetName: string;
  personName: string;
  wantCount: number;
  flexibleCount: number;
  unavailableCount: number;
  maxShifts: number | null;
  detectedHolidays: DateStr[];
  /** Availability rows this import would replace. */
  existingCellCount: number;
  warnings: string[];
}

export async function previewScheduleImport(
  repo: Repo,
  parsed: ParsedScheduleMonth,
): Promise<SchedulePreview> {
  const [people, existing, meta] = await Promise.all([
    repo.listPeople(),
    repo.getAssignments(parsed.month),
    repo.getScheduleMeta(parsed.month),
  ]);
  const byName = new Map(people.map((p) => [p.name.toLowerCase(), p]));

  const newNames: string[] = [];
  const roleAdditions: string[] = [];
  for (const role of ROLES) {
    for (const name of parsed.namesByRole[role]) {
      const existingPerson = byName.get(name.toLowerCase());
      if (!existingPerson) {
        if (!newNames.includes(name)) newNames.push(name);
      } else if (!existingPerson.roles.includes(role)) {
        roleAdditions.push(`${existingPerson.name} → ${role}`);
      }
    }
  }

  const monitorShiftCount = parsed.shifts.filter(
    (s) => roleOfShift(s.shiftKey) === "monitor",
  ).length;

  return {
    month: parsed.month,
    sheetName: parsed.sheetName,
    shiftCount: parsed.shifts.length,
    monitorShiftCount,
    perfusionistShiftCount: parsed.shifts.length - monitorShiftCount,
    filledDays: new Set(parsed.shifts.map((s) => s.date)).size,
    namesByRole: parsed.namesByRole,
    newNames,
    roleAdditions,
    detectedHolidays: parsed.detectedHolidays,
    existingShiftCount: existing.length,
    alreadyPublished: meta.status === "published",
    warnings: parsed.warnings,
  };
}

export interface ScheduleImportOptions {
  /** Mark weekdays that run 12-hour shifts as holidays. */
  markHolidays: boolean;
  /** Publish the month straight away (completed schedules usually should be). */
  publish: boolean;
}

export async function applyScheduleImport(
  repo: Repo,
  parsed: ParsedScheduleMonth,
  options: ScheduleImportOptions,
): Promise<SchedulePreview> {
  const preview = await previewScheduleImport(repo, parsed);

  // Resolve every name to a person id first, granting the role the sheet
  // implies. Sequential on purpose: two parallel getOrCreate calls for the same
  // new name would race to insert.
  const idByName = new Map<string, string>();
  for (const role of ROLES) {
    for (const name of parsed.namesByRole[role]) {
      const person = await repo.getOrCreatePerson(name, [role]);
      idByName.set(name.toLowerCase(), person.id);
    }
  }

  await repo.replaceAssignments(
    parsed.month,
    parsed.shifts.map((s) => ({
      month: parsed.month,
      date: s.date,
      shiftKey: s.shiftKey,
      primaryId: idByName.get(s.name.toLowerCase()) ?? null,
      backupId: s.backupName ? idByName.get(s.backupName.toLowerCase()) ?? null : null,
    })),
  );

  if (options.markHolidays) {
    for (const date of parsed.detectedHolidays) await repo.setHoliday(date, true);
  }

  await repo.setScheduleStatus(parsed.month, options.publish ? "published" : "draft");
  return preview;
}

export async function previewRequestImport(
  repo: Repo,
  parsed: ParsedRequest,
  person: { id: string; name: string },
): Promise<RequestPreview> {
  const existing = await repo.getPersonAvailability(parsed.month, person.id);
  return {
    month: parsed.month,
    sheetName: parsed.sheetName,
    personName: person.name,
    wantCount: parsed.wantCount,
    flexibleCount: parsed.flexibleCount,
    unavailableCount: parsed.unavailableCount,
    maxShifts: parsed.maxShifts,
    detectedHolidays: parsed.detectedHolidays,
    // Only the monitor grid comes from a request form, so only those rows are
    // at risk of being replaced.
    existingCellCount: existing.filter((e) => roleOfShift(e.shiftKey) === "monitor").length,
    warnings: parsed.warnings,
  };
}

export async function applyRequestImport(
  repo: Repo,
  parsed: ParsedRequest,
  person: { id: string; name: string },
): Promise<RequestPreview> {
  const preview = await previewRequestImport(repo, parsed, person);
  await repo.ensurePerson(person.id, person.name, ["monitor"]);
  // The request form only covers monitor shifts, so scope the replace to those
  // keys — a perfusionist's answers for the same month must survive.
  await repo.savePersonAvailability(
    parsed.month,
    person.id,
    parsed.cells,
    ["wd_night", "wd_day", "wd_eve", "we_day", "we_night"],
  );
  if (parsed.maxShifts !== null) {
    await repo.setMaxShifts(parsed.month, person.id, parsed.maxShifts);
  }
  return preview;
}

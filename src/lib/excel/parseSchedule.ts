import type ExcelJS from "exceljs";
import { isWeekend, monthOf, type DateStr, type MonthStr } from "../dates";
import { mergedHolidays } from "../holidays";
import { roleOfShift, shiftForOrdinal } from "../shifts";
import type { Role } from "../types";
import {
  DAY_COLS,
  cellText,
  dateRowDates,
  isBlankText,
  isLabelRow,
  monitorRowOrdinal,
  monthFromSheetName,
  perfusionistRowSlot,
  readWorkbook,
  shiftKeyFromTimeRange,
} from "./cells";

// Parser for the coordinator's completed-schedule workbook ("Final
// Schedules.xlsx"). One sheet per month, named 'M-YYYY'. Each sheet is a stack
// of week blocks that look like this:
//
//   |            | 8/2  | 8/3  | ...      <- date row (Sun..Sat)
//   | Perfusionist Day   | Sang | Cat | ...   <- names live in the label row
//   | Perfusionist Night | Sang | Cat | ...
//   | Monitor 1st shift  |      | 0000-0800 | ...  <- label row holds the times
//   |                    |      | Muhammad  | ...  <- names live one row below
//   | Monitor 2nd shift  | 0800-2000 | ...
//   |                    | David     | ...
//
// The printed time range is what decides which shift a cell is: a holiday
// Monday is typed with 12-hour ranges even though it falls mid-week, and we
// want the import to reproduce that rather than guess from the weekday.

export interface ParsedShift {
  date: DateStr;
  shiftKey: string;
  name: string;
  /**
   * The second name in a cover note like "Sheldon (Cat)" — imported as the
   * slot's backup, which is what those notes mean in practice.
   */
  backupName: string | null;
}

export interface ParsedScheduleMonth {
  month: MonthStr;
  sheetName: string;
  /** Every slot on the sheet, monitor and perfusionist alike. */
  shifts: ParsedShift[];
  /** Weekdays typed with 12-hour ranges — i.e. treated as holidays. */
  detectedHolidays: DateStr[];
  /** Distinct names seen per role, in first-seen order. */
  namesByRole: Record<Role, string[]>;
  warnings: string[];
}

export interface ParsedScheduleWorkbook {
  months: ParsedScheduleMonth[];
  skippedSheets: string[];
}

/** Reject cells that clearly aren't a person's name. */
function looksLikeName(text: string): boolean {
  if (isBlankText(text)) return false;
  if (text.length > 40) return false;
  if (/\d/.test(text)) return false; // stray time ranges
  if (/^(off|none|n\/?a|tbd|open|vacation|holiday)$/i.test(text)) return false;
  return true;
}

/** A bare personal name — one or two words, nothing parenthetical. */
function isSimpleName(text: string): boolean {
  return looksLikeName(text) && text.split(/\s+/).length <= 2;
}

/**
 * Splits the cover notes the schedule sheets use. Perfusionist cells are often
 * written "Sheldon (Cat)" or "Avery/ Jamie", meaning one person is covering for
 * another — which maps onto the app's primary/backup pair. Anything that isn't
 * a plain second name (e.g. "Kimberly (after midnight Sang)") is reported as a
 * warning instead of being guessed at.
 */
export function splitCoverNames(raw: string): {
  primary: string;
  backup: string | null;
  note: string | null;
} {
  const text = raw.trim();
  const wrapped = text.match(/^\((.+)\)$/);
  if (wrapped) return { primary: wrapped[1].trim(), backup: null, note: null };

  const paired = text.match(/^([^(/]+?)\s*[(/]\s*([^)/]+?)\)?$/);
  if (paired) {
    const first = paired[1].trim();
    const second = paired[2].trim();
    if (isSimpleName(second)) return { primary: first, backup: second, note: null };
    return { primary: first, backup: null, note: second };
  }
  return { primary: text, backup: null, note: null };
}

function parseSheet(ws: ExcelJS.Worksheet, month: MonthStr): ParsedScheduleMonth {
  const shifts: ParsedShift[] = [];
  const warnings: string[] = [];
  // Weekdays this sheet runs on 12-hour shifts. Tracked separately from the
  // shape set below so the import can offer to add exactly these as holidays.
  const detected = new Set<DateStr>();
  const shapeHolidays = mergedHolidays(month, []).set;
  const namesByRole: Record<Role, string[]> = { monitor: [], perfusionist: [] };
  const seenNames = new Set<string>();
  // Guards against a name being written into two different slots of the same
  // shift (the sheets occasionally have a stale duplicate row).
  const takenSlots = new Set<string>();

  function noteName(name: string, role: Role) {
    const key = `${role}|${name.toLowerCase()}`;
    if (!seenNames.has(key)) {
      seenNames.add(key);
      namesByRole[role].push(name);
    }
  }

  /** Records one filled slot, splitting any "A (B)" cover note as it goes. */
  function addShift(date: DateStr, shiftKey: string, rawName: string) {
    const { primary, backup, note } = splitCoverNames(rawName);
    if (!looksLikeName(primary)) {
      warnings.push(`Ignored "${rawName}" on ${date} (doesn't look like a name).`);
      return;
    }
    const slotKey = `${date}|${shiftKey}`;
    if (takenSlots.has(slotKey)) {
      warnings.push(`${date} ${shiftKey} listed more than once; kept the first entry.`);
      return;
    }
    takenSlots.add(slotKey);
    if (note) warnings.push(`${date} ${shiftKey}: kept "${primary}", ignored note "${note}".`);
    const role = roleOfShift(shiftKey);
    noteName(primary, role);
    if (backup) noteName(backup, role);
    shifts.push({ date, shiftKey, name: primary, backupName: backup });
  }

  let dates: (DateStr | null)[] | null = null;

  for (let r = 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);

    const maybeDates = dateRowDates(row);
    if (maybeDates) {
      dates = maybeDates;
      continue;
    }
    if (!dates) continue;

    if (!isLabelRow(row)) continue;
    const label = cellText(row.getCell(1));

    // Perfusionist rows carry their names in the label row itself, and run the
    // same two 12-hour shifts every day.
    const perfSlot = perfusionistRowSlot(label);
    if (perfSlot) {
      const shiftKey = perfSlot === "day" ? "pf_day" : "pf_night";
      DAY_COLS.forEach((col, i) => {
        const date = dates![i];
        if (!date || monthOf(date) !== month) return;
        const name = cellText(row.getCell(col));
        if (isBlankText(name)) return;
        addShift(date, shiftKey, name);
      });
      continue;
    }

    const ordinal = monitorRowOrdinal(label);
    if (!ordinal) continue;

    // Times sit on the label row; the people sit on the row underneath. If the
    // row below starts a new label or a new week, this shift has nobody on it.
    const nameRow = ws.getRow(r + 1);
    if (r + 1 > ws.rowCount || isLabelRow(nameRow) || dateRowDates(nameRow)) continue;

    DAY_COLS.forEach((col, i) => {
      const date = dates![i];
      if (!date || monthOf(date) !== month) return;

      // The printed time range is authoritative. When a cell has no range the
      // slot is normally one the preceding night shift covers, so fall back to
      // the shape the calendar implies and let that decide whether it exists.
      const timeText = cellText(row.getCell(col));
      const shiftKey =
        shiftKeyFromTimeRange(timeText) ?? shiftForOrdinal(date, ordinal, shapeHolidays)?.key;
      if (!shiftKey) return;
      if (!isWeekend(date) && (shiftKey === "we_day" || shiftKey === "we_night")) {
        if (!shapeHolidays.has(date)) detected.add(date);
        shapeHolidays.add(date);
      }

      const name = cellText(nameRow.getCell(col));
      if (isBlankText(name)) return;
      addShift(date, shiftKey, name);
    });
  }

  return {
    month,
    sheetName: ws.name,
    shifts,
    detectedHolidays: [...detected].sort(),
    namesByRole,
    warnings,
  };
}

/**
 * Parses every 'M-YYYY' sheet in a completed-schedule workbook.
 * `onlyMonths`, when given, limits which months are read.
 */
export async function parseCompletedSchedule(
  data: ArrayBuffer,
  onlyMonths?: MonthStr[],
): Promise<ParsedScheduleWorkbook> {
  const wb = await readWorkbook(data);
  const wanted = onlyMonths ? new Set(onlyMonths) : null;
  const months: ParsedScheduleMonth[] = [];
  const skippedSheets: string[] = [];
  const seenMonths = new Set<MonthStr>();

  for (const ws of wb.worksheets) {
    const month = monthFromSheetName(ws.name);
    if (!month || (wanted && !wanted.has(month))) {
      skippedSheets.push(ws.name);
      continue;
    }
    if (seenMonths.has(month)) {
      // Duplicate tabs like '3-2025 (1)' never match the name pattern, but be
      // safe: first sheet for a month wins.
      skippedSheets.push(ws.name);
      continue;
    }
    seenMonths.add(month);
    months.push(parseSheet(ws, month));
  }

  months.sort((a, b) => a.month.localeCompare(b.month));
  return { months, skippedSheets };
}

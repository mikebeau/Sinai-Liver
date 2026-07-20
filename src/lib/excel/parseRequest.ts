import type ExcelJS from "exceljs";
import { monthOf, type DateStr, type MonthStr } from "../dates";
import { mergedHolidays } from "../holidays";
import { shiftForOrdinal } from "../shifts";
import type { Preference } from "../types";
import {
  DAY_COLS,
  cellDate,
  cellText,
  dateRowDates,
  fillColor,
  isLabelRow,
  monitorRowOrdinal,
  monthFromSheetName,
  readWorkbook,
} from "./cells";

// Parser for the monthly "Schedule Requests" template that each monitor fills
// in. Same week-block layout as the completed schedule, but the answers are
// cell *colours* rather than text:
//
//   red   -> unavailable for that shift
//   green -> preferred ("want")
//   blank -> available if needed ("flexible")
//   grey  -> not a real shift (covered by the preceding 12-hour shift)
//
// The legend at the bottom of the sheet spells out which colour means what, so
// we read the swatches instead of hard-coding them; the constants below are
// only a fallback for sheets whose legend has been deleted.

const FALLBACK_UNAVAILABLE = "FFFF0000"; // red
const FALLBACK_WANT = "FF70AD47"; // green
const HOLIDAY_HEADER = "FFFFC000"; // orange date header = holiday

export interface ParsedRequestCell {
  date: DateStr;
  shiftKey: string;
  preference: Preference;
}

export interface ParsedRequest {
  month: MonthStr;
  sheetName: string;
  /** Cells to store: 'want' for green, 'flexible' for left-blank. */
  cells: ParsedRequestCell[];
  unavailableCount: number;
  wantCount: number;
  flexibleCount: number;
  /** Null when the sheet's max-shifts question was left empty. */
  maxShifts: number | null;
  /** Dates the sheet flags as holidays (orange header). */
  detectedHolidays: DateStr[];
  warnings: string[];
}

interface Legend {
  unavailable: string;
  want: string;
}

function readLegend(ws: ExcelJS.Worksheet): Legend {
  const legend: Legend = { unavailable: FALLBACK_UNAVAILABLE, want: FALLBACK_WANT };
  for (let r = 1; r <= ws.rowCount; r++) {
    const label = cellText(ws.getRow(r).getCell(1)).toLowerCase();
    const kind = label.startsWith("please mark unavailability")
      ? "unavailable"
      : label.startsWith("please mark preferred")
        ? "want"
        : null;
    if (!kind) continue;
    // The swatch is the first coloured cell to the right of the label.
    for (const col of DAY_COLS) {
      const color = fillColor(ws.getRow(r).getCell(col));
      if (color && color !== "THEME") {
        legend[kind] = color;
        break;
      }
    }
  }
  return legend;
}

function readMaxShifts(ws: ExcelJS.Worksheet): number | null {
  for (let r = 1; r <= ws.rowCount; r++) {
    const label = cellText(ws.getRow(r).getCell(1)).toLowerCase();
    if (!label.startsWith("please indicate the max number of shifts")) continue;
    for (const col of DAY_COLS) {
      const text = cellText(ws.getRow(r).getCell(col));
      const n = Number(text);
      if (text !== "" && Number.isFinite(n) && n >= 0 && n <= 62) return Math.floor(n);
    }
  }
  return null;
}

/** How many cells a monitor actually coloured — used to pick the filled sheet. */
function markCount(ws: ExcelJS.Worksheet, legend: Legend): number {
  let count = 0;
  for (let r = 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    if (!monitorRowOrdinal(cellText(row.getCell(1)))) continue;
    for (const col of DAY_COLS) {
      const color = fillColor(row.getCell(col));
      if (color === legend.want || color === legend.unavailable) count++;
    }
  }
  return count;
}

function parseSheet(
  ws: ExcelJS.Worksheet,
  month: MonthStr,
  storedHolidays: Iterable<DateStr>,
): ParsedRequest {
  const legend = readLegend(ws);
  const cells: ParsedRequestCell[] = [];
  const warnings: string[] = [];
  const detectedHolidays = new Set<DateStr>();
  // Holidays the sheet itself flags get folded into the working set as we go,
  // so a flagged day's rows resolve to the 12-hour shape. Week header rows are
  // always read before the shift rows beneath them.
  const holidays = mergedHolidays(month, storedHolidays).set;
  let unavailableCount = 0;

  let dates: (DateStr | null)[] | null = null;

  for (let r = 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);

    const maybeDates = dateRowDates(row);
    if (maybeDates) {
      dates = maybeDates;
      // The template shades holiday date headers orange.
      for (const col of DAY_COLS) {
        const date = cellDate(row.getCell(col));
        if (date && fillColor(row.getCell(col)) === HOLIDAY_HEADER) {
          detectedHolidays.add(date);
          holidays.add(date);
        }
      }
      continue;
    }
    if (!dates) continue;

    if (!isLabelRow(row)) continue;
    const ordinal = monitorRowOrdinal(cellText(row.getCell(1)));
    if (!ordinal) continue;

    DAY_COLS.forEach((col, i) => {
      const date = dates![i];
      if (!date || monthOf(date) !== month) return;

      const shift = shiftForOrdinal(date, ordinal, holidays);
      if (!shift) return; // e.g. a Sunday's 1st-shift row — covered by Sat night
      const shiftKey = shift.key;

      const color = fillColor(row.getCell(col));
      if (color === legend.unavailable) {
        unavailableCount++;
        return; // no row stored = unavailable
      }
      if (color === legend.want) {
        cells.push({ date, shiftKey, preference: "want" });
        return;
      }
      if (color) return; // grey / other shading = not a real slot, ignore
      cells.push({ date, shiftKey, preference: "flexible" });
    });
  }

  if (cells.length === 0 && unavailableCount === 0) {
    warnings.push(
      "No coloured cells were found on this sheet — check that it's a filled-in request form.",
    );
  }

  return {
    month,
    sheetName: ws.name,
    cells,
    unavailableCount,
    wantCount: cells.filter((c) => c.preference === "want").length,
    flexibleCount: cells.filter((c) => c.preference === "flexible").length,
    maxShifts: readMaxShifts(ws),
    detectedHolidays: [...detectedHolidays].sort(),
    warnings,
  };
}

/**
 * Parses a filled-in request workbook. When `wantedMonth` is given we read that
 * month's sheet; otherwise we pick whichever sheet has the most marks, since
 * people often keep old months around in the same file.
 */
export async function parseScheduleRequest(
  data: ArrayBuffer,
  opts: { wantedMonth?: MonthStr; storedHolidays?: Iterable<DateStr> } = {},
): Promise<ParsedRequest> {
  const wb = await readWorkbook(data);
  // Federal holidays are merged in per-month by parseSheet; callers only pass
  // the dates the coordinator entered by hand.
  const holidays = opts.storedHolidays ?? [];

  const candidates = wb.worksheets
    .map((ws) => ({ ws, month: monthFromSheetName(ws.name) }))
    .filter((c): c is { ws: ExcelJS.Worksheet; month: MonthStr } => Boolean(c.month));

  if (candidates.length === 0) {
    throw new Error(
      "No month sheet found. The request file should have a tab named like '9-2026'.",
    );
  }

  if (opts.wantedMonth) {
    const match = candidates.find((c) => c.month === opts.wantedMonth);
    if (!match) {
      const names = candidates.map((c) => c.ws.name).join(", ");
      throw new Error(
        `This file has no sheet for ${opts.wantedMonth}. It contains: ${names}.`,
      );
    }
    return parseSheet(match.ws, match.month, holidays);
  }

  let best = candidates[0];
  let bestScore = -1;
  for (const c of candidates) {
    const score = markCount(c.ws, readLegend(c.ws));
    if (score >= bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return parseSheet(best.ws, best.month, holidays);
}

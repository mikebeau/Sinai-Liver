import ExcelJS from "exceljs";
import { toDateStr, type DateStr } from "../dates";

// Low-level helpers for reading the team's Excel workbooks. Both the completed
// schedule and the monthly request template are hand-maintained Google
// Sheets exports, so nothing about their layout is guaranteed — every helper
// here is deliberately forgiving.

/** Columns B..H hold Sunday..Saturday in every sheet we read. */
export const FIRST_DAY_COL = 2;
export const LAST_DAY_COL = 8;
export const DAY_COLS = [2, 3, 4, 5, 6, 7, 8];

/**
 * Plain text of a cell. ExcelJS returns rich text as an object when a cell
 * mixes fonts (the shift labels colour their time ranges), so flatten that.
 */
export function cellText(cell: ExcelJS.Cell | undefined): string {
  const v = cell?.value;
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("richText" in v && Array.isArray(v.richText)) {
      return v.richText.map((r) => r.text).join("").trim();
    }
    if ("text" in v && typeof v.text === "string") return v.text.trim();
    if ("result" in v) return String(v.result ?? "").trim();
  }
  return "";
}

/** Cells used only as colour swatches contain a non-breaking space. */
export function isBlankText(text: string): boolean {
  return text.replace(/ /g, " ").trim() === "";
}

/**
 * The cell's solid background colour as an uppercase ARGB string, or null when
 * the cell has no fill. Theme-based fills (the grey "not applicable" blocks)
 * have no ARGB of their own; we return the sentinel "THEME" so callers can tell
 * "shaded out" apart from "left blank".
 */
export function fillColor(cell: ExcelJS.Cell | undefined): string | null {
  const fill = cell?.fill;
  if (!fill || fill.type !== "pattern" || fill.pattern !== "solid") return null;
  const fg = fill.fgColor;
  if (!fg) return null;
  if (typeof fg.argb === "string") return fg.argb.toUpperCase();
  if (typeof fg.theme === "number") return "THEME";
  return null;
}

/**
 * A date cell's value as a YYYY-MM-DD string. ExcelJS reads dates as UTC
 * midnight, so read them back with UTC getters to avoid sliding a day.
 */
export function cellDate(cell: ExcelJS.Cell | undefined): DateStr | null {
  const v = cell?.value;
  if (v instanceof Date) {
    return toDateStr(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  }
  // Some exports store the date as text like "9/7/2026".
  if (typeof v === "string") {
    const m = v.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m) return toDateStr(Number(m[3]), Number(m[1]), Number(m[2]));
  }
  return null;
}

/** True when a row is one of the week header rows listing seven dates. */
export function dateRowDates(row: ExcelJS.Row): (DateStr | null)[] | null {
  const dates = DAY_COLS.map((c) => cellDate(row.getCell(c)));
  return dates.filter(Boolean).length >= 4 ? dates : null;
}

/**
 * The label column is often merged vertically across a shift's label row and
 * the name row below it. ExcelJS reports the merged value on *every* row of the
 * range, which would make the name row look like a second label row — so only
 * the row that owns the merge counts as a label.
 */
export function isLabelRow(row: ExcelJS.Row): boolean {
  const cell = row.getCell(1);
  // `master.row` is typed as a string by ExcelJS but is a number at runtime.
  if (cell.isMerged && cell.master && Number(cell.master.row) !== row.number) return false;
  return cellText(cell) !== "";
}

/** Sheet names are 'M-YYYY' (e.g. '9-2026'); anything else we skip. */
export function monthFromSheetName(name: string): string | null {
  const m = name.trim().match(/^(\d{1,2})-(\d{4})$/);
  if (!m) return null;
  const month = Number(m[1]);
  if (month < 1 || month > 12) return null;
  return `${m[2]}-${month < 10 ? `0${month}` : month}`;
}

/**
 * Maps a printed time range to one of the app's shift keys. This is the most
 * reliable signal in the completed-schedule sheets: a holiday Monday is typed
 * with 12-hour ranges even though it sits mid-week.
 */
export function shiftKeyFromTimeRange(raw: string): string | null {
  const t = raw.replace(/[\s ]/g, "").replace(/[–—]/g, "-");
  const m = t.match(/(\d{3,4})-(\d{3,4})/);
  if (!m) return null;
  const range = `${m[1].padStart(4, "0")}-${m[2].padStart(4, "0")}`;
  switch (range) {
    case "0000-0800":
      return "wd_night";
    case "0800-1600":
      return "wd_day";
    case "1600-2400":
    case "1600-0000":
      return "wd_eve";
    case "0800-2000":
      return "we_day";
    case "2000-0800":
      return "we_night";
    default:
      return null;
  }
}

/** 'Monitor 1st shift' / 'Monitor 2nd (0800-1600) [0800-2000]' -> 1 | 2 | 3 */
export function monitorRowOrdinal(label: string): 1 | 2 | 3 | null {
  const m = label.match(/^monitor\s*(1st|2nd|3rd|first|second|third)/i);
  if (!m) return null;
  const word = m[1].toLowerCase();
  if (word === "1st" || word === "first") return 1;
  if (word === "2nd" || word === "second") return 2;
  return 3;
}

/** 'Perfusionist Day' / 'Perfusionist Night' -> slot */
export function perfusionistRowSlot(label: string): "day" | "night" | null {
  const m = label.match(/^perfusionist\s*(day|night)/i);
  if (!m) return null;
  return m[1].toLowerCase() as "day" | "night";
}

/** Loads a workbook from an uploaded file's bytes. */
export async function readWorkbook(data: ArrayBuffer): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(data);
  return wb;
}

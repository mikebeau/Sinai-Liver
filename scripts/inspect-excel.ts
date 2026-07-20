// Dev helper: dumps what the Excel parsers see for a given file, without
// touching the database.
//   npx tsx scripts/inspect-excel.ts schedule "Final Schedules.xlsx" 2026-07 2026-08
//   npx tsx scripts/inspect-excel.ts request  "September Schedule Requests.xlsx"

import { readFileSync } from "node:fs";
import { parseCompletedSchedule } from "../src/lib/excel/parseSchedule";
import { parseScheduleRequest } from "../src/lib/excel/parseRequest";
import { shiftByKey } from "../src/lib/shifts";

function bytes(path: string): ArrayBuffer {
  const buf = readFileSync(path);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

async function main() {
  const [mode, path, ...months] = process.argv.slice(2);
  if (!mode || !path) {
    console.error("usage: inspect-excel.ts <schedule|request> <file.xlsx> [months...]");
    process.exit(1);
  }

  if (mode === "schedule") {
    const parsed = await parseCompletedSchedule(bytes(path), months.length ? months : undefined);
    console.log("skipped sheets:", parsed.skippedSheets.join(", ") || "(none)");
    for (const m of parsed.months) {
      console.log(`\n=== ${m.month} (sheet ${m.sheetName})`);
      console.log(`  ${m.shifts.length} shifts filled`);
      console.log(`  monitors: ${m.namesByRole.monitor.join(", ")}`);
      console.log(`  perfusionists: ${m.namesByRole.perfusionist.join(", ")}`);
      console.log(`  holidays detected: ${m.detectedHolidays.join(", ") || "(none)"}`);
      for (const w of m.warnings) console.log(`  ! ${w}`);
      const byDate = new Map<string, string[]>();
      for (const s of m.shifts) {
        const list = byDate.get(s.date) ?? [];
        const who = s.backupName ? `${s.name}+${s.backupName}` : s.name;
        list.push(`${shiftByKey(s.shiftKey)?.label ?? s.shiftKey}=${who}`);
        byDate.set(s.date, list);
      }
      for (const [date, list] of [...byDate].sort()) {
        console.log(`  ${date}  ${list.join("  ")}`);
      }
    }
  } else {
    const parsed = await parseScheduleRequest(bytes(path), { wantedMonth: months[0] });
    console.log(`month ${parsed.month} (sheet ${parsed.sheetName})`);
    console.log(
      `  want=${parsed.wantCount} flexible=${parsed.flexibleCount} unavailable=${parsed.unavailableCount} maxShifts=${parsed.maxShifts}`,
    );
    console.log(`  holidays detected: ${parsed.detectedHolidays.join(", ") || "(none)"}`);
    for (const w of parsed.warnings) console.log(`  ! ${w}`);
    const byDate = new Map<string, string[]>();
    for (const c of parsed.cells) {
      const list = byDate.get(c.date) ?? [];
      list.push(`${shiftByKey(c.shiftKey)?.time ?? c.shiftKey}=${c.preference}`);
      byDate.set(c.date, list);
    }
    for (const [date, list] of [...byDate].sort()) console.log(`  ${date}  ${list.join("  ")}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

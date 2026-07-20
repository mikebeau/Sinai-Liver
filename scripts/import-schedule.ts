// One-off importer for a completed-schedule workbook, for when it's easier to
// run this from a terminal than to upload through /admin/import. Writes to
// whichever backend the env vars select (Supabase when configured).
//
//   npx tsx --env-file=.env.local scripts/import-schedule.ts \
//     "~/Downloads/Final Schedules.xlsx" 2026-07 2026-08
//
// Add --dry-run to print what would change without writing, or --draft to
// import without publishing.

import { readFileSync } from "node:fs";
import { getRepo } from "../src/lib/db";
import { monthLabel } from "../src/lib/dates";
import { parseCompletedSchedule } from "../src/lib/excel/parseSchedule";
import { applyScheduleImport, previewScheduleImport } from "../src/lib/import";

function bytes(path: string): ArrayBuffer {
  const buf = readFileSync(path);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const publish = !args.includes("--draft");
  const positional = args.filter((a) => !a.startsWith("--"));
  const [path, ...months] = positional;

  if (!path) {
    console.error(
      'usage: import-schedule.ts <file.xlsx> [YYYY-MM ...] [--dry-run] [--draft]',
    );
    process.exit(1);
  }

  const parsed = await parseCompletedSchedule(bytes(path), months.length ? months : undefined);
  if (parsed.months.length === 0) {
    console.error(`No matching month sheets. File contains: ${parsed.skippedSheets.join(", ")}`);
    process.exit(1);
  }

  const repo = getRepo();
  for (const month of parsed.months) {
    const result = dryRun
      ? await previewScheduleImport(repo, month)
      : await applyScheduleImport(repo, month, { markHolidays: true, publish });

    console.log(`\n${monthLabel(result.month)} (tab ${result.sheetName})`);
    console.log(
      `  ${result.shiftCount} shifts over ${result.filledDays} days ` +
        `(${result.monitorShiftCount} monitor, ${result.perfusionistShiftCount} perfusion)`,
    );
    console.log(`  monitors: ${result.namesByRole.monitor.join(", ")}`);
    console.log(`  perfusionists: ${result.namesByRole.perfusionist.join(", ")}`);
    if (result.newNames.length) {
      console.log(`  people created: ${result.newNames.join(", ")}`);
    }
    if (result.roleAdditions.length) {
      console.log(`  roles added: ${result.roleAdditions.join(", ")}`);
    }
    if (result.detectedHolidays.length) {
      console.log(`  12-hour weekdays marked as holidays: ${result.detectedHolidays.join(", ")}`);
    }
    if (result.existingShiftCount) {
      console.log(`  replaced ${result.existingShiftCount} existing shifts`);
    }
    for (const w of result.warnings) console.log(`  ! ${w}`);
    console.log(`  ${dryRun ? "(dry run — nothing written)" : publish ? "published" : "saved as draft"}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

import { revalidatePath } from "next/cache";
import { isAdmin } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { parseCompletedSchedule } from "@/lib/excel/parseSchedule";
import {
  applyScheduleImport,
  previewScheduleImport,
  type SchedulePreview,
} from "@/lib/import";

// Coordinator-only. Takes a completed-schedule workbook and either reports what
// it would change (mode=preview) or writes it (mode=apply). The browser sends
// the same file twice — once to preview, once to confirm — which keeps the
// server stateless between the two steps.

export const maxDuration = 60;

function bad(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}

export async function POST(request: Request) {
  if (!(await isAdmin())) return bad("Coordinator sign-in required.", 403);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return bad("Could not read the upload.");
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return bad("Choose an .xlsx file first.");
  if (!file.name.toLowerCase().endsWith(".xlsx")) {
    return bad("That file isn't an .xlsx workbook. Export it from Excel or Google Sheets first.");
  }

  const apply = form.get("mode") === "apply";
  const months = form
    .getAll("month")
    .map(String)
    .filter((m) => /^\d{4}-\d{2}$/.test(m));

  let parsedWorkbook;
  try {
    parsedWorkbook = await parseCompletedSchedule(
      await file.arrayBuffer(),
      months.length ? months : undefined,
    );
  } catch (err) {
    return bad(`Could not read that workbook: ${(err as Error).message}`);
  }

  if (parsedWorkbook.months.length === 0) {
    return bad(
      months.length
        ? `No sheet in that file matches ${months.join(", ")}.`
        : "No month sheets found. Sheets should be named like '8-2026'.",
    );
  }

  const repo = getRepo();
  const options = {
    markHolidays: form.get("markHolidays") !== "false",
    publish: form.get("publish") !== "false",
  };

  const results: SchedulePreview[] = [];
  for (const parsed of parsedWorkbook.months) {
    results.push(
      apply
        ? await applyScheduleImport(repo, parsed, options)
        : await previewScheduleImport(repo, parsed),
    );
  }

  if (apply) {
    revalidatePath("/schedule");
    revalidatePath("/admin/schedule");
    revalidatePath("/availability");
  }

  return Response.json({
    applied: apply,
    availableSheets: parsedWorkbook.skippedSheets,
    months: results,
  });
}

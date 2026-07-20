import { revalidatePath } from "next/cache";
import { getPersonSession, isAdmin } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { parseScheduleRequest } from "@/lib/excel/parseRequest";
import { applyRequestImport, previewRequestImport } from "@/lib/import";

// Takes a filled-in monthly request form. A signed-in monitor can upload their
// own; the coordinator can additionally pass `forName` to file one on someone
// else's behalf. Same preview-then-apply flow as the schedule import.

export const maxDuration = 60;

function bad(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}

export async function POST(request: Request) {
  const session = await getPersonSession();
  const admin = await isAdmin();
  if (!session && !admin) return bad("Sign in before uploading a request form.", 403);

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
  const monthParam = String(form.get("month") ?? "");
  const wantedMonth = /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : undefined;

  // Only the coordinator may file a request for someone other than themselves.
  const forName = String(form.get("forName") ?? "").trim();
  if (forName && !admin) return bad("Only the coordinator can upload for someone else.", 403);

  const repo = getRepo();
  const person = forName ? await repo.getOrCreatePerson(forName, ["monitor"]) : session;
  if (!person) return bad("Say whose request this is.");

  let parsed;
  try {
    parsed = await parseScheduleRequest(await file.arrayBuffer(), {
      wantedMonth,
      storedHolidays: await repo.listHolidays(),
    });
  } catch (err) {
    return bad(`Could not read that request form: ${(err as Error).message}`);
  }

  const result = apply
    ? await applyRequestImport(repo, parsed, person)
    : await previewRequestImport(repo, parsed, person);

  if (apply) {
    revalidatePath("/availability");
    revalidatePath("/admin/availability");
  }

  return Response.json({ applied: apply, ...result });
}

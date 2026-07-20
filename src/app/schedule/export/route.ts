import { getRepo } from "@/lib/db";
import { currentMonth, weekdayName } from "@/lib/dates";
import { roleOfShift, shiftByKey } from "@/lib/shifts";

function csvCell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const month = url.searchParams.get("month") ?? currentMonth();

  const repo = getRepo();
  const [assignments, people] = await Promise.all([
    repo.getAssignments(month),
    repo.listPeople(),
  ]);
  const nameOf = new Map(people.map((p) => [p.id, p.name]));

  const sorted = [...assignments].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return (shiftByKey(a.shiftKey)?.start ?? 0) - (shiftByKey(b.shiftKey)?.start ?? 0);
  });

  const header = ["Date", "Weekday", "Role", "Shift", "Time", "Primary", "Backup"];
  const lines = [header.map(csvCell).join(",")];
  for (const a of sorted) {
    const shift = shiftByKey(a.shiftKey);
    lines.push(
      [
        a.date,
        weekdayName(a.date),
        roleOfShift(a.shiftKey) === "perfusionist" ? "Perfusionist" : "Monitor",
        shift?.label ?? a.shiftKey,
        shift?.time ?? "",
        a.primaryId ? nameOf.get(a.primaryId) ?? "" : "",
        a.backupId ? nameOf.get(a.backupId) ?? "" : "",
      ]
        .map((v) => csvCell(String(v)))
        .join(","),
    );
  }

  const body = lines.join("\n");
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="liver-schedule-${month}.csv"`,
    },
  });
}

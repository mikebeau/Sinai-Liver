import { getRepo } from "@/lib/db";
import { currentMonth, weekdayName } from "@/lib/dates";
import { shiftByKey } from "@/lib/shifts";

function csvCell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const month = url.searchParams.get("month") ?? currentMonth();

  const repo = getRepo();
  const [assignments, monitors] = await Promise.all([
    repo.getAssignments(month),
    repo.listMonitors(),
  ]);
  const nameOf = new Map(monitors.map((m) => [m.id, m.name]));

  const sorted = [...assignments].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return (shiftByKey(a.shiftKey)?.start ?? 0) - (shiftByKey(b.shiftKey)?.start ?? 0);
  });

  const header = ["Date", "Weekday", "Shift", "Time", "Primary", "Backup"];
  const lines = [header.map(csvCell).join(",")];
  for (const a of sorted) {
    const shift = shiftByKey(a.shiftKey);
    lines.push(
      [
        a.date,
        weekdayName(a.date),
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

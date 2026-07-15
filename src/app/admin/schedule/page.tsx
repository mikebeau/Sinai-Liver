import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import {
  currentMonth,
  dayNumber,
  weekdayName,
  monthLabel,
  type MonthStr,
} from "@/lib/dates";
import { shiftByKey } from "@/lib/shifts";
import { mergedHolidays } from "@/lib/holidays";
import { MonthNav } from "@/components/MonthNav";
import { ScheduleControls } from "@/components/ScheduleControls";
import { ScheduleEditor, type EditorRow } from "@/components/ScheduleEditor";
import { publishSchedule, unpublishSchedule } from "@/lib/actions";

export default async function AdminSchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  if (!(await isAdmin())) redirect("/admin");
  const { month: monthParam } = await searchParams;
  const month: MonthStr = monthParam ?? currentMonth();

  const repo = getRepo();
  const [monitors, assignments, availability, holidays, monitorMonths, meta] =
    await Promise.all([
      repo.listMonitors(),
      repo.getAssignments(month),
      repo.getAvailability(month),
      repo.listHolidays(),
      repo.listMonitorMonths(month),
      repo.getScheduleMeta(month),
    ]);

  const { set: holidaySet, names: holidayNames } = mergedHolidays(month, holidays);

  // Slot -> monitorId -> preference
  const prefsBySlot = new Map<string, Record<string, "want" | "flexible">>();
  for (const a of availability) {
    const key = `${a.date}|${a.shiftKey}`;
    const rec = prefsBySlot.get(key) ?? {};
    rec[a.monitorId] = a.preference;
    prefsBySlot.set(key, rec);
  }

  const rows: EditorRow[] = assignments
    .map((a) => {
      const shift = shiftByKey(a.shiftKey);
      return {
        assignmentId: a.id,
        date: a.date,
        weekday: weekdayName(a.date),
        dayNum: dayNumber(a.date),
        isHoliday: holidaySet.has(a.date),
        holidayName: holidayNames.get(a.date) ?? null,
        shiftKey: a.shiftKey,
        shiftLabel: shift?.label ?? a.shiftKey,
        shiftTime: shift?.time ?? "",
        primaryId: a.primaryId,
        backupId: a.backupId,
        prefs: prefsBySlot.get(`${a.date}|${a.shiftKey}`) ?? {},
      };
    })
    .sort((x, y) => {
      if (x.date !== y.date) return x.date.localeCompare(y.date);
      return (shiftByKey(x.shiftKey)?.start ?? 0) - (shiftByKey(y.shiftKey)?.start ?? 0);
    });

  const maxByMonitor: Record<string, number> = {};
  for (const m of monitorMonths) maxByMonitor[m.monitorId] = m.maxShifts;

  const hasDraft = assignments.length > 0;
  const unfilled = assignments.filter((a) => !a.primaryId).length;
  const published = meta.status === "published";

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Build schedule</h1>
          <p className="text-sm text-slate-600 mt-1">{monthLabel(month)}</p>
        </div>
        <div className="flex items-center gap-3">
          <span
            className={`badge ${published ? "bg-teal-100 text-teal-800" : "bg-slate-100 text-slate-600"}`}
          >
            {published ? "Published" : "Draft"}
          </span>
          <MonthNav month={month} basePath="/admin/schedule" />
        </div>
      </div>

      <div className="flex flex-wrap gap-3 mb-4 text-sm">
        <Link href="/admin/availability" className="text-teal-700 underline">
          View availability →
        </Link>
        <Link href="/admin/holidays" className="text-teal-700 underline">
          Manage holidays →
        </Link>
        {hasDraft && (
          <a href={`/schedule/export?month=${month}`} className="text-teal-700 underline">
            Export CSV →
          </a>
        )}
      </div>

      <div className="space-y-4">
        <ScheduleControls month={month} hasDraft={hasDraft} />

        {hasDraft && (
          <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-slate-700">
              {unfilled > 0 ? (
                <span className="text-red-600 font-medium">
                  {unfilled} shift{unfilled === 1 ? "" : "s"} still need a primary monitor.
                </span>
              ) : (
                <span className="text-teal-700 font-medium">Every shift has a primary monitor.</span>
              )}
            </div>
            {published ? (
              <form action={unpublishSchedule}>
                <input type="hidden" name="month" value={month} />
                <button className="btn-ghost">Unpublish</button>
              </form>
            ) : (
              <form action={publishSchedule}>
                <input type="hidden" name="month" value={month} />
                <button className="btn-primary">Publish schedule</button>
              </form>
            )}
          </div>
        )}

        {hasDraft ? (
          <ScheduleEditor rows={rows} monitors={monitors} maxByMonitor={maxByMonitor} />
        ) : (
          <div className="card p-8 text-center text-slate-500">
            No draft yet for {monthLabel(month)}. Click{" "}
            <strong>Generate draft</strong> above to build one from everyone&apos;s
            availability.
          </div>
        )}
      </div>
    </div>
  );
}

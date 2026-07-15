import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { currentMonth, type MonthStr } from "@/lib/dates";
import { buildMonthView } from "@/lib/monthview";
import { federalHolidaysForMonth } from "@/lib/holidays";
import { MonthNav } from "@/components/MonthNav";
import { toggleHoliday } from "@/lib/actions";

export default async function HolidaysPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  if (!(await isAdmin())) redirect("/admin");
  const { month: monthParam } = await searchParams;
  const month: MonthStr = monthParam ?? currentMonth();

  const holidays = await getRepo().listHolidays();
  const holidaySet = new Set(holidays);
  const federal = federalHolidaysForMonth(month);
  const days = buildMonthView(month, holidaySet);

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-2">
        <h1 className="text-2xl font-bold text-slate-900">Holidays</h1>
        <MonthNav month={month} basePath="/admin/holidays" />
      </div>
      <p className="text-sm text-slate-600 mb-6">
        Marking a date as a holiday switches it to the weekend schedule (two
        12-hour shifts). Weekends already use that schedule. US federal holidays
        are marked automatically and can&apos;t be removed here.
      </p>

      <div className="card divide-y divide-slate-100">
        {days.map((day) => {
          const isStored = holidaySet.has(day.date);
          const federalName = federal.get(day.date) ?? null;
          return (
            <div key={day.date} className="flex items-center justify-between px-4 py-2.5">
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium text-slate-800 w-24">
                  {day.weekday} {day.dayNum}
                </span>
                {day.isWeekend && (
                  <span className="badge bg-slate-100 text-slate-500">Weekend</span>
                )}
                {federalName ? (
                  <span className="badge bg-purple-100 text-purple-700">{federalName}</span>
                ) : (
                  isStored && <span className="badge bg-purple-100 text-purple-700">Holiday</span>
                )}
              </div>
              {federalName ? (
                <span className="text-xs text-slate-400">Federal holiday · automatic</span>
              ) : (
                <form action={toggleHoliday}>
                  <input type="hidden" name="date" value={day.date} />
                  <input type="hidden" name="on" value={(!isStored).toString()} />
                  <button
                    className={
                      isStored ? "btn-danger py-1 px-3 text-xs" : "btn-ghost py-1 px-3 text-xs"
                    }
                  >
                    {isStored ? "Remove holiday" : "Mark holiday"}
                  </button>
                </form>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

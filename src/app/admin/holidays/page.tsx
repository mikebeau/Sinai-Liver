import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { currentMonth, monthLabel, type MonthStr } from "@/lib/dates";
import { buildMonthView } from "@/lib/monthview";
import { federalHolidaysForMonth } from "@/lib/holidays";
import { MonthNav } from "@/components/MonthNav";
import { PageHeader } from "@/components/PageHeader";
import { HelpTip } from "@/components/HelpTip";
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
      <PageHeader
        eyebrow={`Coordinator · ${monthLabel(month)}`}
        title={
          <span className="flex items-center gap-1">
            Holidays
            <HelpTip label="What marking a holiday does">
              A holiday runs the weekend shape — two 12-hour shifts instead of three
              8-hour ones — and the next morning&apos;s overnight slot disappears,
              because the night shift covers it. Weekends already work this way. US
              federal holidays are automatic.
            </HelpTip>
          </span>
        }
      >
        <MonthNav month={month} basePath="/admin/holidays" />
      </PageHeader>

      <div className="card divide-y divide-slate-100">
        {days.map((day) => {
          const isStored = holidaySet.has(day.date);
          const federalName = federal.get(day.date) ?? null;
          return (
            <div key={day.date} className="flex items-center justify-between px-4 py-2.5">
              <div className="flex items-center gap-3">
                <span className="tabular w-24 text-sm font-medium text-slate-800">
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
                <span className="text-xs text-slate-400">Automatic</span>
              ) : (
                <form action={toggleHoliday}>
                  <input type="hidden" name="date" value={day.date} />
                  <input type="hidden" name="on" value={(!isStored).toString()} />
                  <button
                    className={
                      isStored ? "btn-danger py-1 px-3 text-xs" : "btn-ghost py-1 px-3 text-xs"
                    }
                  >
                    {isStored ? "Remove" : "Mark holiday"}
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

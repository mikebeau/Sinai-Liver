import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { currentMonth, prettyDate, type MonthStr } from "@/lib/dates";
import { buildMonthView } from "@/lib/monthview";
import { MonthNav } from "@/components/MonthNav";
import { setMaxShiftsAdmin } from "@/lib/actions";

export default async function AdminAvailabilityPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  if (!(await isAdmin())) redirect("/admin");
  const { month: monthParam } = await searchParams;
  const month: MonthStr = monthParam ?? currentMonth();

  const repo = getRepo();
  const [monitors, availability, holidays, monitorMonths] = await Promise.all([
    repo.listMonitors(),
    repo.getAvailability(month),
    repo.listHolidays(),
    repo.listMonitorMonths(month),
  ]);

  const nameOf = new Map(monitors.map((m) => [m.id, m.name]));
  const maxOf = new Map(monitorMonths.map((m) => [m.monitorId, m.maxShifts]));
  const days = buildMonthView(month, new Set(holidays));

  // Per-slot coverage
  const slot = new Map<string, { want: string[]; flexible: string[] }>();
  const perMonitor = new Map<string, { want: number; flexible: number }>();
  for (const a of availability) {
    const key = `${a.date}|${a.shiftKey}`;
    const bucket = slot.get(key) ?? { want: [], flexible: [] };
    const name = nameOf.get(a.monitorId) ?? "Unknown";
    if (a.preference === "want") bucket.want.push(name);
    else bucket.flexible.push(name);
    slot.set(key, bucket);

    const pm = perMonitor.get(a.monitorId) ?? { want: 0, flexible: 0 };
    if (a.preference === "want") pm.want++;
    else pm.flexible++;
    perMonitor.set(a.monitorId, pm);
  }

  const respondents = monitors.filter((m) => perMonitor.has(m.id));

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Availability overview</h1>
        <MonthNav month={month} basePath="/admin/availability" />
      </div>

      {/* Monitor summary + max shifts */}
      <section className="card p-4 mb-6">
        <h2 className="font-semibold text-slate-800 mb-3">
          Who&apos;s responded ({respondents.length})
        </h2>
        {respondents.length === 0 ? (
          <p className="text-sm text-slate-500">
            No availability entered for this month yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-4">Monitor</th>
                  <th className="py-2 pr-4">Wants</th>
                  <th className="py-2 pr-4">Flexible</th>
                  <th className="py-2 pr-4">Max shifts</th>
                </tr>
              </thead>
              <tbody>
                {respondents.map((m) => {
                  const pm = perMonitor.get(m.id)!;
                  return (
                    <tr key={m.id} className="border-b border-slate-100">
                      <td className="py-2 pr-4 font-medium text-slate-800">{m.name}</td>
                      <td className="py-2 pr-4">
                        <span className="badge bg-green-100 text-green-800">{pm.want}</span>
                      </td>
                      <td className="py-2 pr-4">
                        <span className="badge bg-amber-100 text-amber-800">{pm.flexible}</span>
                      </td>
                      <td className="py-2 pr-4">
                        <form action={setMaxShiftsAdmin} className="flex items-center gap-2">
                          <input type="hidden" name="month" value={month} />
                          <input type="hidden" name="monitorId" value={m.id} />
                          <input
                            type="number"
                            name="maxShifts"
                            min={0}
                            defaultValue={maxOf.get(m.id) ?? 0}
                            className="input w-20 py-1"
                          />
                          <button className="btn-ghost py-1 px-2 text-xs">Save</button>
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Coverage per slot */}
      <section className="card p-4">
        <h2 className="font-semibold text-slate-800 mb-1">Coverage by shift</h2>
        <p className="text-xs text-slate-500 mb-3">
          <span className="text-green-700 font-medium">Green</span> = wants it,{" "}
          <span className="text-amber-700 font-medium">amber</span> = flexible.
          Red means nobody is available.
        </p>
        <div className="space-y-2">
          {days.map((day) => (
            <div key={day.date} className="grid grid-cols-[5rem_1fr] gap-2 items-start">
              <div className="text-sm font-semibold text-slate-700 pt-1">
                {prettyDate(day.date)}
                {day.isHoliday && (
                  <div className="text-[11px] text-purple-600">{day.holidayName ?? "Holiday"}</div>
                )}
              </div>
              <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${day.shifts.length}, minmax(0, 1fr))` }}>
                {day.shifts.map((shift) => {
                  const bucket = slot.get(`${day.date}|${shift.key}`) ?? { want: [], flexible: [] };
                  const empty = bucket.want.length === 0 && bucket.flexible.length === 0;
                  return (
                    <div
                      key={shift.key}
                      className={`rounded-md border px-2 py-1.5 text-xs ${
                        empty ? "border-red-200 bg-red-50" : "border-slate-200 bg-white"
                      }`}
                    >
                      <div className="font-semibold text-slate-600">{shift.label}</div>
                      {empty ? (
                        <div className="text-red-600">No one available</div>
                      ) : (
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          {bucket.want.map((n) => (
                            <span key={`w-${n}`} className="badge bg-green-100 text-green-800">{n}</span>
                          ))}
                          {bucket.flexible.map((n) => (
                            <span key={`f-${n}`} className="badge bg-amber-100 text-amber-800">{n}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

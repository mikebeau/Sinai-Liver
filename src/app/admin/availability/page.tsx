import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { currentMonth, daysInMonth, prettyDate, type MonthStr } from "@/lib/dates";
import { mergedHolidays } from "@/lib/holidays";
import { allShiftsForDate, roleOfShift } from "@/lib/shifts";
import { MonthNav } from "@/components/MonthNav";
import { setMaxShiftsAdmin } from "@/lib/actions";
import { ROLE_LABELS, ROLES, type Role } from "@/lib/types";

export default async function AdminAvailabilityPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  if (!(await isAdmin())) redirect("/admin");
  const { month: monthParam } = await searchParams;
  const month: MonthStr = monthParam ?? currentMonth();

  const repo = getRepo();
  const [people, availability, holidays, personMonths] = await Promise.all([
    repo.listPeople(),
    repo.getAvailability(month),
    repo.listHolidays(),
    repo.listPersonMonths(month),
  ]);

  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const maxOf = new Map(personMonths.map((m) => [m.personId, m.maxShifts]));
  const holidaySet = mergedHolidays(month, holidays).set;

  // Per-slot coverage, and per-person totals split by which role they marked.
  const slot = new Map<string, { want: string[]; flexible: string[] }>();
  const perPerson = new Map<string, Record<Role, { want: number; flexible: number }>>();
  for (const a of availability) {
    const key = `${a.date}|${a.shiftKey}`;
    const bucket = slot.get(key) ?? { want: [], flexible: [] };
    const name = nameOf.get(a.personId) ?? "Unknown";
    if (a.preference === "want") bucket.want.push(name);
    else bucket.flexible.push(name);
    slot.set(key, bucket);

    const totals = perPerson.get(a.personId) ?? {
      monitor: { want: 0, flexible: 0 },
      perfusionist: { want: 0, flexible: 0 },
    };
    const role = roleOfShift(a.shiftKey);
    if (a.preference === "want") totals[role].want++;
    else totals[role].flexible++;
    perPerson.set(a.personId, totals);
  }

  const active = people.filter((p) => p.active);
  const responded = active.filter((p) => perPerson.has(p.id));
  const waiting = active.filter((p) => !perPerson.has(p.id));
  // Inactive people who answered anyway are still listed, so nothing is hidden.
  const inactiveResponders = people.filter((p) => !p.active && perPerson.has(p.id));

  const days = daysInMonth(month).map((date) => ({
    date,
    isHoliday: holidaySet.has(date),
    shifts: allShiftsForDate(date, holidaySet),
  }));

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Availability overview</h1>
        <MonthNav month={month} basePath="/admin/availability" />
      </div>

      {/* Who has answered, and who still owes you one */}
      <section className="card p-4 mb-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <h2 className="font-semibold text-slate-800">
            Responses: {responded.length} of {active.length} active
          </h2>
          <Link href="/admin/people" className="text-sm text-teal-700 hover:underline">
            Manage people →
          </Link>
        </div>

        {waiting.length > 0 && (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
            <p className="text-sm font-medium text-amber-800">
              Still waiting on {waiting.length}:
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {waiting.map((p) => (
                <span
                  key={p.id}
                  className="badge border border-amber-200 bg-white text-amber-800"
                  title={p.roles.map((r) => ROLE_LABELS[r]).join(", ")}
                >
                  {p.name}
                </span>
              ))}
            </div>
          </div>
        )}

        {active.length === 0 ? (
          <p className="text-sm text-slate-500">
            Nobody is on the rota yet.{" "}
            <Link href="/admin/people" className="text-teal-700 underline">
              Add people
            </Link>{" "}
            to get started.
          </p>
        ) : responded.length === 0 ? (
          <p className="text-sm text-slate-500">No availability entered for this month yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-2 pr-4">Name</th>
                  <th className="py-2 pr-4">Roles</th>
                  <th className="py-2 pr-4">Wants</th>
                  <th className="py-2 pr-4">Flexible</th>
                  <th className="py-2 pr-4">Max shifts</th>
                </tr>
              </thead>
              <tbody>
                {[...responded, ...inactiveResponders].map((p) => {
                  const totals = perPerson.get(p.id)!;
                  const want = totals.monitor.want + totals.perfusionist.want;
                  const flexible = totals.monitor.flexible + totals.perfusionist.flexible;
                  const split =
                    p.roles.length > 1
                      ? ROLES.filter((r) => totals[r].want + totals[r].flexible > 0)
                          .map((r) => `${ROLE_LABELS[r]} ${totals[r].want + totals[r].flexible}`)
                          .join(" · ")
                      : null;
                  return (
                    <tr key={p.id} className="border-b border-slate-100">
                      <td className="py-2 pr-4 font-medium text-slate-800">
                        {p.name}
                        {!p.active && (
                          <span className="badge bg-slate-100 text-slate-500 ml-2">inactive</span>
                        )}
                        {split && <div className="text-xs font-normal text-slate-400">{split}</div>}
                      </td>
                      <td className="py-2 pr-4 text-slate-600">
                        {p.roles.map((r) => ROLE_LABELS[r]).join(", ")}
                      </td>
                      <td className="py-2 pr-4">
                        <span className="badge bg-green-100 text-green-800">{want}</span>
                      </td>
                      <td className="py-2 pr-4">
                        <span className="badge bg-amber-100 text-amber-800">{flexible}</span>
                      </td>
                      <td className="py-2 pr-4">
                        <form action={setMaxShiftsAdmin} className="flex items-center gap-2">
                          <input type="hidden" name="month" value={month} />
                          <input type="hidden" name="personId" value={p.id} />
                          <input
                            type="number"
                            name="maxShifts"
                            min={0}
                            defaultValue={maxOf.get(p.id) ?? 0}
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
          <span className="font-medium text-green-700">Green</span> = wants it,{" "}
          <span className="font-medium text-amber-700">amber</span> = flexible. Red
          means nobody is available. Perfusion shifts are shaded blue.
        </p>
        <div className="space-y-2">
          {days.map((day) => (
            <div key={day.date} className="grid grid-cols-[5rem_1fr] items-start gap-2">
              <div className="pt-1 text-sm font-semibold text-slate-700">
                {prettyDate(day.date)}
                {day.isHoliday && <div className="text-[11px] text-purple-600">Holiday</div>}
              </div>
              <div
                className="grid gap-1.5"
                style={{ gridTemplateColumns: `repeat(${day.shifts.length}, minmax(0, 1fr))` }}
              >
                {day.shifts.map((shift) => {
                  const bucket = slot.get(`${day.date}|${shift.key}`) ?? {
                    want: [],
                    flexible: [],
                  };
                  const empty = bucket.want.length === 0 && bucket.flexible.length === 0;
                  const perfusion = shift.role === "perfusionist";
                  return (
                    <div
                      key={shift.key}
                      className={`rounded-md border px-2 py-1.5 text-xs ${
                        empty
                          ? "border-red-200 bg-red-50"
                          : perfusion
                            ? "border-sky-200 bg-sky-50"
                            : "border-slate-200 bg-white"
                      }`}
                    >
                      <div
                        className={`font-semibold ${perfusion ? "text-sky-700" : "text-slate-600"}`}
                      >
                        {shift.label}
                      </div>
                      {empty ? (
                        <div className="text-red-600">No one available</div>
                      ) : (
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          {bucket.want.map((n) => (
                            <span key={`w-${n}`} className="badge bg-green-100 text-green-800">
                              {n}
                            </span>
                          ))}
                          {bucket.flexible.map((n) => (
                            <span key={`f-${n}`} className="badge bg-amber-100 text-amber-800">
                              {n}
                            </span>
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

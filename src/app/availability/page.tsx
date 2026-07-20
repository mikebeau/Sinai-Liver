import Link from "next/link";
import { redirect } from "next/navigation";
import { getPersonSession } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { currentMonth, monthLabel, type MonthStr } from "@/lib/dates";
import { buildMonthView } from "@/lib/monthview";
import { roleOfShift } from "@/lib/shifts";
import { MonthNav } from "@/components/MonthNav";
import { AvailabilityGrid } from "@/components/AvailabilityGrid";
import { ImportRequestPanel } from "@/components/ImportRequestPanel";
import { ROLE_LABELS, isRole, type Preference, type Role } from "@/lib/types";

export default async function AvailabilityPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; role?: string }>;
}) {
  const session = await getPersonSession();
  if (!session) redirect("/");

  const { month: monthParam, role: roleParam } = await searchParams;
  const month: MonthStr = monthParam ?? currentMonth();

  const repo = getRepo();
  const [holidayList, entries, personMonth, meta, person] = await Promise.all([
    repo.listHolidays(),
    repo.getPersonAvailability(month, session.id),
    repo.getPersonMonth(month, session.id),
    repo.getScheduleMeta(month),
    repo.getPerson(session.id),
  ]);

  // Roles come from the database rather than the cookie, so a change the
  // coordinator makes takes effect the next time the page loads.
  const roles: Role[] = person?.roles?.length ? person.roles : ["monitor"];
  const role: Role = roleParam && isRole(roleParam) && roles.includes(roleParam)
    ? roleParam
    : roles[0];

  const days = buildMonthView(month, new Set(holidayList), role);
  const initialCells: Record<string, Preference> = {};
  for (const e of entries) {
    if (roleOfShift(e.shiftKey) === role) initialCells[`${e.date}|${e.shiftKey}`] = e.preference;
  }

  const inactive = person && !person.active;

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My availability</h1>
          <p className="text-slate-600 text-sm mt-1">
            {session.name} · {monthLabel(month)}
          </p>
        </div>
        <MonthNav month={month} basePath="/availability" />
      </div>

      {inactive && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          You&apos;re marked <strong>inactive</strong>, so you won&apos;t be scheduled
          next month. You can still enter availability — ask the coordinator to
          switch you back on when you&apos;re ready to work again.
        </div>
      )}

      {meta.status === "published" && (
        <div className="mb-4 rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-800">
          The schedule for {monthLabel(month)}{" "}has been published. You can still
          edit availability, but ask the coordinator to re-generate if changes
          are needed.{" "}
          <Link href="/schedule" className="underline font-medium">
            View schedule →
          </Link>
        </div>
      )}

      {roles.length > 1 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-600">I&apos;m entering shifts as:</span>
          {roles.map((r) => (
            <Link
              key={r}
              href={`/availability?month=${month}&role=${r}`}
              className={`rounded-lg border px-3 py-1.5 text-sm ${
                r === role
                  ? "border-teal-500 bg-teal-50 font-medium text-teal-800"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {ROLE_LABELS[r]}
            </Link>
          ))}
          <span className="text-xs text-slate-500">
            Each role is saved separately.
          </span>
        </div>
      )}

      {role === "monitor" && (
        <div className="mb-4">
          <ImportRequestPanel month={month} />
        </div>
      )}

      <AvailabilityGrid
        month={month}
        role={role}
        days={days}
        initialCells={initialCells}
        initialMax={personMonth?.maxShifts ?? 0}
      />
    </div>
  );
}

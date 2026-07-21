import Link from "next/link";
import { redirect } from "next/navigation";
import { getPersonSession } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { currentMonth, monthLabel, type MonthStr } from "@/lib/dates";
import { buildMonthView } from "@/lib/monthview";
import { roleOfShift } from "@/lib/shifts";
import { MonthNav } from "@/components/MonthNav";
import { PageHeader } from "@/components/PageHeader";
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
  const role: Role =
    roleParam && isRole(roleParam) && roles.includes(roleParam) ? roleParam : roles[0];

  const days = buildMonthView(month, new Set(holidayList), role);
  const initialCells: Record<string, Preference> = {};
  for (const e of entries) {
    if (roleOfShift(e.shiftKey) === role) initialCells[`${e.date}|${e.shiftKey}`] = e.preference;
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <PageHeader
        eyebrow={monthLabel(month)}
        title="My availability"
        status={
          <>
            <span className="text-slate-500">{session.name}</span>
            {person && !person.active && (
              <span className="badge bg-amber-100 text-amber-800">Inactive</span>
            )}
            {meta.status === "published" && (
              <Link href={`/schedule?month=${month}`} className="text-teal-700 hover:underline">
                Schedule published →
              </Link>
            )}
          </>
        }
      >
        <MonthNav month={month} basePath="/availability" />
      </PageHeader>

      {roles.length > 1 && (
        <div className="mb-4 inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
          {roles.map((r) => (
            <Link
              key={r}
              href={`/availability?month=${month}&role=${r}`}
              aria-current={r === role ? "page" : undefined}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                r === role ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              {ROLE_LABELS[r]}
            </Link>
          ))}
        </div>
      )}

      <AvailabilityGrid
        month={month}
        role={role}
        days={days}
        initialCells={initialCells}
        initialMax={personMonth?.maxShifts ?? 0}
        importPanel={role === "monitor" ? <ImportRequestPanel month={month} /> : null}
      />
    </div>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { getMonitorSession } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { currentMonth, monthLabel, type MonthStr } from "@/lib/dates";
import { buildMonthView } from "@/lib/monthview";
import { MonthNav } from "@/components/MonthNav";
import { AvailabilityGrid } from "@/components/AvailabilityGrid";
import type { Preference } from "@/lib/types";

export default async function AvailabilityPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const session = await getMonitorSession();
  if (!session) redirect("/");

  const { month: monthParam } = await searchParams;
  const month: MonthStr = monthParam ?? currentMonth();

  const repo = getRepo();
  const [holidayList, entries, monitorMonth, meta] = await Promise.all([
    repo.listHolidays(),
    repo.getMonitorAvailability(month, session.id),
    repo.getMonitorMonth(month, session.id),
    repo.getScheduleMeta(month),
  ]);

  const days = buildMonthView(month, new Set(holidayList));
  const initialCells: Record<string, Preference> = {};
  for (const e of entries) initialCells[`${e.date}|${e.shiftKey}`] = e.preference;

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

      <AvailabilityGrid
        month={month}
        days={days}
        initialCells={initialCells}
        initialMax={monitorMonth?.maxShifts ?? 0}
      />
    </div>
  );
}

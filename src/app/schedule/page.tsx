import Link from "next/link";
import { getPersonSession } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import {
  currentMonth,
  dayNumber,
  isWeekend,
  prettyDate,
  weekdayName,
  monthLabel,
  type MonthStr,
} from "@/lib/dates";
import { roleOfShift, shiftByKey } from "@/lib/shifts";
import { mergedHolidays } from "@/lib/holidays";
import { MonthNav } from "@/components/MonthNav";
import { MonthCalendar } from "@/components/MonthCalendar";
import { PrintButton } from "@/components/PrintButton";
import { SwapPanel, type MyShift, type OpenSwap } from "@/components/SwapPanel";
import type { Assignment } from "@/lib/types";

export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const session = await getPersonSession();
  const { month: monthParam } = await searchParams;
  const month: MonthStr = monthParam ?? currentMonth();

  const repo = getRepo();
  const [assignments, people, holidays, meta, swaps] = await Promise.all([
    repo.getAssignments(month),
    repo.listPeople(),
    repo.listHolidays(),
    repo.getScheduleMeta(month),
    repo.listSwaps(month),
  ]);

  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const hasPerfusionists = assignments.some((a) => roleOfShift(a.shiftKey) === "perfusionist");
  const { set: holidaySet, names: holidayNames } = mergedHolidays(month, holidays);
  const published = meta.status === "published";

  const sorted = [...assignments].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return (shiftByKey(a.shiftKey)?.start ?? 0) - (shiftByKey(b.shiftKey)?.start ?? 0);
  });

  // Group by day for display
  const byDay: { date: string; items: Assignment[] }[] = [];
  for (const a of sorted) {
    let g = byDay[byDay.length - 1];
    if (!g || g.date !== a.date) {
      g = { date: a.date, items: [] };
      byDay.push(g);
    }
    g.items.push(a);
  }

  const assignmentById = new Map(assignments.map((a) => [a.id, a]));

  // Day cells for the on-screen month overview.
  const calendarDays = byDay.map((g) => ({
    date: g.date,
    dayNum: dayNumber(g.date),
    isHoliday: holidaySet.has(g.date),
    holidayName: holidayNames.get(g.date) ?? null,
    usesWeekendSchedule: holidaySet.has(g.date) || isWeekend(g.date),
    items: g.items,
  }));

  // Swap data for signed-in monitor
  const myShifts: MyShift[] = [];
  if (session) {
    for (const a of sorted) {
      if (a.primaryId === session.id) {
        myShifts.push(shiftToMy(a, "primary"));
      }
      if (a.backupId === session.id) {
        myShifts.push(shiftToMy(a, "backup"));
      }
    }
  }

  const openSwaps: OpenSwap[] = swaps
    .filter((s) => s.status === "open")
    .map((s) => {
      const a = assignmentById.get(s.assignmentId);
      return {
        swapId: s.id,
        assignmentId: s.assignmentId,
        dateLabel: a ? prettyDate(a.date) : "",
        shiftLabel: a ? shiftByKey(a.shiftKey)?.label ?? a.shiftKey : "",
        shiftTime: a ? shiftByKey(a.shiftKey)?.time ?? "" : "",
        role: s.role,
        fromId: s.fromId,
        fromName: nameOf.get(s.fromId) ?? "Someone",
        note: s.note,
      };
    });

  function shiftToMy(a: Assignment, role: "primary" | "backup"): MyShift {
    return {
      assignmentId: a.id,
      role,
      dateLabel: prettyDate(a.date),
      shiftLabel: shiftByKey(a.shiftKey)?.label ?? a.shiftKey,
      shiftTime: shiftByKey(a.shiftKey)?.time ?? "",
    };
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6 no-print">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Master schedule</h1>
          <p className="text-sm text-slate-600 mt-1">{monthLabel(month)}</p>
        </div>
        <MonthNav month={month} basePath="/schedule" />
      </div>

      {!published ? (
        <div className="card p-8 text-center text-slate-500">
          The schedule for {monthLabel(month)}{" "}hasn&apos;t been published yet.
          <div className="mt-2 text-sm">
            Meanwhile, you can{" "}
            <Link href={`/availability?month=${month}`} className="text-teal-700 underline">
              enter your availability
            </Link>
            .
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-3 mb-4 no-print text-sm">
            <a href={`/schedule/export?month=${month}`} className="btn-ghost py-1.5">
              Download CSV
            </a>
            <PrintButton />
            {hasPerfusionists && (
              <span className="inline-flex items-center gap-1.5 py-1.5 text-slate-500">
                <span className="h-3 w-3 rounded-sm border border-sky-300 bg-sky-50" />
                Perfusion shifts
              </span>
            )}
          </div>

          {/* On-screen month overview */}
          <div className="card p-2 sm:p-4 mb-8 no-print">
            <MonthCalendar
              days={calendarDays}
              renderCell={(day) =>
                day.items.map((a) => {
                  const shift = shiftByKey(a.shiftKey);
                  const perfusion = roleOfShift(a.shiftKey) === "perfusionist";
                  const open = !a.primaryId;
                  const mineP = session && a.primaryId === session.id;
                  const mineB = session && a.backupId === session.id;
                  return (
                    <div
                      key={a.id}
                      className={`rounded-md border px-1.5 py-1 text-[11px] leading-tight ${
                        open
                          ? "border-red-300 bg-red-50"
                          : perfusion
                            ? "border-sky-200 bg-sky-50"
                            : "border-slate-200 bg-white"
                      }`}
                    >
                      <div
                        className={`font-semibold ${perfusion ? "text-sky-700" : "text-slate-500"}`}
                      >
                        {shift?.label}
                      </div>
                      <div
                        className={
                          open
                            ? "font-medium text-red-600"
                            : mineP
                              ? "font-semibold text-teal-700"
                              : "text-slate-800"
                        }
                      >
                        {a.primaryId ? nameOf.get(a.primaryId) ?? "Unknown" : "— open —"}
                      </div>
                      {a.backupId && (
                        <div className={`truncate ${mineB ? "font-medium text-teal-700" : "text-slate-400"}`}>
                          bk: {nameOf.get(a.backupId) ?? "Unknown"}
                        </div>
                      )}
                    </div>
                  );
                })
              }
            />
          </div>

          {/* Print/CSV table */}
          <div className="card overflow-hidden mb-8 hidden print:block">
            <div className="hidden print:block px-4 py-3 border-b border-slate-200">
              <h2 className="text-lg font-bold">Liver Monitoring — {monthLabel(month)}</h2>
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 text-left text-slate-500">
                  <th className="py-2 px-3 font-medium">Date</th>
                  <th className="py-2 px-3 font-medium">Shift</th>
                  <th className="py-2 px-3 font-medium">Primary</th>
                  <th className="py-2 px-3 font-medium">Backup</th>
                </tr>
              </thead>
              <tbody>
                {byDay.map((g) =>
                  g.items.map((a, idx) => {
                    const shift = shiftByKey(a.shiftKey);
                    const mineP = session && a.primaryId === session.id;
                    const mineB = session && a.backupId === session.id;
                    return (
                      <tr
                        key={a.id}
                        className={`border-t border-slate-100 ${
                          holidaySet.has(a.date) ? "bg-purple-50/40" : ""
                        }`}
                      >
                        <td className="py-2 px-3 whitespace-nowrap text-slate-700">
                          {idx === 0 ? (
                            <span className="font-medium">
                              {weekdayName(a.date)} {dayNumber(a.date)}
                              {holidaySet.has(a.date) && (
                                <span className="badge bg-purple-100 text-purple-700 ml-1">Hol</span>
                              )}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2 px-3 text-slate-600">
                          {shift?.label}{" "}
                          <span className="text-slate-400 text-xs">{shift?.time}</span>
                        </td>
                        <td className={`py-2 px-3 ${mineP ? "font-semibold text-teal-700" : "text-slate-800"}`}>
                          {a.primaryId ? nameOf.get(a.primaryId) : <span className="text-red-500">— open —</span>}
                        </td>
                        <td className={`py-2 px-3 ${mineB ? "font-semibold text-teal-700" : "text-slate-500"}`}>
                          {a.backupId ? nameOf.get(a.backupId) : <span className="text-slate-300">—</span>}
                        </td>

                      </tr>
                    );
                  }),
                )}
              </tbody>
            </table>
          </div>

          <div className="no-print">
            <h2 className="text-lg font-semibold text-slate-800 mb-3">Swap or give away a shift</h2>
            <SwapPanel
              month={month}
              sessionId={session?.id ?? null}
              myShifts={myShifts}
              openSwaps={openSwaps}
            />
          </div>
        </>
      )}
    </div>
  );
}

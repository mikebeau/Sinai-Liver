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
  shiftMonth,
  type MonthStr,
} from "@/lib/dates";
import { chipLabel, roleOfShift, shiftByKey } from "@/lib/shifts";
import { mergedHolidays } from "@/lib/holidays";
import { checkSwapAcceptance } from "@/lib/swapRules";
import { MonthNav } from "@/components/MonthNav";
import { PageHeader } from "@/components/PageHeader";
import { HelpTip } from "@/components/HelpTip";
import { RoleLegend } from "@/components/RoleLegend";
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
  const [assignments, people, holidays, meta, swaps, prevMonth, nextMonth] = await Promise.all([
    repo.getAssignments(month),
    repo.listPeople(),
    repo.listHolidays(),
    repo.getScheduleMeta(month),
    repo.listSwaps(month),
    // Neighbouring months so an overlap warning can see a night shift that
    // started on the last day of the month before.
    repo.getAssignments(shiftMonth(month, -1)),
    repo.getAssignments(shiftMonth(month, 1)),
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

  // Eligibility is worked out here with the same function the server action
  // enforces, so what the page greys out matches what a click would refuse.
  const me = session ? people.find((p) => p.id === session.id) ?? null : null;
  const allAssignments = [...assignments, ...prevMonth, ...nextMonth];

  const openSwaps: OpenSwap[] = swaps
    .filter((s) => s.status === "open")
    .map((s) => {
      const a = assignmentById.get(s.assignmentId);
      const check =
        me && a
          ? checkSwapAcceptance({
              acceptor: me,
              assignment: a,
              role: s.role,
              otherAssignments: allAssignments,
            })
          : { blocks: [], warnings: [] };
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
        blockedReason: check.blocks[0] ?? null,
        warnings: check.warnings,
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
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="no-print">
        <PageHeader eyebrow={monthLabel(month)} title="Master schedule">
          <MonthNav month={month} basePath="/schedule" />
        </PageHeader>
      </div>

      {!published ? (
        <div className="card px-6 py-12 text-center">
          <p className="text-sm text-slate-500">Not published yet.</p>
          <Link
            href={`/availability?month=${month}`}
            className="btn-primary mt-4"
          >
            Enter your availability
          </Link>
        </div>
      ) : (
        <>
          <div className="no-print mb-4 flex flex-wrap items-center gap-2 text-sm">
            <a href={`/schedule/export?month=${month}`} className="btn-ghost py-1.5">
              CSV
            </a>
            <PrintButton />
            <RoleLegend showPerfusion={hasPerfusionists} showToday />
          </div>

          {/* On-screen month overview */}
          <div className="card no-print mb-8 p-2 sm:p-3">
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
                      className={`chip ${
                        open ? "chip-open" : perfusion ? "chip-perfusion" : "chip-monitor"
                      }`}
                      title={`${shift?.label} · ${shift?.time}`}
                    >
                      <span className="chip-label">{chipLabel(shift)}</span>
                      <span
                        className={`truncate ${
                          open
                            ? "font-medium text-red-600"
                            : mineP
                              ? "font-semibold text-teal-700"
                              : "text-slate-800"
                        }`}
                      >
                        {a.primaryId ? nameOf.get(a.primaryId) ?? "Unknown" : "open"}
                      </span>
                      {a.backupId && (
                        <span
                          className={`truncate text-[10px] ${
                            mineB ? "font-medium text-teal-700" : "text-slate-400"
                          }`}
                        >
                          {nameOf.get(a.backupId) ?? "Unknown"}
                        </span>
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
            <h2 className="mb-3 flex items-center gap-1 text-base font-semibold text-slate-800">
              Swaps
              <HelpTip>
                Offer one of your shifts to the team, or pick up one someone else
                has offered. Accepting immediately reassigns the shift to you.
              </HelpTip>
            </h2>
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

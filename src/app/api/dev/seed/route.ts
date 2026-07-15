import { NextResponse } from "next/server";
import { getRepo } from "@/lib/db";
import { daysInMonth, currentMonth, type MonthStr } from "@/lib/dates";
import { shiftsForDate } from "@/lib/shifts";
import { mergedHolidays } from "@/lib/holidays";
import { generateSchedule } from "@/lib/scheduler";
import type { Preference } from "@/lib/types";

// Dev-only helper: seeds demo monitors with availability and generates a draft
// so the calendars can be evaluated with real data. Guarded off in production.
// Call: GET/POST /api/dev/seed?month=2026-07

const DEMO_MONITORS = [
  "Alex Rivera",
  "Sam Chen",
  "Jordan Lee",
  "Priya Patel",
  "Marcus Johnson",
  "Dana Kim",
];
const MAX_SHIFTS = 15;

async function seed(req: Request) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Seeding is disabled in production" }, { status: 403 });
  }

  const month = (new URL(req.url).searchParams.get("month") ?? currentMonth()) as MonthStr;
  const repo = getRepo();
  const { set: holidaySet } = mergedHolidays(month, await repo.listHolidays());
  const days = daysInMonth(month);

  for (let i = 0; i < DEMO_MONITORS.length; i++) {
    const monitor = await repo.getOrCreateMonitor(DEMO_MONITORS[i]);
    const entries: { date: string; shiftKey: string; preference: Preference }[] = [];
    for (let di = 0; di < days.length; di++) {
      const date = days[di];
      const shifts = shiftsForDate(date, holidaySet);
      for (let si = 0; si < shifts.length; si++) {
        // Deterministic ~60% availability so seeding is reproducible.
        const h = (i * 31 + (di + 1) * 7 + si * 13) % 10;
        if (h < 6) {
          entries.push({ date, shiftKey: shifts[si].key, preference: h < 3 ? "want" : "flexible" });
        }
      }
    }
    await repo.ensureMonitor(monitor.id, monitor.name);
    await repo.saveMonitorAvailability(month, monitor.id, entries);
    await repo.setMaxShifts(month, monitor.id, MAX_SHIFTS);
  }

  const [availability, monitorMonths] = await Promise.all([
    repo.getAvailability(month),
    repo.listMonitorMonths(month),
  ]);
  const maxByMonitor = new Map(monitorMonths.map((m) => [m.monitorId, m.maxShifts]));
  const { assignments, stats } = generateSchedule({
    month,
    holidays: holidaySet,
    availability,
    maxByMonitor,
    assignBackups: true,
  });
  await repo.replaceAssignments(month, assignments);
  await repo.setScheduleStatus(month, "draft");

  return NextResponse.json({
    ok: true,
    month,
    monitorsSeeded: DEMO_MONITORS.length,
    totalSlots: stats.totalSlots,
    filledPrimary: stats.filledPrimary,
    filledBackup: stats.filledBackup,
    unfilled: stats.unfilled.length,
  });
}

export const GET = seed;
export const POST = seed;

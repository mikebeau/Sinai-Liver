import { NextResponse } from "next/server";
import { getRepo } from "@/lib/db";
import { daysInMonth, currentMonth, type MonthStr } from "@/lib/dates";
import { shiftsForDate } from "@/lib/shifts";
import { mergedHolidays } from "@/lib/holidays";
import { generateSchedule } from "@/lib/scheduler";
import type { Preference, Role } from "@/lib/types";

// Dev-only helper: seeds demo people (both roles) with availability and
// generates a draft so the calendars can be evaluated with real data. Guarded
// off in production. Call: GET/POST /api/dev/seed?month=2026-07

const DEMO_PEOPLE: { name: string; roles: Role[] }[] = [
  { name: "Alex Rivera", roles: ["monitor"] },
  { name: "Sam Chen", roles: ["monitor"] },
  { name: "Jordan Lee", roles: ["monitor"] },
  { name: "Priya Patel", roles: ["monitor"] },
  { name: "Marcus Johnson", roles: ["monitor", "perfusionist"] },
  { name: "Dana Kim", roles: ["perfusionist"] },
  { name: "Robin Osei", roles: ["perfusionist"] },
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

  for (let i = 0; i < DEMO_PEOPLE.length; i++) {
    const demo = DEMO_PEOPLE[i];
    const person = await repo.getOrCreatePerson(demo.name, demo.roles);
    const entries: { date: string; shiftKey: string; preference: Preference }[] = [];
    for (let di = 0; di < days.length; di++) {
      const date = days[di];
      const shifts = demo.roles.flatMap((role) => shiftsForDate(date, holidaySet, role));
      for (let si = 0; si < shifts.length; si++) {
        // Deterministic ~60% availability so seeding is reproducible.
        const h = (i * 31 + (di + 1) * 7 + si * 13) % 10;
        if (h < 6) {
          entries.push({ date, shiftKey: shifts[si].key, preference: h < 3 ? "want" : "flexible" });
        }
      }
    }
    await repo.ensurePerson(person.id, person.name, demo.roles);
    await repo.savePersonAvailability(month, person.id, entries);
    await repo.setMaxShifts(month, person.id, MAX_SHIFTS);
  }

  const [availability, personMonths, people] = await Promise.all([
    repo.getAvailability(month),
    repo.listPersonMonths(month),
    repo.listPeople(),
  ]);
  const maxByPerson = new Map(personMonths.map((m) => [m.personId, m.maxShifts]));
  const { assignments, stats } = generateSchedule({
    month,
    holidays: holidaySet,
    availability,
    maxByPerson,
    assignBackups: true,
    eligible: new Set(people.filter((p) => p.active).map((p) => p.id)),
  });
  await repo.replaceAssignments(month, assignments);
  // The schedule page hides everything until a month is published, so seeding
  // as a draft leaves nothing to look at. `?publish=1` makes the seeded month
  // visible the way the team would see it.
  const publish = new URL(req.url).searchParams.get("publish") === "1";
  await repo.setScheduleStatus(month, publish ? "published" : "draft");

  return NextResponse.json({
    ok: true,
    month,
    published: publish,
    peopleSeeded: DEMO_PEOPLE.length,
    totalSlots: stats.totalSlots,
    filledPrimary: stats.filledPrimary,
    filledBackup: stats.filledBackup,
    unfilled: stats.unfilled.length,
  });
}

export const GET = seed;
export const POST = seed;

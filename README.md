# Liver Monitoring Scheduler

A simple, when2meet-style scheduler for a liver monitoring team. Monitors and
perfusionists sign in with just their name, paint the shifts they're available
for on a month calendar, and a coordinator builds and publishes a fair monthly
master schedule covering both roles.

Replaces the "email around an Excel sheet and merge it by hand" workflow.

## Features

- **Name-only sign-in** — no passwords. Pick your name from the roster, or say
  you're new and choose whether you work as a **monitor**, a **perfusionist**,
  or both. Each role gets its own grid.
- **Month-calendar availability** — a Monday-first calendar where you paint each
  shift box **Want** (green, first choice), **Flexible** (amber, could do), or
  leave it **Unavailable** (red). Click-and-drag to paint; click again with the
  same brush to unselect. Set a **max shifts per month**.
- **Correct shift structure** — monitors work three 8-hour shifts on weekdays
  (12–8, 8–4, 4–12) and two 12-hour shifts at weekends and holidays (8am–8pm,
  8pm–8am). The overnight slot is dropped whenever the previous day's 12-hour
  night shift already covers that morning, so Saturday has three slots while
  Sunday and the day after a holiday have two — exactly like the team's own
  spreadsheets. Perfusionists run day and night 12-hour shifts every day.
- **People and availability tracking** — the coordinator adds people, sets their
  roles, and switches them active or inactive as they rotate on and off. The
  availability page shows at a glance who has answered for a month and who is
  still outstanding; inactive people drop out of scheduling and the chase-up list.
- **Automatic federal holidays** — all US federal holidays are marked and named
  automatically and switch to the weekend shift structure; coordinators can add
  custom holidays too.
- **Fair auto-scheduler** — one click builds a draft covering monitors *and*
  perfusionists that respects everyone's preferences and max, prefers "want" over
  "flexible", keeps people to one shift a day, and **spreads each person's shifts
  onto non-consecutive days** when possible. Fills scarcest shifts first so
  hard-to-cover slots aren't stranded.
- **Month-overview editing** — the coordinator sees the whole month at a glance;
  click any day to reassign primary/backup, with live workload totals and
  double-booking warnings.
- **Backups** — optionally assign a second person per shift who can step in.
- **Publish & share** — publish a month, then everyone can view it as a
  calendar, print it, or download it as CSV. Today is always highlighted.
- **Swaps** — give away or pick up a shift in a couple of taps.
- **Excel import** — upload the team's existing spreadsheets instead of retyping
  them. A monitor can drop in their filled-in monthly request form (red =
  unavailable, green = preferred) and have their grid filled in; the coordinator
  can import a completed schedule workbook, month by month, creating monitors and
  perfusionists as it goes. Every import previews what it will change first.

## Tech

- Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS 4
- Supabase (Postgres) for storage in production
- An in-memory fallback so it runs locally with **zero setup** (demo mode)

## Quick start

```bash
npm install
npm run dev        # http://localhost:3000  (runs in demo mode)
```

The admin password in demo mode is `changeme`.

**Seed demo data (local only):** with the dev server running, open
<http://localhost:3000/api/dev/seed> to create a handful of demo monitors,
availability, and a generated draft for the current month. (Disabled in
production.)

To connect a real database and deploy for your team, follow **[SETUP.md](./SETUP.md)**.

For how the code is organized and how it works internally, see
**[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)**.

## Project layout

```
src/
  app/
    page.tsx                 # name sign-in / landing
    availability/            # paint-your-shifts month calendar
    schedule/                # published master schedule + CSV export + swaps
    admin/                   # coordinator area (login-gated)
      schedule/              #   generate, edit (month overview), backups, publish
      availability/          #   who's available per shift + set max shifts
      holidays/              #   manage custom holidays (federal ones are automatic)
      people/                #   add people, set roles, active/inactive
      import/                #   upload a completed schedule or a request form
    api/import/              # Excel upload endpoints (preview + apply)
    api/dev/seed/            # dev-only demo-data seeder (off in production)
  components/
    MonthCalendar.tsx        # shared Monday-first calendar shell (all tools)
    AvailabilityGrid.tsx     # the paintable availability calendar
    ImportSchedulePanel.tsx  # coordinator's schedule-workbook upload
    ImportRequestPanel.tsx   # request-form upload (monitor + coordinator)
    ScheduleEditor.tsx       # coordinator's month-overview editor
    ...                      # SwapPanel, MonthNav, headers, buttons, etc.
  lib/
    shifts.ts                # shift definitions per role and per day shape
    dates.ts                 # timezone-safe date helpers
    holidays.ts              # US federal holiday computation + merge
    monthview.ts             # builds the per-day calendar structure
    scheduler.ts             # the auto-scheduling algorithm
    actions.ts               # server actions (sign-in, save, generate, …)
    auth.ts                  # monitor + admin session cookies
    excel/                   # .xlsx parsers for the two team spreadsheets
    import.ts                # preview/apply logic for both imports
    db/                      # repository interface + Supabase & memory impls
docs/ARCHITECTURE.md         # how it's organized and how it works
supabase/schema.sql          # database schema to run in Supabase
supabase/migrate-to-people.sql # upgrade an older database to roles
scripts/test-scheduler.ts    # correctness checks for the scheduler
scripts/inspect-excel.ts     # dump what the Excel parsers see (no DB writes)
scripts/import-schedule.ts   # import a schedule workbook from the terminal
```

## Testing the scheduler

```bash
npx tsx scripts/test-scheduler.ts
```

Verifies the auto-scheduler never double-books anyone, respects max shifts,
keeps each role to its own shifts, skips inactive people, and produces the right
shift structure for weekdays, weekends, and holidays.

```bash
npx tsx scripts/test-flow.ts
```

Walks the whole data flow against the in-memory store: sign-in, dual roles,
per-role availability saves, generation, manual edits, publishing, and swaps.

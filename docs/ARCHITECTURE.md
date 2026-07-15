# Architecture

How the Liver Monitoring Scheduler is organized and how the pieces fit together.
Read this before making non-trivial changes.

## Big picture

It's a single **Next.js 16 App Router** application. There is no separate
backend — the "server" is Next.js server components and **server actions**. Data
lives behind a small **repository interface** with two interchangeable
implementations:

- **in-memory** (default) — zero-setup demo mode; data resets on restart.
- **Supabase/Postgres** — used automatically when the Supabase env vars are set.

```
Browser ──▶ Server Components (read)  ──▶ Repo ──▶ (memory | Supabase)
        ──▶ Server Actions   (write) ──▶ Repo ──▶ (memory | Supabase)
```

Everything renders on the server on demand; there is no client-side data
fetching and no API layer for the app itself (the one `/api/dev/seed` route is a
local-only convenience, disabled in production).

## Access gate (`src/proxy.ts`)

When `SITE_PASSWORD` is set, `src/proxy.ts` (Next 16's proxy convention, formerly
`middleware`) gates **every** route: without a valid `lm_site` cookie it redirects
to `/gate`, where the shared team password is entered. The cookie token is
`sha256("liver-site:" + SITE_PASSWORD)`, computed identically in the proxy (Web
Crypto, edge) and in `auth.ts` (`node:crypto`, in the `enterSite` action) — keep
those in sync. When `SITE_PASSWORD` is unset (local/demo), the gate is off. This
is what keeps the deployed site off the public internet.

## Two identities, cookie-based (`src/lib/auth.ts`)

Behind the site gate there are no real accounts. Identity is two cookies:

- **Monitor session** (`lm_monitor`) — set when someone types their name.
  Holds `{ id, name }`. No per-person password by design.
- **Admin** (`lm_admin`) — set after the coordinator enters `ADMIN_PASSWORD`
  (default `changeme`). Holds a SHA-256 token compared on each request.

Pages call `getMonitorSession()` / `isAdmin()` and `redirect()` when access is
missing. Because monitor ids live in a long-lived cookie, availability writes
call `repo.ensureMonitor(id, name)` first so the monitor record always exists
(guards against demo restarts orphaning data).

## The data layer (`src/lib/db/`)

- `repo.ts` — the **`Repo` interface**: the complete data-access surface
  (monitors, holidays, availability, per-month max shifts, assignments, schedule
  status, swaps). This is the contract; both stores implement it exactly.
- `memory.ts` — an in-memory implementation using `Map`s/arrays. Process-global,
  so it resets on restart. Used when Supabase env vars are absent.
- `supabase.ts` — the Postgres implementation via `@supabase/supabase-js`, using
  the **service-role key on the server only**.
- `index.ts` — `getRepo()` picks the implementation based on env vars.

**To change what data is stored, edit `repo.ts` first**, then update both
implementations and `supabase/schema.sql`. Keeping the two stores in sync is the
one rule that matters here.

### Entities (see `src/lib/types.ts` and `supabase/schema.sql`)

| Entity          | Meaning                                                        |
| --------------- | ------------------------------------------------------------- |
| `monitors`      | A person (id + name).                                          |
| `holidays`      | Admin-added custom holiday dates (federal ones are computed).  |
| `availability`  | One row per (monitor, date, shift) they marked want/flexible.  |
| `monitor_months`| A monitor's max shifts for a given month.                      |
| `assignments`   | One row per (date, shift) slot with primary/backup monitor.    |
| `schedule_meta` | Per-month status: `draft` or `published`.                     |
| `swaps`         | Give-away / pick-up requests against an assignment.            |

## Dates, shifts, and holidays

- `dates.ts` — everything uses `YYYY-MM-DD` (date) and `YYYY-MM` (month) strings
  and constructs `Date`s from explicit y/m/d to **avoid timezone bugs**. Don't
  introduce `new Date("2026-07-04")`-style parsing.
- `shifts.ts` — shift templates. Weekdays = 3 shifts, weekends/holidays = 2.
  `shiftsForDate(date, holidaySet)` returns the right set for a date.
- `holidays.ts` — computes **US federal holidays** for a year/month (with names)
  and `mergedHolidays(month, storedDates)` unions them with admin-added
  holidays. Every place that needs a holiday set uses this, so federal holidays
  are honored automatically in views *and* in the scheduler.
- `monthview.ts` — `buildMonthView(month, holidays)` precomputes a `DayView[]`
  (day number, weekday, weekend/holiday flags, holiday name, the day's shifts)
  so components don't do date math.

## The scheduler (`src/lib/scheduler.ts`)

A pure function, `generateSchedule(input) → { assignments, stats }`. No I/O — the
caller loads availability/holidays/maxes and persists the result. It's a **fast
greedy heuristic**:

1. Build every slot for the month (day × shift).
2. Index candidates per slot from availability.
3. Process slots **scarcest-first** (fewest candidates) so hard slots get first
   pick.
4. For each slot, rank candidates and take the best one who passes the hard
   rules (not already working that day; under their monthly max). Ranking, in
   order: **want > flexible**, then **fewest adjacent-day conflicts** (spread
   onto non-consecutive days), then **fairness** (lowest fill-ratio), then lowest
   absolute load, then stable by id.
5. Optionally fill a **backup** with the same ranking.

Each preference is *soft* (a ranking tiebreak), never a hard constraint that
could leave a slot open. The `spreadDays` input (default `true`) toggles the
non-consecutive-day preference. It is a heuristic, not a global optimum — see the
note in the file if you ever need an exact solver (min-cost-flow / ILP).

## Server actions (`src/lib/actions.ts`)

All writes are `"use server"` functions called from client components or forms:
sign-in/out, `saveAvailability`, admin login, `toggleHoliday`,
`setMaxShiftsAdmin`, `generateScheduleAction`, `assignSlot`, publish/unpublish,
and the swap actions. Admin-only actions call `requireAdmin()`. Actions call
`revalidatePath()` so server components re-render with fresh data.

## UI (`src/app/**` + `src/components/`)

Server components (the `page.tsx` files) load data via `getRepo()` and pass it to
client components for interactivity.

- **`MonthCalendar.tsx`** — the shared Monday-first calendar shell used by every
  tool, so availability, the builder, and the published schedule all look
  identical. It has no `"use client"`, so it renders on whichever side its
  parent does and accepts a `renderCell(day)` function from both server and
  client parents. It builds the week grid, weekday headers, day-number + holiday
  header, and scrolls horizontally on narrow screens.
- **`AvailabilityGrid.tsx`** (client) — the paintable availability calendar. Owns
  the brush state and pointer-based paint/erase logic; renders shift boxes into
  `MonthCalendar` cells.
- **`ScheduleEditor.tsx`** (client) — the coordinator's month overview. Cells show
  each shift's assigned primary/backup; clicking a day opens a full-width edit
  panel with the assignment dropdowns and live conflict/workload feedback.
- Other components: `SwapPanel`, `MonthNav`, `ScheduleControls`, `SiteHeader`,
  `PrintButton`.

Routes:

| Route                   | Who     | Purpose                                          |
| ----------------------- | ------- | ------------------------------------------------ |
| `/`                     | anyone  | Name sign-in / landing.                          |
| `/availability`         | monitor | Paint availability, set max shifts.              |
| `/schedule`             | anyone  | Published calendar + CSV export + swaps.         |
| `/admin`                | —       | Admin password login.                            |
| `/admin/schedule`       | admin   | Generate, edit (month overview), publish.        |
| `/admin/availability`   | admin   | Coverage per shift + set each monitor's max.     |
| `/admin/holidays`       | admin   | Add/remove custom holidays.                      |
| `/schedule/export`      | anyone  | CSV download (route handler).                    |
| `/api/dev/seed`         | dev     | Seed demo data. **Disabled in production.**      |

## Styling

Tailwind CSS 4. Shared classes like `card`, `btn-primary`, `badge`, `input`,
`no-print`, `no-select` are defined in `src/app/globals.css`. Prefer those over
one-off styles for consistency.

## Demo mode vs production

| | Demo (default) | Production |
| --- | --- | --- |
| Store | in-memory | Supabase/Postgres |
| Persistence | resets on restart | durable |
| Trigger | no env vars | `NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` set |
| Admin password | `changeme` | `ADMIN_PASSWORD` env var |

See [SETUP.md](../SETUP.md) for the full local → Supabase → Vercel path.

## Conventions

- Date/month values are strings, constructed via `dates.ts` helpers — never parse
  date strings with the `Date` constructor directly.
- Add a data field? Update `repo.ts`, both `db/*` implementations, and
  `supabase/schema.sql` together.
- Server components read; server actions write; client components handle
  interaction. Keep that split.
- `scripts/` is standalone (`tsx`) tooling and is excluded from the Next build's
  typecheck; it is not part of the app bundle.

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
fetching. The only API routes are the two Excel import endpoints (they take file
uploads, which server actions handle less gracefully) and `/api/dev/seed`, a
local-only convenience disabled in production.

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

- **Person session** (`lm_monitor`, name kept for existing sessions) — set when
  someone types their name and picks their role(s). Holds `{ id, name }` only:
  **roles are read from the database per request**, so a coordinator's change
  takes effect immediately rather than waiting for a re-login.
- **Admin** (`lm_admin`) — set after the coordinator enters `ADMIN_PASSWORD`
  (default `changeme`). Holds a SHA-256 token compared on each request.

Pages call `getMonitorSession()` / `isAdmin()` and `redirect()` when access is
missing. Because person ids live in a long-lived cookie, availability writes
call `repo.ensurePerson(id, name)` first so the person record always exists
(guards against demo restarts orphaning data).

## The data layer (`src/lib/db/`)

- `repo.ts` — the **`Repo` interface**: the complete data-access surface
  (people, holidays, availability, per-month max shifts, assignments, schedule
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
| `people`        | Someone on the rota: name, `roles[]`, and an `active` flag.    |
| `holidays`      | Admin-added custom holiday dates (federal ones are computed).  |
| `availability`  | One row per (person, date, shift) they marked want/flexible.   |
| `person_months` | A person's max shifts for a given month.                       |
| `assignments`   | One row per (date, shift) slot with primary/backup person.     |
| `schedule_meta` | Per-month status: `draft` or `published`.                     |
| `swaps`         | Give-away / pick-up requests against an assignment.            |

## Roles and people

There is **one people table, not one per job**. A person carries `roles: Role[]`
(`monitor`, `perfusionist`, or both — a dozen names in the team's own history
appear under both), so the alternative of two parallel tables would have to
duplicate them. Two consequences worth knowing:

- **Which role a row belongs to is implied by its shift key**, via
  `roleOfShift()`. Availability, assignments, and swaps are all role-agnostic
  storage; only the shift key distinguishes a perfusion slot from a monitor one.
  That's what lets one scheduler, one editor, and one swap flow serve both jobs.
- **`active` is a standing switch, not a per-month opt-in.** Inactive people keep
  their history but are excluded from generated drafts (`eligible` in
  `generateSchedule`), from the "still waiting on" list, and from the assignment
  dropdowns unless they're already on that shift.

Adding a role never removes one: `getOrCreatePerson(name, roles)` merges. This
matters because importing a perfusionist sheet must not strip someone's monitor
role.

## Dates, shifts, and holidays

- `dates.ts` — everything uses `YYYY-MM-DD` (date) and `YYYY-MM` (month) strings
  and constructs `Date`s from explicit y/m/d to **avoid timezone bugs**. Don't
  introduce `new Date("2026-07-04")`-style parsing.
- `shifts.ts` — shift templates and `shiftsForDate(date, holidaySet, role)`.
  Monitors run three 8-hour shifts on weekdays and two 12-hour ones at weekends
  and holidays — **and the overnight (12 AM – 8 AM) slot only exists when the
  *previous* day ran the weekday schedule**, because a 12-hour night shift
  (8 PM – 8 AM) already covers the next morning. So Saturday has three slots,
  Sunday and the day after a holiday have two. This mirrors how the team's own
  spreadsheets are laid out. Perfusionists run the same two 12-hour shifts every
  day, so their shape never changes. `allShiftsForDate()` returns both roles'
  slots; `shiftForOrdinal()` maps the sheets' "Monitor 1st/2nd/3rd" rows onto
  shifts.
- `holidays.ts` — computes **US federal holidays** for a year/month (with names)
  and `mergedHolidays(month, storedDates)` unions them with admin-added
  holidays. Every place that needs a holiday set uses this, so federal holidays
  are honored automatically in views *and* in the scheduler. The returned set
  also includes the day either side of the month, since shift shapes depend on
  whether the previous day was a holiday.
- `monthview.ts` — `buildMonthView(month, holidays)` precomputes a `DayView[]`
  (day number, weekday, weekend/holiday flags, holiday name, the day's shifts)
  so components don't do date math.

## The scheduler (`src/lib/scheduler.ts`)

A pure function, `generateSchedule(input) → { assignments, stats }`. No I/O — the
caller loads availability/holidays/maxes and persists the result. It's a **fast
greedy heuristic**:

1. Build every slot for the month (day × shift), **both roles in one pass**.
2. Index candidates per slot from availability.
3. Process slots **scarcest-first** (fewest candidates) so hard slots get first
   pick.
4. For each slot, rank candidates and take the best one who passes the hard
   rules (not already working that day; under their monthly max). Ranking, in
   order: **want > flexible**, then **fewest adjacent-day conflicts** (spread
   onto non-consecutive days), then **fairness** (lowest fill-ratio), then lowest
   absolute load, then stable by id. Role eligibility needs no special case —
   you can only have marked a shift your role actually has — but the caller
   passes `eligible` so people switched to inactive drop out of new drafts.
5. Optionally fill a **backup** with the same ranking.

Each preference is *soft* (a ranking tiebreak), never a hard constraint that
could leave a slot open. The `spreadDays` input (default `true`) toggles the
non-consecutive-day preference. It is a heuristic, not a global optimum — see the
note in the file if you ever need an exact solver (min-cost-flow / ILP).

## Excel import (`src/lib/excel/`, `src/lib/import.ts`)

The team maintains two spreadsheets, and both can be uploaded instead of retyped.
`exceljs` is used rather than SheetJS because the request form encodes its
answers as **cell fill colours**, which needs style data.

- `excel/cells.ts` — forgiving cell readers (rich text, dates, fills) plus the
  quirk that matters most: the label column is often **merged vertically** across
  a shift's label row and the name row below it, and ExcelJS reports the merged
  value on every row of the range. `isLabelRow()` is what keeps that from
  turning name rows into phantom label rows.
- `excel/parseSchedule.ts` — the completed schedule ("Final Schedules.xlsx"): one
  tab per month named `M-YYYY`, week blocks of a date row followed by
  perfusionist rows (names in the label row) and monitor rows (times in the label
  row, names in the row below). The **printed time range decides the shift**, so
  a weekday typed with 12-hour ranges is reported back as a holiday. Cover notes
  like `Sheldon (Cat)` and `Avery/ Jamie` become primary + backup via
  `splitCoverNames()`; anything that isn't a plain second name
  (`Kimberly (after midnight Sang)`) is surfaced as a warning instead of guessed.
- `excel/parseRequest.ts` — the monthly request form: red = unavailable, green =
  preferred, blank = flexible, any other shading = not a real slot. The colour
  meanings are read from the legend at the bottom of the sheet rather than
  hard-coded, with the current colours as a fallback.
- `import.ts` — turns parsed data into writes, creating people with the role
  their sheet implies. Every import is **preview then apply**: the same file is sent twice so the server stays stateless between the
  two steps, and the preview reports what would be overwritten (importing
  replaces a whole month at once).

`scripts/inspect-excel.ts` dumps what the parsers see without touching the
database; `scripts/import-schedule.ts` imports from a terminal.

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
  header, and scrolls horizontally on narrow screens. Every cell carries
  `data-day`, which is how the today highlight finds its target.
- **`TodayMarker.tsx`** (client) — adds the `is-today` class after hydration.
  It runs in the browser deliberately: the pages are server-rendered, and a
  server in UTC would highlight the wrong day for someone working an evening
  shift. Doing it client-side also avoids a hydration mismatch.
- **`HelpTip.tsx`** (client) — the superscript `?`. Explanations live in these
  rather than in body copy, which is what keeps the pages short. It calls
  `preventDefault()` on click because the tips often sit beside a checkbox or a
  file input, and a fall-through click would toggle the control.
- **`AvailabilityGrid.tsx`** (client) — the paintable availability calendar. Owns
  the brush state and pointer-based paint/erase logic; renders shift boxes into
  `MonthCalendar` cells.
- **`ScheduleEditor.tsx`** (client) — the coordinator's month overview. Cells show
  each shift's assigned primary/backup; clicking a day opens a full-width edit
  panel with the assignment dropdowns and live conflict/workload feedback. Each
  dropdown offers only people holding that slot's role.
- **`ImportSchedulePanel.tsx`** / **`ImportRequestPanel.tsx`** (client) — the two
  upload flows. Both check the file first and only write once confirmed.
- Other components: `SwapPanel`, `MonthNav`, `ScheduleControls`, `SiteHeader`,
  `PrintButton`.

Routes:

| Route                   | Who     | Purpose                                          |
| ----------------------- | ------- | ------------------------------------------------ |
| `/`                     | anyone  | Name sign-in / landing.                          |
| `/availability`         | person  | Paint availability per role, set max shifts.     |
| `/schedule`             | anyone  | Published calendar + CSV export + swaps.         |
| `/admin`                | —       | Admin password login.                            |
| `/admin/schedule`       | admin   | Generate, edit (month overview), publish.        |
| `/admin/availability`   | admin   | Coverage per shift + set each monitor's max.     |
| `/admin/holidays`       | admin   | Add/remove custom holidays.                      |
| `/admin/people`         | admin   | Add people, set roles, switch active/inactive.   |
| `/admin/import`         | admin   | Upload a completed schedule or someone's request. |
| `/api/import/schedule`  | admin   | Completed-schedule upload (preview/apply).       |
| `/api/import/request`   | person  | Request-form upload (preview/apply).             |
| `/schedule/export`      | anyone  | CSV download (route handler).                    |
| `/api/dev/seed`         | dev     | Seed demo data. **Disabled in production.**      |

## Styling

Tailwind CSS 4, with the design tokens and shared classes in
`src/app/globals.css`. Prefer those over one-off styles.

Two rules hold the look together:

- **Colour always means something.** Cool neutrals carry the layout; anything
  coloured is encoding role (`--monitor` blue, `--perfusion` violet), preference
  (`--want` green, `--flexible` amber), or status (`--danger`, `--today`).
  Nothing is coloured for decoration, which is why a dense calendar stays
  readable.
- **The interface stays quiet.** Pages get an eyebrow, a title, and controls —
  explanation belongs in a `<HelpTip>`, not a paragraph. If you're about to add
  a sentence of body copy, it probably wants to be a tip instead.

Shift chips use a coloured left rail (`.chip`, `.chip-monitor`,
`.chip-perfusion`, `.chip-open`) rather than a full border, so a calendar cell
reads as a stack of shifts instead of boxes nested inside boxes. Numbers that
get read in columns — dates, counts, times — take `.tabular`.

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
  `supabase/schema.sql` together — plus a migration file for existing databases.
- Never infer a role from a name or a table; ask `roleOfShift(shiftKey)`.
- Server components read; server actions write; client components handle
  interaction. Keep that split.
- `scripts/` is standalone (`tsx`) tooling and is excluded from the Next build's
  typecheck; it is not part of the app bundle.

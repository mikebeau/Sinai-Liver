import type { ReactNode } from "react";
import { dayOfWeek } from "@/lib/dates";
import { TodayMarker } from "@/components/TodayMarker";

// Shared month-calendar shell used by every scheduling tool (availability,
// the admin builder, the published schedule) so they all look identical.
// No "use client" — this renders on whichever side its parent does, so both
// server and client components can pass a renderCell function.
//
// Each cell carries `data-day`, which is how <TodayMarker> finds today.

const WEEKDAY_HEADERS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export interface CalendarDay {
  date: string;
  dayNum: number;
  isHoliday: boolean;
  holidayName?: string | null;
  usesWeekendSchedule: boolean;
}

export function MonthCalendar<T extends CalendarDay>({
  days,
  renderCell,
  cellClassName,
  minWidth = 780,
}: {
  days: T[];
  renderCell: (day: T) => ReactNode;
  /** Extra classes for a specific day's cell (e.g. a selection ring). */
  cellClassName?: (day: T) => string;
  /** Min pixel width before the calendar scrolls horizontally on small screens. */
  minWidth?: number;
}) {
  // Group days into Monday-first weeks, padding the first and last weeks with
  // nulls so every row has exactly 7 cells.
  const weeks: (T | null)[][] = [];
  if (days.length > 0) {
    const lead = (dayOfWeek(days[0].date) + 6) % 7; // Mon=0 … Sun=6
    let week: (T | null)[] = Array(lead).fill(null);
    for (const day of days) {
      week.push(day);
      if (week.length === 7) {
        weeks.push(week);
        week = [];
      }
    }
    if (week.length > 0) {
      while (week.length < 7) week.push(null);
      weeks.push(week);
    }
  }

  return (
    <div className="no-select overflow-x-auto">
      <TodayMarker />
      <div style={{ minWidth }}>
        <div className="mb-1.5 grid grid-cols-7 gap-1.5">
          {WEEKDAY_HEADERS.map((h) => (
            <div
              key={h}
              className="py-1 text-center text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400"
            >
              {h}
            </div>
          ))}
        </div>
        <div className="space-y-1.5">
          {weeks.map((week, wi) => (
            <div key={wi} className="grid grid-cols-7 items-stretch gap-1.5">
              {week.map((day, di) =>
                day ? (
                  <div
                    key={day.date}
                    data-day={day.date}
                    className={`flex flex-col rounded-lg border p-1 transition ${
                      day.usesWeekendSchedule
                        ? "border-slate-200 bg-slate-50/80"
                        : "border-slate-200/70 bg-white"
                    } ${cellClassName ? cellClassName(day) : ""}`}
                  >
                    <div className="mb-1 flex items-center justify-between gap-1 px-0.5">
                      <span
                        className="day-number tabular inline-flex h-5 min-w-5 items-center
                          justify-center rounded-md px-1 text-xs font-semibold text-slate-700"
                      >
                        {day.dayNum}
                      </span>
                      {day.isHoliday && (
                        <span
                          className="truncate text-[9px] font-semibold uppercase tracking-wide text-purple-500"
                          title={day.holidayName ?? "Holiday"}
                        >
                          {day.holidayName ?? "Holiday"}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-1 flex-col gap-1">{renderCell(day)}</div>
                  </div>
                ) : (
                  <div key={`empty-${wi}-${di}`} className="rounded-lg bg-slate-100/40" />
                ),
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

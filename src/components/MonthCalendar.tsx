import type { ReactNode } from "react";
import { dayOfWeek } from "@/lib/dates";

// Shared month-calendar shell used by every scheduling tool (availability,
// the admin builder, the published schedule) so they all look identical.
// No "use client" — this renders on whichever side its parent does, so both
// server and client components can pass a renderCell function.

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
  minWidth = 760,
}: {
  days: T[];
  renderCell: (day: T) => ReactNode;
  /** Extra classes for a specific day's cell (e.g. a warning accent). */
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
    <div className="overflow-x-auto no-select">
      <div style={{ minWidth }}>
        <div className="mb-1 grid grid-cols-7 gap-1">
          {WEEKDAY_HEADERS.map((h) => (
            <div key={h} className="py-1 text-center text-xs font-medium text-slate-500">
              {h}
            </div>
          ))}
        </div>
        <div className="space-y-1">
          {weeks.map((week, wi) => (
            <div key={wi} className="grid grid-cols-7 items-stretch gap-1">
              {week.map((day, di) =>
                day ? (
                  <div
                    key={day.date}
                    className={`flex flex-col rounded-lg border p-1 ${
                      day.usesWeekendSchedule
                        ? "border-slate-200 bg-slate-50"
                        : "border-slate-100"
                    } ${cellClassName ? cellClassName(day) : ""}`}
                  >
                    <div className="flex items-center justify-between px-0.5">
                      <span className="text-xs font-semibold text-slate-700">{day.dayNum}</span>
                      {day.isHoliday && !day.holidayName && (
                        <span className="badge bg-purple-100 text-purple-700 text-[10px] leading-none">
                          Hol
                        </span>
                      )}
                    </div>
                    {day.holidayName && (
                      <div
                        className="mb-1 truncate px-0.5 text-[10px] font-medium text-purple-600"
                        title={day.holidayName}
                      >
                        {day.holidayName}
                      </div>
                    )}
                    <div className="flex flex-1 flex-col gap-1 pt-1">{renderCell(day)}</div>
                  </div>
                ) : (
                  <div key={`empty-${wi}-${di}`} className="rounded-lg bg-slate-50/40" />
                ),
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

import Link from "next/link";
import { monthLabel, shiftMonth, type MonthStr } from "@/lib/dates";

// Prev / current / next month links. `basePath` is the route to link back to.
export function MonthNav({ month, basePath }: { month: MonthStr; basePath: string }) {
  const prev = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  return (
    <div className="flex items-center gap-2">
      <Link
        href={`${basePath}?month=${prev}`}
        className="btn-ghost px-3 py-1.5"
        aria-label="Previous month"
      >
        ←
      </Link>
      <div className="min-w-[10rem] text-center font-semibold text-slate-800">
        {monthLabel(month)}
      </div>
      <Link
        href={`${basePath}?month=${next}`}
        className="btn-ghost px-3 py-1.5"
        aria-label="Next month"
      >
        →
      </Link>
    </div>
  );
}

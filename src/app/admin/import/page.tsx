import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { currentMonth, monthLabel, type MonthStr } from "@/lib/dates";
import { ImportSchedulePanel } from "@/components/ImportSchedulePanel";
import { ImportRequestPanel } from "@/components/ImportRequestPanel";

export default async function AdminImportPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  if (!(await isAdmin())) redirect("/admin");

  const { month: monthParam } = await searchParams;
  const month: MonthStr = monthParam ?? currentMonth();

  return (
    <div className="max-w-3xl mx-auto px-4 py-10">
      <div className="mb-6">
        <Link href="/admin" className="text-sm text-teal-700 hover:underline">
          ← Coordinator tools
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Import from Excel</h1>
        <p className="mt-1 text-sm text-slate-600">
          Bring the team&apos;s spreadsheets onto the site without retyping them. Every
          import shows you what it will change before anything is saved.
        </p>
      </div>

      <div className="space-y-6">
        <ImportSchedulePanel />

        <div>
          <h2 className="font-semibold text-slate-800">Someone&apos;s request form</h2>
          <p className="mt-1 mb-3 text-sm text-slate-600">
            File a monthly availability request on a monitor&apos;s behalf. The month
            comes from the tab inside their file, so an August form lands in August.
          </p>
          <ImportRequestPanel month={month} allowOtherPerson lockMonth={false} />
        </div>
      </div>

      <div className="mt-8 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
        <h3 className="font-medium text-slate-800">How the sheets are read</h3>
        <ul className="mt-2 space-y-1 list-disc pl-5">
          <li>
            Tabs must be named <code className="text-xs">M-YYYY</code>, e.g.{" "}
            <code className="text-xs">{monthLabel(month)}</code> is{" "}
            <code className="text-xs">
              {Number(month.slice(5))}-{month.slice(0, 4)}
            </code>
            .
          </li>
          <li>
            On a completed schedule, the printed time range decides the shift, and names
            go in the row directly under their shift label.
          </li>
          <li>
            On a request form, red means unavailable, green means preferred, and a blank
            cell means available if needed.
          </li>
        </ul>
      </div>
    </div>
  );
}

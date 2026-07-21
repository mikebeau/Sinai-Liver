import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { currentMonth, type MonthStr } from "@/lib/dates";
import { PageHeader } from "@/components/PageHeader";
import { HelpTip } from "@/components/HelpTip";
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
      <Link href="/admin" className="text-sm text-slate-500 hover:text-slate-800">
        ← Tools
      </Link>
      <div className="mt-2">
        <PageHeader
          eyebrow="Coordinator"
          title={
            <span className="flex items-center gap-1">
              Import from Excel
              <HelpTip label="How importing works">
                Reads the team&apos;s own spreadsheets. Tabs must be named like{" "}
                <code>8-2026</code>. Nothing is saved until you confirm the preview,
                and importing a month replaces it wholesale.
              </HelpTip>
            </span>
          }
        />
      </div>

      <div className="space-y-6">
        <ImportSchedulePanel />

        <div className="card p-5">
          <h2 className="mb-3 flex items-center gap-1 font-semibold text-slate-900">
            Request form
            <HelpTip label="Filing a request for someone">
              Files a monthly availability request on someone&apos;s behalf. The
              month comes from the tab inside their file.
            </HelpTip>
          </h2>
          <ImportRequestPanel month={month} allowOtherPerson lockMonth={false} />
        </div>
      </div>


    </div>
  );
}

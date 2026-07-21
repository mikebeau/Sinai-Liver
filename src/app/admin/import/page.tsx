import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { currentMonth, type MonthStr } from "@/lib/dates";
import { PageHeader } from "@/components/PageHeader";
import { HelpTip } from "@/components/HelpTip";
import { ImportSchedulePanel } from "@/components/ImportSchedulePanel";
import { ImportRequestPanel } from "@/components/ImportRequestPanel";
import { ImportRequestBatch } from "@/components/ImportRequestBatch";
import { getRepo } from "@/lib/db";

export default async function AdminImportPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  if (!(await isAdmin())) redirect("/admin");

  const { month: monthParam } = await searchParams;
  const month: MonthStr = monthParam ?? currentMonth();
  const roster = (await getRepo().listPeople()).map((p) => p.name).sort();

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
            <HelpTip label="Filing requests for the team">
              Upload the forms people emailed you. The month comes from the tab
              inside each file; who it belongs to comes from the filename, which
              you can correct before importing.
            </HelpTip>
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <ImportRequestBatch roster={roster} />
            <span className="text-sm text-slate-400">or</span>
            <ImportRequestPanel month={month} allowOtherPerson lockMonth={false} />
          </div>
        </div>
      </div>


    </div>
  );
}

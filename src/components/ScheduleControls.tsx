"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { generateScheduleAction } from "@/lib/actions";
import type { MonthStr } from "@/lib/dates";
import { HelpTip } from "@/components/HelpTip";

export function ScheduleControls({
  month,
  hasDraft,
}: {
  month: MonthStr;
  hasDraft: boolean;
}) {
  const router = useRouter();
  const [assignBackups, setAssignBackups] = useState(true);
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState<{
    totalSlots: number;
    filledPrimary: number;
    filledBackup: number;
    unfilled: unknown[];
  } | null>(null);

  async function onGenerate() {
    if (
      hasDraft &&
      !confirm(
        "This replaces the current draft for this month with a freshly generated one. Any manual edits will be lost. Continue?",
      )
    ) {
      return;
    }
    setLoading(true);
    try {
      const result = await generateScheduleAction({ month, assignBackups });
      setStats(result);
      router.refresh();
    } catch {
      alert("Could not generate the schedule. Are you still signed in as admin?");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="card flex flex-wrap items-center gap-x-4 gap-y-3 p-3">
      <h2 className="flex items-center gap-1 font-semibold text-slate-900">
        Auto-generate
        <HelpTip label="What generating does">
          Builds a fresh draft from everyone&apos;s availability — monitors and
          perfusionists together. It prefers shifts people wanted, respects each
          person&apos;s monthly max, and never books anyone twice in a day. Running
          it again discards any hand edits.
        </HelpTip>
      </h2>

      <span className="flex items-center gap-1.5 text-sm text-slate-600">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={assignBackups}
            onChange={(e) => setAssignBackups(e.target.checked)}
            className="h-4 w-4"
          />
          Backups
        </label>
        <HelpTip label="What backups are">
          A second person per shift who can step in. They&apos;re not counted
          against anyone&apos;s monthly max.
        </HelpTip>
      </span>

      <button onClick={onGenerate} disabled={loading} className="btn-primary ml-auto py-1.5">
        {loading ? "Generating…" : hasDraft ? "Re-generate" : "Generate draft"}
      </button>

      {stats && (
        <div className="tabular w-full rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
          {stats.filledPrimary}/{stats.totalSlots} filled
          {stats.filledBackup > 0 && <> · {stats.filledBackup} backups</>}
          {stats.unfilled.length > 0 && (
            <span className="text-red-600"> · {stats.unfilled.length} open</span>
          )}
        </div>
      )}
    </div>
  );
}

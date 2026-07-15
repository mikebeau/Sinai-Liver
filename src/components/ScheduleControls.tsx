"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { generateScheduleAction } from "@/lib/actions";
import type { MonthStr } from "@/lib/dates";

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
    <div className="card p-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-semibold text-slate-800">Auto-generate</h2>
          <p className="text-sm text-slate-600">
            Builds a fair draft from everyone&apos;s availability.
          </p>
        </div>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={assignBackups}
              onChange={(e) => setAssignBackups(e.target.checked)}
              className="h-4 w-4"
            />
            Also assign backups
          </label>
          <button onClick={onGenerate} disabled={loading} className="btn-primary">
            {loading ? "Generating…" : hasDraft ? "Re-generate draft" : "Generate draft"}
          </button>
        </div>
      </div>
      {stats && (
        <div className="mt-3 text-sm text-slate-700 bg-slate-50 rounded-lg px-3 py-2">
          Filled <strong>{stats.filledPrimary}</strong> of{" "}
          <strong>{stats.totalSlots}</strong> shifts
          {stats.filledBackup > 0 && <> · {stats.filledBackup} backups assigned</>}
          {stats.unfilled.length > 0 && (
            <span className="text-red-600">
              {" "}
              · {stats.unfilled.length} still need someone
            </span>
          )}
        </div>
      )}
    </div>
  );
}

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
  const [mode, setMode] = useState<"fast" | "optimized">("optimized");
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState<{
    totalSlots: number;
    filledPrimary: number;
    filledBackup: number;
    unfilled: unknown[];
    quality: {
      preferenceScore: number;
      fairnessScore: number;
      baseline: { preferenceScore: number; fairnessScore: number };
    } | null;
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
      const result = await generateScheduleAction({ month, assignBackups, mode });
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

      <span className="flex items-center gap-1.5">
        <div className="flex rounded-lg border border-slate-200 p-0.5">
          {(["fast", "optimized"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              aria-pressed={mode === m}
              className={`rounded-md px-2.5 py-1 text-sm transition ${
                mode === m ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              {m === "fast" ? "Fast" : "Optimized"}
            </button>
          ))}
        </div>
        <HelpTip label="Fast versus optimized">
          Fast fills each shift once, in order, and takes a moment. Optimized
          keeps trading shifts around for a few seconds to get more people the
          shifts they asked for and to spread nights and weekends evenly. It
          never covers fewer shifts than Fast.
        </HelpTip>
      </span>

      <button onClick={onGenerate} disabled={loading} className="btn-primary ml-auto py-1.5">
        {loading
          ? mode === "optimized"
            ? "Optimizing…"
            : "Generating…"
          : hasDraft
            ? "Re-generate"
            : "Generate draft"}
      </button>

      {stats && (
        <div className="tabular w-full rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
          {stats.filledPrimary}/{stats.totalSlots} filled
          {stats.filledBackup > 0 && <> · {stats.filledBackup} backups</>}
          {stats.unfilled.length > 0 && (
            <span className="text-red-600"> · {stats.unfilled.length} open</span>
          )}
          {stats.quality && (
            <div className="mt-1 text-xs text-slate-500">
              {Math.round(stats.quality.preferenceScore * 100)}% got a shift they asked for
              {" · "}
              {Math.round(stats.quality.fairnessScore * 100)}% even on nights and weekends
              {stats.quality.preferenceScore > stats.quality.baseline.preferenceScore && (
                <span className="text-teal-700">
                  {" "}
                  (up from {Math.round(stats.quality.baseline.preferenceScore * 100)}%)
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { monthLabel, prettyDate } from "@/lib/dates";
import { HelpTip } from "@/components/HelpTip";

// Coordinator upload for a completed-schedule workbook. Two steps on purpose:
// the file is read once to show what would change, and only sent a second time
// once the coordinator confirms — importing replaces a whole month.

interface MonthResult {
  month: string;
  sheetName: string;
  shiftCount: number;
  monitorShiftCount: number;
  perfusionistShiftCount: number;
  filledDays: number;
  namesByRole: { monitor: string[]; perfusionist: string[] };
  newNames: string[];
  roleAdditions: string[];
  detectedHolidays: string[];
  existingShiftCount: number;
  alreadyPublished: boolean;
  warnings: string[];
}

export function ImportSchedulePanel() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [monthFilter, setMonthFilter] = useState("");
  const [markHolidays, setMarkHolidays] = useState(true);
  const [publish, setPublish] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<MonthResult[] | null>(null);
  const [otherSheets, setOtherSheets] = useState<string[]>([]);
  const [done, setDone] = useState<MonthResult[] | null>(null);

  function reset() {
    setPreview(null);
    setDone(null);
    setError(null);
    setOtherSheets([]);
  }

  async function send(mode: "preview" | "apply") {
    if (!file) {
      setError("Choose an .xlsx file first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("mode", mode);
      body.set("markHolidays", String(markHolidays));
      body.set("publish", String(publish));
      for (const m of monthFilter.split(",").map((s) => s.trim()).filter(Boolean)) {
        body.append("month", m);
      }
      const res = await fetch("/api/import/schedule", { method: "POST", body });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "The import failed.");
        return;
      }
      setOtherSheets(data.availableSheets ?? []);
      if (mode === "apply") {
        setDone(data.months);
        setPreview(null);
        router.refresh();
      } else {
        setPreview(data.months);
      }
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card p-5">
      <h2 className="flex items-center gap-1 font-semibold text-slate-900">
        Completed schedule
        <HelpTip label="What this import does">
          Reads the team&apos;s schedule workbook — monitor and perfusionist rows
          both — and creates anyone new with the matching role. Each month you
          import replaces that month on the site.
        </HelpTip>
      </h2>

      <div className="mt-4 space-y-4">
        <div>
          <label htmlFor="schedule-file" className="label">
            Workbook (.xlsx)
          </label>
          <input
            id="schedule-file"
            ref={fileRef}
            type="file"
            accept=".xlsx"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              reset();
            }}
            className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-lg
              file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5
              file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-50"
          />
        </div>

        <div>
          <span className="label flex items-center gap-1">
            <label htmlFor="schedule-months">Months</label>
            <HelpTip label="Limiting which months import">
              Comma-separated, like <code>2026-07, 2026-08</code>. Leave blank to
              import every month tab in the file.
            </HelpTip>
          </span>
          <input
            id="schedule-months"
            value={monthFilter}
            onChange={(e) => {
              setMonthFilter(e.target.value);
              reset();
            }}
            placeholder="All months"
            className="input"
          />
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-700">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={publish}
              onChange={(e) => setPublish(e.target.checked)}
              className="h-4 w-4"
            />
            Publish now
          </label>
          <span className="flex items-center gap-1.5">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={markHolidays}
                onChange={(e) => setMarkHolidays(e.target.checked)}
                className="h-4 w-4"
              />
              Mark 12-hour weekdays as holidays
            </label>
            <HelpTip label="What this option does">
              A weekday typed with 12-hour shifts is almost always a holiday. Ticking
              this records those dates so availability grids match the schedule.
              Untick it if the workbook has one-off coverage changes instead.
            </HelpTip>
          </span>
        </div>

        <div className="flex flex-wrap gap-3">
          <button onClick={() => send("preview")} disabled={busy || !file} className="btn-ghost">
            {busy && !preview ? "Reading…" : "Check file"}
          </button>
          {preview && (
            <button onClick={() => send("apply")} disabled={busy} className="btn-primary">
              {busy ? "Importing…" : `Import ${preview.length === 1 ? "this month" : `${preview.length} months`}`}
            </button>
          )}
        </div>
      </div>

      {error && (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {done && (
        <div className="mt-4 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm text-teal-800">
          Imported {done.map((m) => monthLabel(m.month)).join(", ")}.{" "}
          {publish ? "The schedule is live." : "Saved as a draft."}
        </div>
      )}

      {(preview ?? done) && (
        <div className="mt-4 space-y-3">
          {(preview ?? done)!.map((m) => (
            <MonthSummary key={m.month} result={m} pending={Boolean(preview)} />
          ))}
          {otherSheets.length > 0 && preview && (
            <p className="text-xs text-slate-500">
              Other tabs in this file (not imported): {otherSheets.join(", ")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function MonthSummary({ result, pending }: { result: MonthResult; pending: boolean }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
      <div className="font-semibold text-slate-800">
        {monthLabel(result.month)}{" "}
        <span className="font-normal text-slate-400">· tab {result.sheetName}</span>
      </div>
      <ul className="tabular mt-1 space-y-0.5 text-slate-600">
        <li>
          {result.shiftCount} shifts over {result.filledDays} days —{" "}
          {result.monitorShiftCount} monitor, {result.perfusionistShiftCount} perfusion
        </li>
        {result.namesByRole.monitor.length > 0 && (
          <li>
            {result.namesByRole.monitor.length} monitors:{" "}
            {result.namesByRole.monitor.join(", ")}
          </li>
        )}
        {result.namesByRole.perfusionist.length > 0 && (
          <li>
            {result.namesByRole.perfusionist.length} perfusionists:{" "}
            {result.namesByRole.perfusionist.join(", ")}
          </li>
        )}
        {result.newNames.length > 0 && (
          <li className="text-teal-700">New to the site: {result.newNames.join(", ")}</li>
        )}
        {result.roleAdditions.length > 0 && (
          <li className="text-teal-700">
            Gains a role: {result.roleAdditions.join(", ")}
          </li>
        )}
        {result.detectedHolidays.length > 0 && (
          <li className="text-purple-700">
            Weekdays on 12-hour shifts:{" "}
            {result.detectedHolidays.map((d) => prettyDate(d)).join(", ")}
          </li>
        )}
        {pending && result.existingShiftCount > 0 && (
          <li className="text-amber-700">
            Replaces {result.existingShiftCount} shifts already saved for this month
            {result.alreadyPublished && " (currently published)"}.
          </li>
        )}
        {result.warnings.map((w) => (
          <li key={w} className="text-amber-700">
            {w}
          </li>
        ))}
      </ul>
    </div>
  );
}

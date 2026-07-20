"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { monthLabel, prettyDate } from "@/lib/dates";
import type { MonthStr } from "@/lib/dates";

// Upload for a filled-in monthly request form. Monitors use it for their own
// form; the coordinator's copy (`allowOtherPerson`) can file one for anyone.
// Preview first, then apply — importing replaces that month's availability.

interface RequestResult {
  month: string;
  sheetName: string;
  personName: string;
  wantCount: number;
  flexibleCount: number;
  unavailableCount: number;
  maxShifts: number | null;
  detectedHolidays: string[];
  existingCellCount: number;
  warnings: string[];
}

export function ImportRequestPanel({
  month,
  allowOtherPerson = false,
  lockMonth = true,
}: {
  month: MonthStr;
  /** Coordinator mode: adds a "whose request is this?" field. */
  allowOtherPerson?: boolean;
  /** When false, the file's own month tab decides which month is filled in. */
  lockMonth?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [forName, setForName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<RequestResult | null>(null);
  const [done, setDone] = useState<RequestResult | null>(null);

  async function send(mode: "preview" | "apply") {
    if (!file) {
      setError("Choose your filled-in .xlsx form first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("mode", mode);
      if (lockMonth) body.set("month", month);
      if (allowOtherPerson && forName.trim()) body.set("forName", forName.trim());

      const res = await fetch("/api/import/request", { method: "POST", body });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "The import failed.");
        return;
      }
      if (mode === "apply") {
        setDone(data);
        setPreview(null);
        router.refresh();
      } else {
        setPreview(data);
      }
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="btn-ghost">
        Upload Excel request form
      </button>
    );
  }

  return (
    <div className="card p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-semibold text-slate-800">Upload a request form</h2>
          <p className="mt-1 text-sm text-slate-600">
            Take the monthly request spreadsheet you filled in — red for shifts you
            can&apos;t work, green for the ones you want — and drop it here. It fills in
            your <strong>monitor</strong> grid for {monthLabel(month)}. The form only
            covers monitor shifts, so perfusion answers are left alone.
          </p>
        </div>
        <button onClick={() => setOpen(false)} className="btn-ghost py-1">
          Close
        </button>
      </div>

      <div className="mt-4 space-y-4">
        {allowOtherPerson && (
          <div>
            <label htmlFor="request-name" className="label">
              Whose request is this?
            </label>
            <input
              id="request-name"
              value={forName}
              onChange={(e) => setForName(e.target.value)}
              placeholder="Name as it should appear on the schedule"
              className="input"
            />
          </div>
        )}

        <div>
          <label htmlFor="request-file" className="label">
            Filled-in form (.xlsx)
          </label>
          <input
            id="request-file"
            type="file"
            accept=".xlsx"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setPreview(null);
              setDone(null);
              setError(null);
            }}
            className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-lg
              file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5
              file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-50"
          />
        </div>

        <div className="flex flex-wrap gap-3">
          <button onClick={() => send("preview")} disabled={busy || !file} className="btn-ghost">
            {busy && !preview ? "Reading…" : "Check file"}
          </button>
          {preview && (
            <button onClick={() => send("apply")} disabled={busy} className="btn-primary">
              {busy ? "Saving…" : "Use these answers"}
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
          Saved {done.personName}&apos;s monitor availability for {monthLabel(done.month)}.
        </div>
      )}

      {(preview ?? done) && <Summary result={(preview ?? done)!} pending={Boolean(preview)} />}
    </div>
  );
}

function Summary({ result, pending }: { result: RequestResult; pending: boolean }) {
  return (
    <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
      <div className="font-semibold text-slate-800">
        {result.personName} · {monthLabel(result.month)}{" "}
        <span className="font-normal text-slate-400">· tab {result.sheetName}</span>
      </div>
      <ul className="mt-1 space-y-0.5 text-slate-700">
        <li>
          <span className="font-medium text-green-700">{result.wantCount} preferred</span> ·{" "}
          <span className="font-medium text-amber-700">{result.flexibleCount} available</span> ·{" "}
          {result.unavailableCount} marked unavailable
        </li>
        {result.maxShifts !== null && <li>Maximum {result.maxShifts} shifts this month</li>}
        {result.detectedHolidays.length > 0 && (
          <li className="text-purple-700">
            Holidays on the form: {result.detectedHolidays.map((d) => prettyDate(d)).join(", ")}
          </li>
        )}
        {pending && result.existingCellCount > 0 && (
          <li className="text-amber-700">
            Replaces {result.existingCellCount} answers already saved for this month.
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

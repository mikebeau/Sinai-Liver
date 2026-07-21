"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { monthLabel, prettyDate, type MonthStr } from "@/lib/dates";
import { HelpTip } from "@/components/HelpTip";
import { Modal } from "@/components/Modal";

// Upload for a filled-in monthly request form. Monitors use it for their own
// form; the coordinator's copy (`allowOtherPerson`) can file one for anyone.
// Preview first, then apply — importing replaces that month's answers.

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
    if (!file) return;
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
      setError("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <span className="inline-flex items-center gap-1">
        <button type="button" onClick={() => setOpen(true)} className="btn-ghost px-2.5 py-1.5">
          Excel
        </button>
        <HelpTip label="What the Excel button does">
          Upload the monthly request spreadsheet you filled in — red for shifts you
          can&apos;t work, green for the ones you want — and it fills this grid in
          for you.
        </HelpTip>
      </span>

      <Modal open={open} onClose={() => setOpen(false)} title="Upload request form">
        <div className="space-y-4">
          {allowOtherPerson && (
            <div>
              <label htmlFor="request-name" className="label">
                Whose request?
              </label>
              <input
                id="request-name"
                value={forName}
                onChange={(e) => setForName(e.target.value)}
                placeholder="Name"
                className="input"
              />
            </div>
          )}

          <div>
            <span className="label flex items-center gap-1">
              <label htmlFor="request-file">Filled-in form (.xlsx)</label>
              <HelpTip label="Which file to upload">
                The monthly request spreadsheet with your colours filled in. Only
                monitor shifts come from this form — perfusion answers are left
                untouched.
              </HelpTip>
            </span>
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

          {error && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          {done && (
            <p className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm text-teal-800">
              Saved {done.personName} · {monthLabel(done.month)}
            </p>
          )}

          {(preview ?? done) && <Summary result={(preview ?? done)!} pending={Boolean(preview)} />}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="btn-ghost">
              {done ? "Done" : "Cancel"}
            </button>
            {!done && (
              <button
                type="button"
                onClick={() => send(preview ? "apply" : "preview")}
                disabled={busy || !file}
                className="btn-primary"
              >
                {busy ? "Working…" : preview ? "Use these answers" : "Check file"}
              </button>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}

function Summary({ result, pending }: { result: RequestResult; pending: boolean }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
      <div className="font-medium text-slate-800">
        {result.personName} · {monthLabel(result.month)}
      </div>
      <ul className="tabular mt-1 space-y-0.5 text-slate-600">
        <li>
          <span className="font-medium text-green-700">{result.wantCount}</span> want ·{" "}
          <span className="font-medium text-amber-700">{result.flexibleCount}</span> flexible ·{" "}
          {result.unavailableCount} unavailable
        </li>
        {result.maxShifts !== null && <li>Max {result.maxShifts} shifts</li>}
        {result.detectedHolidays.length > 0 && (
          <li className="text-purple-700">
            Holidays: {result.detectedHolidays.map((d) => prettyDate(d)).join(", ")}
          </li>
        )}
        {pending && result.existingCellCount > 0 && (
          <li className="text-amber-700">Replaces {result.existingCellCount} saved answers.</li>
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

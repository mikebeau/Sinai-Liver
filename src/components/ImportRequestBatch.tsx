"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { monthLabel } from "@/lib/dates";
import { HelpTip } from "@/components/HelpTip";
import { Modal } from "@/components/Modal";
import { guessPersonFromFilename } from "@/lib/nameMatch";

// Coordinator bulk upload: a month's worth of emailed request forms in one go.
//
// The forms carry no name inside them — a blank one is just an uncoloured grid
// — so whose request each file is has to come from outside it. The filename is
// what people actually send back ("September Requests - Amanda.xlsx"), so we
// match that against the roster and let the coordinator fix whatever misses.

interface Row {
  file: File;
  /** Roster name this file is filed under; empty means unresolved. */
  name: string;
  guessed: boolean;
  status: "pending" | "checking" | "ready" | "importing" | "done" | "error";
  message?: string;
  detail?: { month: string; wantCount: number; flexibleCount: number; unavailableCount: number };
}

export function ImportRequestBatch({ roster }: { roster: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);

  function pickFiles(files: FileList | null) {
    const list = [...(files ?? [])].filter((f) => f.name.toLowerCase().endsWith(".xlsx"));
    setRows(
      list.map((file) => {
        const name = guessPersonFromFilename(file.name, roster);
        return { file, name, guessed: Boolean(name), status: "pending" as const };
      }),
    );
  }

  async function send(row: Row, mode: "preview" | "apply") {
    const body = new FormData();
    body.set("file", row.file);
    body.set("mode", mode);
    body.set("forName", row.name);
    const res = await fetch("/api/import/request", { method: "POST", body });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "Import failed.");
    return data;
  }

  function update(i: number, patch: Partial<Row>) {
    setRows((prev) => prev.map((r, at) => (at === i ? { ...r, ...patch } : r)));
  }

  async function checkAll() {
    setBusy(true);
    // Sequential on purpose: each import can create a person, and two files for
    // the same new name racing would insert them twice.
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!row.name) continue;
      update(i, { status: "checking" });
      try {
        const d = await send(row, "preview");
        update(i, {
          status: "ready",
          detail: {
            month: d.month,
            wantCount: d.wantCount,
            flexibleCount: d.flexibleCount,
            unavailableCount: d.unavailableCount,
          },
        });
      } catch (e) {
        update(i, { status: "error", message: (e as Error).message });
      }
    }
    setBusy(false);
  }

  async function importAll() {
    setBusy(true);
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (row.status !== "ready") continue;
      update(i, { status: "importing" });
      try {
        await send(row, "apply");
        update(i, { status: "done" });
      } catch (e) {
        update(i, { status: "error", message: (e as Error).message });
      }
    }
    setBusy(false);
    router.refresh();
  }

  const named = rows.filter((r) => r.name);
  const ready = rows.filter((r) => r.status === "ready");
  const done = rows.filter((r) => r.status === "done");
  const unresolved = rows.filter((r) => !r.name);

  return (
    <>
      <span className="inline-flex items-center gap-1">
        <button type="button" onClick={() => setOpen(true)} className="btn-primary py-1.5">
          Upload forms
        </button>
        <HelpTip label="Uploading a stack of forms">
          Select every request form you were emailed at once. Whose is whose comes
          from the filename, checked against the roster — anything that doesn&apos;t
          match, you pick by hand before importing.
        </HelpTip>
      </span>

      <Modal open={open} onClose={() => setOpen(false)} title="Upload request forms">
        <div className="space-y-4">
          <input
            type="file"
            accept=".xlsx"
            multiple
            onChange={(e) => pickFiles(e.target.files)}
            className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-lg
              file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5
              file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-50"
          />

          {rows.length > 0 && (
            <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-200">
              <table className="w-full text-sm">
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.file.name + i} className="border-b border-slate-100 last:border-0">
                      <td className="max-w-[11rem] truncate px-2 py-1.5 text-slate-500" title={r.file.name}>
                        {r.file.name}
                      </td>
                      <td className="px-2 py-1.5">
                        <select
                          value={r.name}
                          onChange={(e) => update(i, { name: e.target.value, guessed: false })}
                          className={`input px-1.5 py-1 text-sm ${r.name ? "" : "border-amber-400"}`}
                        >
                          <option value="">Who is this?</option>
                          {roster.map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="tabular px-2 py-1.5 text-right text-xs">
                        {r.status === "error" ? (
                          <span className="text-red-600">{r.message}</span>
                        ) : r.status === "done" ? (
                          <span className="text-teal-700">imported</span>
                        ) : r.status === "checking" || r.status === "importing" ? (
                          <span className="text-slate-400">…</span>
                        ) : r.detail ? (
                          <span className="text-slate-600">
                            {monthLabel(r.detail.month)} ·{" "}
                            <span className="text-green-700">{r.detail.wantCount}</span> want ·{" "}
                            <span className="text-amber-700">{r.detail.flexibleCount}</span> flex
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {unresolved.length > 0 && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              {unresolved.length} file{unresolved.length === 1 ? "" : "s"} still need a name.
            </p>
          )}
          {done.length > 0 && (
            <p className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm text-teal-800">
              Imported {done.length} of {rows.length}.
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="btn-ghost">
              {done.length ? "Done" : "Cancel"}
            </button>
            {ready.length > 0 ? (
              <button
                type="button"
                onClick={importAll}
                disabled={busy}
                className="btn-primary"
              >
                {busy ? "Importing…" : `Import ${ready.length}`}
              </button>
            ) : (
              <button
                type="button"
                onClick={checkAll}
                disabled={busy || named.length === 0}
                className="btn-primary"
              >
                {busy ? "Checking…" : `Check ${named.length} file${named.length === 1 ? "" : "s"}`}
              </button>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}

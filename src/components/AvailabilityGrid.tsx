"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { saveAvailability, type AvailabilityCell } from "@/lib/actions";
import { ROLE_LABELS, type Preference, type Role } from "@/lib/types";
import type { MonthStr } from "@/lib/dates";
import { MonthCalendar } from "@/components/MonthCalendar";

interface ShiftView {
  key: string;
  label: string;
  time: string;
}
interface DayView {
  date: string;
  dayNum: number;
  weekday: string;
  isWeekend: boolean;
  isHoliday: boolean;
  holidayName: string | null;
  usesWeekendSchedule: boolean;
  shifts: ShiftView[];
}

type Brush = Preference | "off";

const BRUSHES: { id: Brush; label: string; hint: string; swatch: string }[] = [
  { id: "want", label: "Want", hint: "First choice", swatch: "bg-green-500" },
  { id: "flexible", label: "Flexible", hint: "Could do, lower priority", swatch: "bg-amber-500" },
  { id: "off", label: "Unavailable", hint: "Mark as unavailable", swatch: "bg-red-500" },
];

function cellClasses(state: Preference | undefined, selectable: boolean): string {
  if (!selectable) return "bg-slate-50 border-slate-100 text-slate-300";
  if (state === "want") return "bg-green-100 border-green-500 text-green-800";
  if (state === "flexible") return "bg-amber-100 border-amber-500 text-amber-800";
  return "bg-red-50 border-red-300 text-red-600 hover:border-red-400";
}

export function AvailabilityGrid({
  month,
  role,
  days,
  initialCells,
  initialMax,
}: {
  month: MonthStr;
  /** Which role's grid this is — saved separately from the other role's. */
  role: Role;
  days: DayView[];
  initialCells: Record<string, Preference>;
  initialMax: number;
}) {
  const [cells, setCells] = useState<Record<string, Preference | undefined>>(initialCells);
  const [brush, setBrush] = useState<Brush>("want");
  const [maxShifts, setMaxShifts] = useState<number>(initialMax);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  const painting = useRef(false);
  const brushRef = useRef(brush);
  brushRef.current = brush;
  // Whole-stroke mode, decided on pointer-down: dragging paints or erases
  // consistently instead of flip-flopping cell by cell.
  const strokeMode = useRef<"set" | "clear">("set");
  const cellsRef = useRef(cells);
  cellsRef.current = cells;

  useEffect(() => {
    const stop = () => (painting.current = false);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    return () => {
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
  }, []);

  const apply = useCallback((key: string, mode: "set" | "clear") => {
    setDirty(true);
    setSavedMsg(null);
    setCells((prev) => {
      const b = brushRef.current;
      const next = { ...prev };
      if (mode === "clear" || b === "off") delete next[key];
      else next[key] = b;
      return next;
    });
  }, []);

  // Pressing a cell that already holds the current brush erases it (toggle);
  // the "Unavailable" brush always erases. That decision drives the whole drag.
  const startStroke = useCallback((key: string): "set" | "clear" => {
    const b = brushRef.current;
    const mode: "set" | "clear" =
      b !== "off" && cellsRef.current[key] === b ? "clear" : "set";
    strokeMode.current = mode;
    return mode;
  }, []);

  const counts = useMemo(() => {
    let want = 0;
    let flexible = 0;
    for (const v of Object.values(cells)) {
      if (v === "want") want++;
      else if (v === "flexible") flexible++;
    }
    return { want, flexible };
  }, [cells]);

  async function handleSave() {
    setSaving(true);
    setSavedMsg(null);
    const payload: AvailabilityCell[] = Object.entries(cells)
      .filter(([, v]) => v === "want" || v === "flexible")
      .map(([key, v]) => {
        const [date, shiftKey] = key.split("|");
        return { date, shiftKey, preference: v as Preference };
      });
    try {
      const res = await saveAvailability({ month, role, cells: payload, maxShifts });
      setSavedMsg(`Saved ${res.savedCount} shift${res.savedCount === 1 ? "" : "s"} ✓`);
      setDirty(false);
    } catch {
      setSavedMsg("Something went wrong — please try again.");
    } finally {
      setSaving(false);
    }
  }

  function clearAll() {
    setCells({});
    setDirty(true);
    setSavedMsg(null);
  }

  // A single clickable/paintable shift box rendered inside each calendar cell.
  function shiftBox(day: DayView, shift: ShiftView) {
    const key = `${day.date}|${shift.key}`;
    const state = cells[key];
    return (
      <button
        key={key}
        type="button"
        onPointerDown={(e) => {
          if (e.pointerType === "mouse") {
            e.preventDefault();
            painting.current = true;
          }
          apply(key, startStroke(key));
        }}
        onPointerEnter={(e) => {
          if (painting.current && e.pointerType === "mouse") apply(key, strokeMode.current);
        }}
        style={{ touchAction: "manipulation" }}
        className={`min-h-[2.75rem] w-full rounded-md border px-2 py-1 text-left transition-colors ${cellClasses(
          state,
          true,
        )}`}
      >
        <div className="text-xs font-semibold leading-tight">{shift.label}</div>
        <div className="text-[11px] opacity-80 leading-tight">{shift.time}</div>
      </button>
    );
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="card p-4 sticky top-2 z-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-slate-700 mr-1">Brush:</span>
            {BRUSHES.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setBrush(b.id)}
                className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${
                  brush === b.id
                    ? "border-teal-500 ring-2 ring-teal-100 bg-teal-50"
                    : "border-slate-200 hover:bg-slate-50"
                }`}
                title={b.hint}
              >
                <span className={`h-3 w-3 rounded-full ${b.swatch}`} />
                {b.label}
              </button>
            ))}
          </div>
          <button type="button" onClick={clearAll} className="text-sm text-slate-500 hover:text-red-600">
            Clear all
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Marking <strong>{ROLE_LABELS[role].toLowerCase()}</strong> shifts. Pick a
          brush, then click (or click-and-drag on desktop) across the shift boxes. Click a box again with the same brush to unselect it.
          Unmarked boxes are red — you&apos;re unavailable. On a phone, tap each box.
        </p>
      </div>

      {/* Max shifts + save */}
      <div className="card p-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <label htmlFor="maxShifts" className="label">
            Max shifts I want this month
          </label>
          <input
            id="maxShifts"
            type="number"
            min={0}
            value={maxShifts}
            onChange={(e) => {
              setMaxShifts(Math.max(0, Number(e.target.value) || 0));
              setDirty(true);
              setSavedMsg(null);
            }}
            className="input w-32"
          />
          <p className="mt-1 text-xs text-slate-500">
            The scheduler won&apos;t assign you more than this. Use 0 for no
            preference.
          </p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-sm text-slate-600">
            <span className="badge bg-green-100 text-green-800 mr-1">{counts.want} want</span>
            <span className="badge bg-amber-100 text-amber-800">{counts.flexible} flexible</span>
          </div>
          <div className="text-right">
            <button type="button" onClick={handleSave} disabled={saving} className="btn-primary">
              {saving ? "Saving…" : dirty ? "Save changes" : "Saved"}
            </button>
            {savedMsg && <p className="mt-1 text-xs text-teal-700">{savedMsg}</p>}
          </div>
        </div>
      </div>

      {/* Month calendar */}
      <div className="card p-2 sm:p-4">
        <MonthCalendar
          days={days}
          renderCell={(day) => day.shifts.map((shift) => shiftBox(day, shift))}
        />
      </div>

      <div className="text-right">
        <button type="button" onClick={handleSave} disabled={saving} className="btn-primary">
          {saving ? "Saving…" : "Save changes"}
        </button>
        {savedMsg && <p className="mt-1 text-xs text-teal-700">{savedMsg}</p>}
      </div>
    </div>
  );
}

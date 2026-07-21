"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { saveAvailability, type AvailabilityCell } from "@/lib/actions";
import { ROLE_LABELS, type Preference, type Role } from "@/lib/types";
import type { MonthStr } from "@/lib/dates";
import { MonthCalendar } from "@/components/MonthCalendar";
import { HelpTip } from "@/components/HelpTip";

interface ShiftView {
  key: string;
  label: string;
  /** Compact form for the chip; the full label stays in the hover title. */
  short?: string;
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

const BRUSHES: { id: Brush; label: string; swatch: string }[] = [
  { id: "want", label: "Want", swatch: "bg-green-500" },
  { id: "flexible", label: "Flexible", swatch: "bg-amber-500" },
  { id: "off", label: "Can't", swatch: "bg-red-500" },
];

function cellClasses(state: Preference | undefined): string {
  if (state === "want") return "border-l-green-500 bg-green-50 text-green-900";
  if (state === "flexible") return "border-l-amber-500 bg-amber-50 text-amber-900";
  return "border-l-slate-200 bg-white text-slate-400 hover:border-l-slate-300";
}

export function AvailabilityGrid({
  month,
  role,
  days,
  initialCells,
  initialMax,
  importPanel,
}: {
  month: MonthStr;
  /** Which role's grid this is — saved separately from the other role's. */
  role: Role;
  days: DayView[];
  initialCells: Record<string, Preference>;
  initialMax: number;
  /** Optional Excel-upload control, shown beside the save button. */
  importPanel?: ReactNode;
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
        title={`${shift.label} · ${shift.time}`}
        className={`min-h-[2.5rem] w-full rounded-r-md border-l-[3px] px-1.5 py-1
          text-left transition ${cellClasses(state)}`}
      >
        <div className="chip-label">{shift.short ?? shift.label}</div>
        <div className="tabular text-[10px] leading-tight opacity-70">{shift.time}</div>
      </button>
    );
  }

  return (
    <div className="space-y-3">
      {/* Everything you need while painting, on one sticky line. */}
      <div className="card sticky top-2 z-10 flex flex-wrap items-center gap-x-4 gap-y-3 p-3">
        <div className="flex items-center gap-1.5">
          {BRUSHES.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setBrush(b.id)}
              aria-pressed={brush === b.id}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm transition ${
                brush === b.id
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <span className={`h-2.5 w-2.5 rounded-full ${b.swatch}`} />
              {b.label}
            </button>
          ))}
          <HelpTip label="How to mark shifts">
            Pick a colour, then click a shift — or drag across several. Click again
            with the same colour to clear it. Anything left blank counts as
            can&apos;t work.
          </HelpTip>
        </div>

        <span className="flex items-center gap-1.5 text-sm text-slate-600">
          <label htmlFor="maxShifts" className="flex items-center gap-2">
            Max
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
              className="input tabular w-16 px-2 py-1"
            />
          </label>
          <HelpTip label="What max shifts means">
            The most {ROLE_LABELS[role].toLowerCase()} shifts you want this month.
            The scheduler won&apos;t go over it. Leave at 0 for no limit.
          </HelpTip>
        </span>

        <div className="tabular flex items-center gap-1.5">
          <span className="badge bg-green-100 text-green-800">{counts.want}</span>
          <span className="badge bg-amber-100 text-amber-800">{counts.flexible}</span>
        </div>

        <div className="ml-auto flex items-center gap-2">
          {importPanel}
          <button type="button" onClick={clearAll} className="btn-ghost px-2.5 py-1.5">
            Clear
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="btn-primary py-1.5"
          >
            {saving ? "Saving…" : dirty ? "Save" : "Saved"}
          </button>
        </div>
        {savedMsg && <p className="w-full text-right text-xs text-teal-700">{savedMsg}</p>}
      </div>

      <div className="card p-2 sm:p-3">
        <MonthCalendar
          days={days}
          renderCell={(day) => day.shifts.map((shift) => shiftBox(day, shift))}
        />
      </div>

      <div className="text-right">
        <button type="button" onClick={handleSave} disabled={saving} className="btn-primary">
          {saving ? "Saving…" : dirty ? "Save changes" : "Saved"}
        </button>
      </div>
    </div>
  );
}

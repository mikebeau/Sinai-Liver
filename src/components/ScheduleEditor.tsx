"use client";

import { useMemo, useState } from "react";
import { assignSlot } from "@/lib/actions";
import { isWeekend } from "@/lib/dates";
import { roleOfShift } from "@/lib/shifts";
import { ROLE_LABELS, type Role } from "@/lib/types";
import { MonthCalendar } from "@/components/MonthCalendar";
import { HelpTip } from "@/components/HelpTip";
import { RoleLegend } from "@/components/RoleLegend";

export interface EditorRow {
  assignmentId: string;
  date: string;
  weekday: string;
  dayNum: number;
  isHoliday: boolean;
  holidayName: string | null;
  shiftKey: string;
  shiftLabel: string;
  shiftTime: string;
  primaryId: string | null;
  backupId: string | null;
  prefs: Record<string, "want" | "flexible">;
}

export interface PersonLite {
  id: string;
  name: string;
  roles: Role[];
  active: boolean;
}

/**
 * Who can go in this slot: people who hold the slot's role, sorted by how much
 * they want it. Someone marked inactive is only offered if they're already on
 * the shift, so an existing assignment never silently disappears from its own
 * dropdown.
 */
function optionOrder(row: EditorRow, people: PersonLite[]): PersonLite[] {
  const role = roleOfShift(row.shiftKey);
  const rank = (id: string) => {
    const p = row.prefs[id];
    if (p === "want") return 0;
    if (p === "flexible") return 1;
    return 2;
  };
  return people
    .filter(
      (p) =>
        p.roles.includes(role) &&
        (p.active || p.id === row.primaryId || p.id === row.backupId),
    )
    .sort((a, b) => {
      const ra = rank(a.id);
      const rb = rank(b.id);
      if (ra !== rb) return ra - rb;
      return a.name.localeCompare(b.name);
    });
}

function labelFor(row: EditorRow, m: PersonLite): string {
  const suffix = !m.active ? " — inactive" : "";
  const p = row.prefs[m.id];
  if (p === "want") return `${m.name} — wants${suffix}`;
  if (p === "flexible") return `${m.name} — flexible${suffix}`;
  return `${m.name} — not available${suffix}`;
}

export function ScheduleEditor({
  rows: initialRows,
  people,
  maxByPerson,
}: {
  rows: EditorRow[];
  people: PersonLite[];
  maxByPerson: Record<string, number>;
}) {
  const [rows, setRows] = useState<EditorRow[]>(initialRows);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const nameOf = useMemo(() => new Map(people.map((p) => [p.id, p.name])), [people]);

  // Live workload
  const workload = useMemo(() => {
    const primary = new Map<string, number>();
    const backup = new Map<string, number>();
    for (const r of rows) {
      if (r.primaryId) primary.set(r.primaryId, (primary.get(r.primaryId) ?? 0) + 1);
      if (r.backupId) backup.set(r.backupId, (backup.get(r.backupId) ?? 0) + 1);
    }
    return { primary, backup };
  }, [rows]);

  // Days where a person is used more than once (violates one-shift-a-day)
  const dayConflicts = useMemo(() => {
    const perDay = new Map<string, Map<string, number>>();
    for (const r of rows) {
      const m = perDay.get(r.date) ?? new Map<string, number>();
      for (const id of [r.primaryId, r.backupId]) {
        if (id) m.set(id, (m.get(id) ?? 0) + 1);
      }
      perDay.set(r.date, m);
    }
    const conflicts = new Set<string>(); // `${date}|${personId}`
    for (const [date, m] of perDay) {
      for (const [id, count] of m) if (count > 1) conflicts.add(`${date}|${id}`);
    }
    return conflicts;
  }, [rows]);

  async function change(row: EditorRow, role: "primary" | "backup", value: string) {
    const personId = value === "" ? null : value;
    const prev = rows;
    setRows((rs) =>
      rs.map((r) =>
        r.assignmentId === row.assignmentId
          ? { ...r, [role === "primary" ? "primaryId" : "backupId"]: personId }
          : r,
      ),
    );
    setSavingId(row.assignmentId + role);
    try {
      await assignSlot({ assignmentId: row.assignmentId, role, personId });
    } catch {
      setRows(prev);
      alert("Could not save that change.");
    } finally {
      setSavingId(null);
    }
  }

  // Group rows by date preserving order
  const grouped: {
    date: string;
    weekday: string;
    dayNum: number;
    isHoliday: boolean;
    holidayName: string | null;
    usesWeekendSchedule: boolean;
    items: EditorRow[];
  }[] = [];
  for (const r of rows) {
    let g = grouped[grouped.length - 1];
    if (!g || g.date !== r.date) {
      g = {
        date: r.date,
        weekday: r.weekday,
        dayNum: r.dayNum,
        isHoliday: r.isHoliday,
        holidayName: r.holidayName,
        usesWeekendSchedule: r.isHoliday || isWeekend(r.date),
        items: [],
      };
      grouped.push(g);
    }
    g.items.push(r);
  }

  const selectedGroup = grouped.find((g) => g.date === selectedDate) ?? null;

  return (
    <div className="space-y-6">
      {/* Workload summary */}
      <div className="card p-4">
        <h2 className="mb-2 flex items-center gap-1 font-semibold text-slate-900">
          Workload
          <HelpTip label="Reading the workload chips">
            Primary shifts each person has this month, against their stated max.
            Red means over. A “+n” is backup shifts, which don&apos;t count toward
            the max.
          </HelpTip>
        </h2>
        {workload.primary.size === 0 ? (
          <p className="text-sm text-slate-500">No shifts assigned yet.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {[...workload.primary.entries()]
              .sort((a, b) => b[1] - a[1])
              .map(([id, count]) => {
                const max = maxByPerson[id] ?? 0;
                const over = max > 0 && count > max;
                return (
                  <span
                    key={id}
                    className={`badge ${over ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-700"}`}
                    title={max > 0 ? `Max ${max}` : "No max set"}
                  >
                    {nameOf.get(id) ?? "?"}: {count}
                    {max > 0 ? `/${max}` : ""}
                    {workload.backup.get(id) ? ` (+${workload.backup.get(id)} bk)` : ""}
                  </span>
                );
              })}
          </div>
        )}
      </div>

      {/* Month overview — click a day to assign people */}
      <div className="card p-2 sm:p-4">
        <div className="mb-2 flex items-center justify-between gap-2 px-1">
          <p className="flex items-center gap-1 text-xs text-slate-500">
            Click a day to assign
            <HelpTip label="Editing a day">
              Opens that day&apos;s shifts below the calendar. Each dropdown lists
              only people who hold that shift&apos;s role, sorted by how much they
              wanted it. Changes save as you make them.
            </HelpTip>
          </p>
          <RoleLegend showOpen showToday />
        </div>
        <MonthCalendar
          days={grouped}
          cellClassName={(day) =>
            day.date === selectedDate ? "ring-2 ring-teal-400" : ""
          }
          renderCell={(day) =>
            day.items.map((row) => {
              const open = !row.primaryId;
              const perfusion = roleOfShift(row.shiftKey) === "perfusionist";
              return (
                <button
                  key={row.assignmentId}
                  type="button"
                  onClick={() => setSelectedDate(day.date)}
                  className={`chip hover:brightness-95 ${
                    open ? "chip-open" : perfusion ? "chip-perfusion" : "chip-monitor"
                  }`}
                >
                  <span className="chip-label">{row.shiftLabel}</span>
                  <span
                    className={`truncate ${open ? "font-medium text-red-600" : "text-slate-800"}`}
                  >
                    {row.primaryId ? nameOf.get(row.primaryId) ?? "Unknown" : "open"}
                  </span>
                  {row.backupId && (
                    <span className="truncate text-[10px] text-slate-400">
                      {nameOf.get(row.backupId) ?? "Unknown"}
                    </span>
                  )}
                </button>
              );
            })
          }
        />
      </div>

      {/* Day editor — appears when a calendar day is selected */}
      {selectedGroup && (
        <div className="card p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-semibold text-slate-800">
              {selectedGroup.weekday} {selectedGroup.dayNum}
              {selectedGroup.isHoliday && (
                <span className="badge bg-purple-100 text-purple-700">
                  {selectedGroup.holidayName ?? "Holiday"}
                </span>
              )}
            </h3>
            <button
              type="button"
              onClick={() => setSelectedDate(null)}
              className="text-sm text-slate-500 hover:text-slate-700"
            >
              Close
            </button>
          </div>
          <div className="space-y-2">
            {selectedGroup.items.map((row) => {
              const opts = optionOrder(row, people);
              const noPrimary = !row.primaryId;
              const primaryConflict = row.primaryId && dayConflicts.has(`${row.date}|${row.primaryId}`);
              const backupConflict = row.backupId && dayConflicts.has(`${row.date}|${row.backupId}`);
              return (
                <div
                  key={row.assignmentId}
                  className={`grid grid-cols-1 sm:grid-cols-[9rem_1fr_1fr] gap-2 items-center rounded-md px-2 py-1.5 ${
                    noPrimary ? "bg-red-50" : "bg-slate-50"
                  }`}
                >
                  <div className="text-sm">
                    <div className="font-medium text-slate-700">{row.shiftLabel}</div>
                    <div className="text-[11px] text-slate-500">
                      {row.shiftTime}
                      {roleOfShift(row.shiftKey) === "perfusionist" && (
                        <span className="ml-1 text-sky-600">
                          {ROLE_LABELS.perfusionist}
                        </span>
                      )}
                    </div>
                  </div>
                  <SlotSelect
                    role="Primary"
                    value={row.primaryId ?? ""}
                    conflict={!!primaryConflict}
                    warn={noPrimary}
                    saving={savingId === row.assignmentId + "primary"}
                    opts={opts}
                    row={row}
                    onChange={(v) => change(row, "primary", v)}
                  />
                  <SlotSelect
                    role="Backup"
                    value={row.backupId ?? ""}
                    conflict={!!backupConflict}
                    saving={savingId === row.assignmentId + "backup"}
                    opts={opts}
                    row={row}
                    onChange={(v) => change(row, "backup", v)}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function SlotSelect({
  role,
  value,
  opts,
  row,
  onChange,
  conflict,
  warn,
  saving,
}: {
  role: string;
  value: string;
  opts: PersonLite[];
  row: EditorRow;
  onChange: (v: string) => void;
  conflict?: boolean;
  warn?: boolean;
  saving?: boolean;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-xs text-slate-500 w-14 shrink-0">{role}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`input py-1 ${
          conflict
            ? "border-red-400 bg-red-50"
            : warn
              ? "border-red-300"
              : ""
        }`}
      >
        <option value="">— {role === "Primary" ? "unassigned" : "no backup"} —</option>
        {opts.map((m) => (
          <option key={m.id} value={m.id}>
            {labelFor(row, m)}
          </option>
        ))}
      </select>
      {saving && <span className="text-xs text-slate-400">…</span>}
    </label>
  );
}

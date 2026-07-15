import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { DateStr, MonthStr } from "../dates";
import type {
  Assignment,
  AvailabilityEntry,
  Monitor,
  MonitorMonth,
  Preference,
  ScheduleMeta,
  SwapRequest,
  SwapRole,
} from "../types";
import type { Repo } from "./repo";

// Supabase/Postgres implementation. Uses the service-role key, so this module
// must only ever be imported from server-side code. Table schema lives in
// supabase/schema.sql.

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function toMonitor(r: any): Monitor {
  return { id: r.id, name: r.name };
}
function toAvailability(r: any): AvailabilityEntry {
  return {
    monitorId: r.monitor_id,
    month: r.month,
    date: r.date,
    shiftKey: r.shift_key,
    preference: r.preference,
  };
}
function toAssignment(r: any): Assignment {
  return {
    id: r.id,
    month: r.month,
    date: r.date,
    shiftKey: r.shift_key,
    primaryId: r.primary_id,
    backupId: r.backup_id,
  };
}
function toSwap(r: any): SwapRequest {
  return {
    id: r.id,
    month: r.month,
    assignmentId: r.assignment_id,
    role: r.role,
    fromId: r.from_id,
    toId: r.to_id,
    status: r.status,
    note: r.note ?? "",
    createdAt: r.created_at,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export function createSupabaseRepo(url: string, serviceKey: string): Repo {
  const db: SupabaseClient = createClient(url, serviceKey, {
    auth: { persistSession: false },
  });

  async function requireOk<T>(p: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
    const { data, error } = await p;
    if (error) throw error;
    return data;
  }

  return {
    async listMonitors() {
      const data = await requireOk(db.from("monitors").select("*").order("name"));
      return (data ?? []).map(toMonitor);
    },

    async getOrCreateMonitor(rawName: string) {
      const name = normalizeName(rawName);
      const found = await requireOk(
        db.from("monitors").select("*").ilike("name", name).limit(1),
      );
      if (found && found.length) return toMonitor(found[0]);
      const inserted = await requireOk(
        db.from("monitors").insert({ name }).select("*").single(),
      );
      return toMonitor(inserted);
    },

    async getMonitor(mid: string) {
      const { data, error } = await db.from("monitors").select("*").eq("id", mid).maybeSingle();
      if (error) throw error;
      return data ? toMonitor(data) : null;
    },

    async ensureMonitor(mid: string, name: string) {
      await requireOk(
        db
          .from("monitors")
          .upsert({ id: mid, name }, { onConflict: "id", ignoreDuplicates: true })
          .select(),
      );
    },

    async listHolidays() {
      const data = await requireOk(db.from("holidays").select("date").order("date"));
      return (data ?? []).map((r: { date: DateStr }) => r.date);
    },

    async setHoliday(date: DateStr, on: boolean) {
      if (on) {
        await requireOk(db.from("holidays").upsert({ date }, { onConflict: "date" }).select());
      } else {
        await requireOk(db.from("holidays").delete().eq("date", date).select());
      }
    },

    async getAvailability(month: MonthStr) {
      const data = await requireOk(db.from("availability").select("*").eq("month", month));
      return (data ?? []).map(toAvailability);
    },

    async getMonitorAvailability(month: MonthStr, monitorId: string) {
      const data = await requireOk(
        db.from("availability").select("*").eq("month", month).eq("monitor_id", monitorId),
      );
      return (data ?? []).map(toAvailability);
    },

    async saveMonitorAvailability(
      month: MonthStr,
      monitorId: string,
      entries: { date: DateStr; shiftKey: string; preference: Preference }[],
    ) {
      await requireOk(
        db.from("availability").delete().eq("month", month).eq("monitor_id", monitorId).select(),
      );
      if (entries.length) {
        await requireOk(
          db.from("availability").insert(
            entries.map((e) => ({
              monitor_id: monitorId,
              month,
              date: e.date,
              shift_key: e.shiftKey,
              preference: e.preference,
            })),
          ).select(),
        );
      }
    },

    async getMonitorMonth(month: MonthStr, monitorId: string) {
      const { data, error } = await db
        .from("monitor_months")
        .select("*")
        .eq("month", month)
        .eq("monitor_id", monitorId)
        .maybeSingle();
      if (error) throw error;
      return data
        ? { monitorId: data.monitor_id, month: data.month, maxShifts: data.max_shifts }
        : null;
    },

    async listMonitorMonths(month: MonthStr) {
      const data = await requireOk(db.from("monitor_months").select("*").eq("month", month));
      return (data ?? []).map((r: { monitor_id: string; month: string; max_shifts: number }) => ({
        monitorId: r.monitor_id,
        month: r.month,
        maxShifts: r.max_shifts,
      })) as MonitorMonth[];
    },

    async setMaxShifts(month: MonthStr, monitorId: string, maxShifts: number) {
      await requireOk(
        db
          .from("monitor_months")
          .upsert(
            { monitor_id: monitorId, month, max_shifts: maxShifts },
            { onConflict: "monitor_id,month" },
          )
          .select(),
      );
    },

    async getAssignments(month: MonthStr) {
      const data = await requireOk(db.from("assignments").select("*").eq("month", month));
      return (data ?? []).map(toAssignment);
    },

    async replaceAssignments(month: MonthStr, assignments: Omit<Assignment, "id">[]) {
      await requireOk(db.from("assignments").delete().eq("month", month).select());
      if (assignments.length) {
        await requireOk(
          db.from("assignments").insert(
            assignments.map((a) => ({
              month: a.month,
              date: a.date,
              shift_key: a.shiftKey,
              primary_id: a.primaryId,
              backup_id: a.backupId,
            })),
          ).select(),
        );
      }
    },

    async updateAssignment(aid: string, patch) {
      const row: Record<string, unknown> = {};
      if (patch.primaryId !== undefined) row.primary_id = patch.primaryId;
      if (patch.backupId !== undefined) row.backup_id = patch.backupId;
      if (Object.keys(row).length === 0) return;
      await requireOk(db.from("assignments").update(row).eq("id", aid).select());
    },

    async getScheduleMeta(month: MonthStr) {
      const { data, error } = await db
        .from("schedule_meta")
        .select("*")
        .eq("month", month)
        .maybeSingle();
      if (error) throw error;
      if (!data) return { month, status: "draft", updatedAt: new Date().toISOString() };
      return { month: data.month, status: data.status, updatedAt: data.updated_at };
    },

    async setScheduleStatus(month: MonthStr, status: ScheduleMeta["status"]) {
      await requireOk(
        db
          .from("schedule_meta")
          .upsert(
            { month, status, updated_at: new Date().toISOString() },
            { onConflict: "month" },
          )
          .select(),
      );
    },

    async listSwaps(month: MonthStr) {
      const data = await requireOk(
        db.from("swaps").select("*").eq("month", month).order("created_at", { ascending: false }),
      );
      return (data ?? []).map(toSwap);
    },

    async createSwap(input: {
      month: MonthStr;
      assignmentId: string;
      role: SwapRole;
      fromId: string;
      toId: string | null;
      note: string;
    }) {
      const inserted = await requireOk(
        db
          .from("swaps")
          .insert({
            month: input.month,
            assignment_id: input.assignmentId,
            role: input.role,
            from_id: input.fromId,
            to_id: input.toId,
            status: "open",
            note: input.note,
          })
          .select("*")
          .single(),
      );
      return toSwap(inserted);
    },

    async acceptSwap(sid: string, acceptorId: string) {
      const swap = await requireOk(
        db.from("swaps").select("*").eq("id", sid).single(),
      );
      if (!swap || swap.status !== "open") return;
      const patch =
        swap.role === "primary" ? { primary_id: acceptorId } : { backup_id: acceptorId };
      await requireOk(
        db.from("assignments").update(patch).eq("id", swap.assignment_id).select(),
      );
      await requireOk(
        db
          .from("swaps")
          .update({ status: "accepted", to_id: acceptorId })
          .eq("id", sid)
          .select(),
      );
    },

    async cancelSwap(sid: string) {
      await requireOk(
        db.from("swaps").update({ status: "cancelled" }).eq("id", sid).eq("status", "open").select(),
      );
    },
  };
}

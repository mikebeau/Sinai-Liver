import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { DateStr, MonthStr } from "../dates";
import type {
  Assignment,
  AvailabilityEntry,
  Person,
  PersonMonth,
  Preference,
  Role,
  ScheduleMeta,
  SwapRequest,
  SwapRole,
} from "../types";
import { isRole } from "../types";
import type { Repo } from "./repo";

// Supabase/Postgres implementation. Uses the service-role key, so this module
// must only ever be imported from server-side code. Table schema lives in
// supabase/schema.sql.

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function toPerson(r: any): Person {
  // `roles` is a text[] in Postgres. Guard against nulls from rows written
  // before the column existed, and never hand back an empty role list.
  const roles = (Array.isArray(r.roles) ? r.roles : []).filter(isRole) as Role[];
  return {
    id: r.id,
    name: r.name,
    roles: roles.length ? roles : ["monitor"],
    active: r.active !== false,
  };
}
function toAvailability(r: any): AvailabilityEntry {
  return {
    personId: r.person_id,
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
    async listPeople() {
      const data = await requireOk(db.from("people").select("*").order("name"));
      return (data ?? []).map(toPerson);
    },

    async getOrCreatePerson(rawName: string, roles?: Role[]) {
      const name = normalizeName(rawName);
      const found = await requireOk(
        db.from("people").select("*").ilike("name", name).limit(1),
      );
      if (found && found.length) {
        const person = toPerson(found[0]);
        // Adding a role never takes one away — someone who covers both jobs
        // must keep both when either sheet is imported.
        const merged = [...new Set([...person.roles, ...(roles ?? [])])];
        if (merged.length !== person.roles.length) {
          await requireOk(db.from("people").update({ roles: merged }).eq("id", person.id).select());
          return { ...person, roles: merged };
        }
        return person;
      }
      const inserted = await requireOk(
        db
          .from("people")
          .insert({ name, roles: roles?.length ? [...new Set(roles)] : ["monitor"], active: true })
          .select("*")
          .single(),
      );
      return toPerson(inserted);
    },

    async getPerson(pid: string) {
      const { data, error } = await db.from("people").select("*").eq("id", pid).maybeSingle();
      if (error) throw error;
      return data ? toPerson(data) : null;
    },

    async ensurePerson(pid: string, name: string, roles?: Role[]) {
      await requireOk(
        db
          .from("people")
          .upsert(
            {
              id: pid,
              name,
              roles: roles?.length ? [...new Set(roles)] : ["monitor"],
              active: true,
            },
            { onConflict: "id", ignoreDuplicates: true },
          )
          .select(),
      );
    },

    async updatePerson(pid, patch) {
      const row: Record<string, unknown> = {};
      if (patch.name !== undefined) row.name = normalizeName(patch.name);
      if (patch.roles !== undefined && patch.roles.length > 0) {
        row.roles = [...new Set(patch.roles)];
      }
      if (patch.active !== undefined) row.active = patch.active;
      if (Object.keys(row).length === 0) return;
      await requireOk(db.from("people").update(row).eq("id", pid).select());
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

    async getPersonAvailability(month: MonthStr, personId: string) {
      const data = await requireOk(
        db.from("availability").select("*").eq("month", month).eq("person_id", personId),
      );
      return (data ?? []).map(toAvailability);
    },

    async savePersonAvailability(
      month: MonthStr,
      personId: string,
      entries: { date: DateStr; shiftKey: string; preference: Preference }[],
      shiftKeys?: string[],
    ) {
      const del = db
        .from("availability")
        .delete()
        .eq("month", month)
        .eq("person_id", personId);
      // Scoping the delete to one role's shift keys lets someone save their
      // monitor grid without clearing their perfusionist answers.
      await requireOk((shiftKeys ? del.in("shift_key", shiftKeys) : del).select());
      if (entries.length) {
        await requireOk(
          db.from("availability").insert(
            entries.map((e) => ({
              person_id: personId,
              month,
              date: e.date,
              shift_key: e.shiftKey,
              preference: e.preference,
            })),
          ).select(),
        );
      }
    },

    async getPersonMonth(month: MonthStr, personId: string) {
      const { data, error } = await db
        .from("person_months")
        .select("*")
        .eq("month", month)
        .eq("person_id", personId)
        .maybeSingle();
      if (error) throw error;
      return data
        ? { personId: data.person_id, month: data.month, maxShifts: data.max_shifts }
        : null;
    },

    async listPersonMonths(month: MonthStr) {
      const data = await requireOk(db.from("person_months").select("*").eq("month", month));
      return (data ?? []).map((r: { person_id: string; month: string; max_shifts: number }) => ({
        personId: r.person_id,
        month: r.month,
        maxShifts: r.max_shifts,
      })) as PersonMonth[];
    },

    async setMaxShifts(month: MonthStr, personId: string, maxShifts: number) {
      await requireOk(
        db
          .from("person_months")
          .upsert(
            { person_id: personId, month, max_shifts: maxShifts },
            { onConflict: "person_id,month" },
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

    async getSwap(id: string) {
      const data = await requireOk(
        db.from("swaps").select("*").eq("id", id).maybeSingle(),
      );
      return data ? toSwap(data) : null;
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

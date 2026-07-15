import type { Repo } from "./repo";
import { memoryRepo } from "./memory";
import { createSupabaseRepo } from "./supabase";

// Picks the storage backend based on environment. If Supabase credentials are
// present we use Postgres; otherwise we fall back to the in-memory store so the
// app runs locally with zero setup.

let cached: Repo | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
}

export function getRepo(): Repo {
  if (cached) return cached;
  if (isSupabaseConfigured()) {
    cached = createSupabaseRepo(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    );
  } else {
    cached = memoryRepo;
  }
  return cached;
}

export type { Repo };

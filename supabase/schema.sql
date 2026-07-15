-- Liver Monitoring Scheduler — database schema
-- Run this in the Supabase SQL editor (or `psql`) once when setting up.
-- Safe to re-run: uses IF NOT EXISTS everywhere.

create extension if not exists "pgcrypto";

-- People. Identity is just a name (case-insensitive uniqueness enforced below).
create table if not exists monitors (
  id   uuid primary key default gen_random_uuid(),
  name text not null
);
create unique index if not exists monitors_name_lower_idx on monitors (lower(name));

-- Holiday dates. A date present here uses the weekend (2-shift) schedule.
create table if not exists holidays (
  date date primary key
);

-- Stated availability. One row per cell a monitor actively marked. Missing row
-- means "unavailable".
create table if not exists availability (
  id         uuid primary key default gen_random_uuid(),
  monitor_id uuid not null references monitors(id) on delete cascade,
  month      text not null,               -- 'YYYY-MM'
  date       date not null,
  shift_key  text not null,
  preference text not null check (preference in ('want','flexible')),
  unique (monitor_id, date, shift_key)
);
create index if not exists availability_month_idx on availability (month);

-- Per-monitor monthly cap on shifts.
create table if not exists monitor_months (
  monitor_id uuid not null references monitors(id) on delete cascade,
  month      text not null,
  max_shifts int  not null default 0,
  primary key (monitor_id, month)
);

-- The master schedule: one row per shift slot that has been assigned.
create table if not exists assignments (
  id         uuid primary key default gen_random_uuid(),
  month      text not null,
  date       date not null,
  shift_key  text not null,
  primary_id uuid references monitors(id) on delete set null,
  backup_id  uuid references monitors(id) on delete set null,
  unique (month, date, shift_key)
);
create index if not exists assignments_month_idx on assignments (month);

-- Draft vs published state per month.
create table if not exists schedule_meta (
  month      text primary key,
  status     text not null default 'draft' check (status in ('draft','published')),
  updated_at timestamptz not null default now()
);

-- Shift swap / giveaway requests.
create table if not exists swaps (
  id            uuid primary key default gen_random_uuid(),
  month         text not null,
  assignment_id uuid not null references assignments(id) on delete cascade,
  role          text not null check (role in ('primary','backup')),
  from_id       uuid not null references monitors(id) on delete cascade,
  to_id         uuid references monitors(id) on delete set null,
  status        text not null default 'open' check (status in ('open','accepted','cancelled')),
  note          text not null default '',
  created_at    timestamptz not null default now()
);
create index if not exists swaps_month_idx on swaps (month);

-- Note on security: this app talks to Postgres exclusively through the
-- service-role key on the server (Next.js route handlers / server actions).
-- The anon key is never used for data access, so Row Level Security is not
-- required for correctness here. If you later expose tables to the browser,
-- enable RLS and add policies.

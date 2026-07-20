-- Liver Monitoring Scheduler — database schema
-- Run this in the Supabase SQL editor (or `psql`) once when setting up.
-- Safe to re-run: uses IF NOT EXISTS everywhere.

create extension if not exists "pgcrypto";

-- People on the rota — monitors, perfusionists, or both. Identity is just a
-- name (case-insensitive uniqueness enforced below). `roles` says which shifts
-- they can be scheduled for; `active` is the standing on/off switch the
-- coordinator flips when someone joins or leaves.
create table if not exists people (
  id     uuid primary key default gen_random_uuid(),
  name   text not null,
  roles  text[] not null default '{monitor}',
  active boolean not null default true
);
create unique index if not exists people_name_lower_idx on people (lower(name));

-- Holiday dates. A date present here uses the weekend (2-shift) schedule.
create table if not exists holidays (
  date date primary key
);

-- Stated availability. One row per cell someone actively marked. Missing row
-- means "unavailable". The shift key implies which role the slot belongs to.
create table if not exists availability (
  id         uuid primary key default gen_random_uuid(),
  person_id  uuid not null references people(id) on delete cascade,
  month      text not null,               -- 'YYYY-MM'
  date       date not null,
  shift_key  text not null,
  preference text not null check (preference in ('want','flexible')),
  unique (person_id, date, shift_key)
);
create index if not exists availability_month_idx on availability (month);

-- Per-person monthly cap on shifts.
create table if not exists person_months (
  person_id  uuid not null references people(id) on delete cascade,
  month      text not null,
  max_shifts int  not null default 0,
  primary key (person_id, month)
);

-- The master schedule: one row per shift slot that has been assigned. Covers
-- both roles — monitor slots use the wd_*/we_* keys, perfusionists pf_*.
create table if not exists assignments (
  id         uuid primary key default gen_random_uuid(),
  month      text not null,
  date       date not null,
  shift_key  text not null,
  primary_id uuid references people(id) on delete set null,
  backup_id  uuid references people(id) on delete set null,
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
  from_id       uuid not null references people(id) on delete cascade,
  to_id         uuid references people(id) on delete set null,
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

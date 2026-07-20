-- Migration: monitors -> people, with roles and an active flag.
--
-- Run this once in Supabase → SQL Editor on a database created before
-- perfusionists became schedulable people. Fresh installs get the new shape
-- from schema.sql and can skip this file. Safe to re-run.
--
-- It supersedes the earlier add-perfusionists.sql: perfusionist cover is no
-- longer a separate free-text table, it's ordinary assignments against people
-- with the 'perfusionist' role. The old table is dropped at the end — if you
-- already imported perfusionist names into it, re-import that workbook
-- afterwards to recreate them as real people.

begin;

-- 1. monitors -> people, plus the two new columns.
alter table if exists monitors rename to people;

alter table if exists people add column if not exists roles  text[]  not null default '{monitor}';
alter table if exists people add column if not exists active boolean not null default true;

alter index if exists monitors_name_lower_idx rename to people_name_lower_idx;

-- 2. monitor_id -> person_id everywhere. RENAME COLUMN has no IF EXISTS, so
--    check the catalog first to keep this re-runnable.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'availability' and column_name = 'monitor_id'
  ) then
    alter table availability rename column monitor_id to person_id;
  end if;
end $$;

alter table if exists monitor_months rename to person_months;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'person_months' and column_name = 'monitor_id'
  ) then
    alter table person_months rename column monitor_id to person_id;
  end if;
end $$;

-- 3. Perfusionist cover now lives in `assignments` like every other shift.
drop table if exists perfusionist_assignments;

commit;

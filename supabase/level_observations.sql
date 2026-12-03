-- ============================================================================
-- FGBMFI Nigeria LOF — Submission Comments + Level Observations
-- Run once in Supabase -> SQL Editor. Safe to re-run.
--
-- WHAT IT PROVIDES
--   1. event_reports.remarks          -> the officer's comment on one submission
--   2. public.level_observations      -> the level's monthly summary observation,
--                                        one row per unit per calendar month.
--                                        The Reports page renders it as the last
--                                        row of that level's report.
--
-- DEPLOY ORDER
--   Run this script BEFORE deploying the build that writes these fields.
--   Reads are tolerant (the app falls back to "no observations"), and event
--   submissions retry without the comment if the column is missing. Level
--   observations still need the table, so run this first.
--
-- SECURITY MODEL
--   Reads follow the same downward scope as reports:
--     National Admin -> everything, everyone else -> own unit + subtree.
--   Writes are restricted to the officer currently posted at the unit
--   (the "submitting officer only" rule). Admins and view-only roles are
--   read-only here.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 0. Helpers used by the policies.
--    Canonical definitions live in profiles_rls_scoping.sql (STEP A) and
--    admin_update_login_email.sql. Re-declaring them keeps this script
--    standalone; `create or replace` is harmless when they already exist.
-- ----------------------------------------------------------------------------
create or replace function public.current_profile_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.role from public.profiles p where p.id = auth.uid();
$$;

create or replace function public.current_profile_unit()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.unit_id from public.profiles p where p.id = auth.uid();
$$;

create or replace function public.unit_in_scope(p_unit text, p_scope text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with recursive edges as (
    select upper(trim(id)) as id, upper(trim(area_id)) as parent
      from public.chapters where area_id is not null
    union all
    select upper(trim(id)), upper(trim(zone_id))
      from public.areas where zone_id is not null
    union all
    select upper(trim(id)), upper(trim(district_id))
      from public.zones where district_id is not null
    union all
    select upper(trim(id)), upper(trim(region_id))
      from public.districts where region_id is not null
    union all
    select upper(trim(id)), 'NATIONAL'
      from public.regions
  ),
  walk as (
    select upper(trim(p_unit)) as id
    union
    select e.parent from edges e join walk w on e.id = w.id
  )
  select exists (select 1 from walk where id = upper(trim(p_scope)));
$$;

revoke all on function public.current_profile_role() from public;
revoke all on function public.current_profile_unit() from public;
revoke all on function public.unit_in_scope(text, text) from public;
grant execute on function public.current_profile_role() to authenticated;
grant execute on function public.current_profile_unit() to authenticated;
grant execute on function public.unit_in_scope(text, text) to authenticated;


-- ----------------------------------------------------------------------------
-- 1. Per-submission comments
--    Nullable and unconstrained at the DB level: old rows and old clients keep
--    working, and numeric aggregation never sees this column.
-- ----------------------------------------------------------------------------
alter table public.event_reports
  add column if not exists remarks text;

comment on column public.event_reports.remarks is
  'Optional officer comment/observation for this single submission.';


-- ----------------------------------------------------------------------------
-- 2. Level observations (one per unit per month)
-- ----------------------------------------------------------------------------
create table if not exists public.level_observations (
  id            uuid primary key default gen_random_uuid(),
  unit_id       text not null,
  author_id     uuid not null references public.profiles(id),
  author_name   text not null default '',
  officer_role  text not null,
  period_month  date not null,
  remarks       text not null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint level_observations_unit_upper check (unit_id = upper(btrim(unit_id))),
  constraint level_observations_month_first
    check (extract(day from period_month) = 1),
  constraint level_observations_remarks_len
    check (length(btrim(remarks)) between 1 and 4000),
  constraint level_observations_unit_month_unique unique (unit_id, period_month)
);

comment on table public.level_observations is
  'Monthly summary observation written by the officer posted at a unit. Shown as the final row of that level''s report.';

create index if not exists level_observations_unit_month_idx
  on public.level_observations (unit_id, period_month desc);

alter table public.level_observations enable row level security;

drop policy if exists "level_observations_select" on public.level_observations;
create policy "level_observations_select" on public.level_observations
  for select
  to authenticated
  using (
    public.current_profile_role() = 'National Admin'
    or public.unit_in_scope(unit_id, public.current_profile_unit())
  );

drop policy if exists "level_observations_insert" on public.level_observations;
create policy "level_observations_insert" on public.level_observations
  for insert
  to authenticated
  with check (
    author_id = auth.uid()
    and unit_id = upper(btrim(public.current_profile_unit()))
    and public.current_profile_role() in (
      'National President (NP)',
      'Regional Vice President (RVP)',
      'District Coordinator (DC)',
      'National Director (ND)',
      'Field Representative (FR)',
      'Chapter President (CP)'
    )
  );

drop policy if exists "level_observations_update" on public.level_observations;
create policy "level_observations_update" on public.level_observations
  for update
  to authenticated
  using (
    unit_id = upper(btrim(public.current_profile_unit()))
    and public.current_profile_role() in (
      'National President (NP)',
      'Regional Vice President (RVP)',
      'District Coordinator (DC)',
      'National Director (ND)',
      'Field Representative (FR)',
      'Chapter President (CP)'
    )
  )
  with check (
    author_id = auth.uid()
    and unit_id = upper(btrim(public.current_profile_unit()))
  );

drop policy if exists "level_observations_delete" on public.level_observations;
create policy "level_observations_delete" on public.level_observations
  for delete
  to authenticated
  using (
    unit_id = upper(btrim(public.current_profile_unit()))
    and public.current_profile_role() in (
      'National President (NP)',
      'Regional Vice President (RVP)',
      'District Coordinator (DC)',
      'National Director (ND)',
      'Field Representative (FR)',
      'Chapter President (CP)'
    )
  );

revoke all on public.level_observations from anon;
grant select, insert, update, delete on public.level_observations to authenticated;


-- ----------------------------------------------------------------------------
-- 3. updated_at maintenance
-- ----------------------------------------------------------------------------
create or replace function public.touch_level_observations()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists level_observations_touch on public.level_observations;
create trigger level_observations_touch
  before update on public.level_observations
  for each row execute function public.touch_level_observations();


-- ----------------------------------------------------------------------------
-- 4. Refresh PostgREST so the new column/table appear immediately
-- ----------------------------------------------------------------------------
notify pgrst, 'reload schema';


-- ----------------------------------------------------------------------------
-- 5. Verification (read-only)
-- ----------------------------------------------------------------------------
-- select column_name, data_type, is_nullable
--   from information_schema.columns
--  where table_schema = 'public'
--    and table_name = 'event_reports'
--    and column_name = 'remarks';
--
-- select policyname, cmd, roles
--   from pg_policies
--  where schemaname = 'public' and tablename = 'level_observations'
--  order by cmd;
-- Expect four policies: SELECT, INSERT, UPDATE, DELETE.
--
-- select count(*) from public.level_observations;
-- Expect 0 immediately after this script.


-- ============================================================================
-- ROLLBACK (only if something is wrong)
-- ----------------------------------------------------------------------------
-- drop table if exists public.level_observations;
-- alter table public.event_reports drop column if exists remarks;
-- ============================================================================

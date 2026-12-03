-- ============================================================================
-- FGBMFI Nigeria LOF — Year-End Scoped Wipe (reports + level observations)
-- Run once in Supabase -> SQL Editor. Safe to re-run.
--
-- WHY THIS EXISTS
-- The year-end console removes event reports and the comments attached to them.
-- Monthly level observations live in their own table (one row per unit/month),
-- so the wipe must remove the matching observations too — in the same
-- transaction, and with an explicit authorization check. The previous
-- client-side delete could not touch observations (only the posting officer may
-- delete one) and was not transactional.
--
-- WHAT IT PROVIDES
--   public.admin_wipe_scope(p_scope_unit, p_from_year, p_to_year) -> jsonb
--   Deletes, in one transaction, for the scope unit and all descendants:
--     - event_reports where date_of_event is inside the year range
--     - level_observations where period_month is inside the year range
--   Returns {"reports": n, "observations": n}.
--
-- SECURITY
--   SECURITY DEFINER, but the caller is re-checked against public.profiles:
--     National Admin            -> any scope (including NATIONAL)
--     Regional/District Admin   -> own unit and subtree only
--   The function owner (postgres) bypasses RLS, so no broad DELETE policy is
--   needed on level_observations and admins stay read-only in the client API.
--
-- DEPENDS ON
--   supabase/level_observations.sql (event_reports.remarks + level_observations)
--   public.unit_in_scope() from admin_update_login_email.sql / level_observations.sql
-- ============================================================================

create or replace function public.admin_wipe_scope(
  p_scope_unit text,
  p_from_year integer,
  p_to_year integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_role         text;
  caller_unit         text;
  scope_unit          text := upper(btrim(coalesce(p_scope_unit, 'NATIONAL')));
  scope_ids           text[] := array[]::text[];
  from_date           date;
  to_date             date;
  reports_removed     integer := 0;
  observations_removed integer := 0;
begin
  if p_from_year is null or p_to_year is null or p_from_year > p_to_year then
    raise exception 'Invalid year range: % to %', p_from_year, p_to_year;
  end if;

  from_date := make_date(p_from_year, 1, 1);
  to_date   := make_date(p_to_year, 12, 31);

  -- Caller identity and role, read from the database (never trusted from the client).
  select p.role, p.unit_id
    into caller_role, caller_unit
    from public.profiles p
   where p.id = auth.uid();

  if caller_role is null
     or caller_role not in ('National Admin', 'Regional Admin', 'District Admin') then
    raise exception 'Access denied: only National, Regional or District Admins may wipe reporting data.';
  end if;

  if scope_unit = '' or scope_unit = 'ALL' then
    scope_unit := 'NATIONAL';
  end if;

  if caller_role <> 'National Admin'
     and not public.unit_in_scope(scope_unit, caller_unit) then
    raise exception 'Access denied: that scope is outside your jurisdiction.';
  end if;

  -- Resolve the scope unit and all of its descendants (same fixed tree as unit_in_scope).
  with recursive edges as (
    select upper(btrim(id)) as id, 'NATIONAL'::text as parent
      from public.regions
    union all
    select upper(btrim(id)), upper(btrim(region_id))
      from public.districts where region_id is not null
    union all
    select upper(btrim(id)), upper(btrim(district_id))
      from public.zones where district_id is not null
    union all
    select upper(btrim(id)), upper(btrim(zone_id))
      from public.areas where zone_id is not null
    union all
    select upper(btrim(id)), upper(btrim(area_id))
      from public.chapters where area_id is not null
  ),
  tree as (
    select scope_unit as id
    union
    select e.id from edges e join tree t on e.parent = t.id
  )
  select coalesce(array_agg(id), array[]::text[])
    into scope_ids
    from tree;

  -- One transaction: both deletes succeed or neither does.
  delete from public.event_reports
   where unit_id = any(scope_ids)
     and date_of_event between from_date and to_date;
  get diagnostics reports_removed = row_count;

  delete from public.level_observations
   where unit_id = any(scope_ids)
     and period_month between from_date and to_date;
  get diagnostics observations_removed = row_count;

  return jsonb_build_object(
    'reports', reports_removed,
    'observations', observations_removed
  );
end;
$$;

revoke all on function public.admin_wipe_scope(text, integer, integer) from public;
grant execute on function public.admin_wipe_scope(text, integer, integer) to authenticated;


-- ----------------------------------------------------------------------------
-- Verification (read-only). Run BEFORE and AFTER a wipe to compare.
-- ----------------------------------------------------------------------------
-- select count(*) as reports
--   from public.event_reports
--  where unit_id = 'LAG-METRO-01'
--    and date_of_event between '2026-01-01' and '2026-12-31';
--
-- select count(*) as observations
--   from public.level_observations
--  where unit_id = 'LAG-METRO-01'
--    and period_month between '2026-01-01' and '2026-12-31';


-- ============================================================================
-- ROLLBACK (only if something is wrong)
-- ----------------------------------------------------------------------------
-- drop function if exists public.admin_wipe_scope(text, integer, integer);
-- ============================================================================

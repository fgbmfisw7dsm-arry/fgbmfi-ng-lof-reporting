-- ============================================================================
-- FGBMFI Nigeria LOF — Login Email Administration
-- Run once in Supabase -> SQL Editor. Safe to re-run.
--
-- WHY THIS EXISTS
-- Login is resolved in two places:
--   1. AuthProvider.login() looks up public.profiles.email from the username.
--   2. Supabase Auth validates that email against auth.users.email.
-- Before this script nothing ever wrote auth.users.email, so editing an
-- officer's email in the Admin Portal updated only the profile row and locked
-- the officer out of their own account. Archiving had the mirror problem: the
-- original address stayed bound inside auth.users, which is why "already
-- registered in Supabase Auth" appeared when re-adding a former officer.
--
-- WHAT IT PROVIDES
--   public.unit_in_scope(unit, scope)        -> hierarchy test for authorization
--   public.admin_update_login_email(uuid,text) -> updates auth + profiles atomically
--
-- The caller's identity is never trusted from the browser: both functions read
-- auth.uid() and re-check the admin role in the database.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Hierarchy helper: is `p_unit` equal to or below `p_scope`?
--    Works for the fixed NATIONAL -> region -> district -> zone -> area -> chapter
--    tree. `union` (not `union all`) keeps the walk cycle-safe.
-- ----------------------------------------------------------------------------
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

revoke all on function public.unit_in_scope(text, text) from public;
grant execute on function public.unit_in_scope(text, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Admin-only login email change.
--    Updates auth.users, auth.identities (provider = 'email') and profiles in a
--    single transaction so the two can never drift apart.
--
--    The user's UUID never changes, so report linkage, RLS and the officer's
--    current session are unaffected. Only their NEXT sign-in uses the new
--    address. The admin vouches for the address, so it is marked confirmed.
-- ----------------------------------------------------------------------------
create or replace function public.admin_update_login_email(target_user_id uuid, new_email text)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  normalized_email text := lower(trim(coalesce(new_email, '')));
  caller_role      text;
  caller_unit      text;
  target_unit      text;
begin
  if normalized_email = ''
     or normalized_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Invalid email address: %', coalesce(new_email, '(empty)');
  end if;

  -- Caller must be an administrator, verified in the database.
  select p.role, p.unit_id
    into caller_role, caller_unit
    from public.profiles p
   where p.id = auth.uid();

  if caller_role is null
     or caller_role not in ('National Admin', 'Regional Admin', 'District Admin') then
    raise exception 'Access denied: only National, Regional or District Admins may change a login email.';
  end if;

  select p.unit_id into target_unit from public.profiles p where p.id = target_user_id;

  if target_unit is null then
    raise exception 'Target profile not found: %', target_user_id;
  end if;

  if caller_role <> 'National Admin'
     and not public.unit_in_scope(target_unit, caller_unit) then
    raise exception 'Access denied: that officer is outside your jurisdiction.';
  end if;

  -- a) The actual login identity used by signInWithPassword().
  update auth.users
     set email                    = normalized_email,
         email_confirmed_at       = coalesce(email_confirmed_at, now()),
         email_change_confirm_status = 0,
         updated_at               = now()
   where id = target_user_id;

  if not found then
    raise exception 'No cloud authentication record exists for this officer.';
  end if;

  -- b) The email identity row, so password sign-in keeps resolving.
  update auth.identities
     set identity_data = jsonb_set(coalesce(identity_data, '{}'::jsonb),
                                   '{email}', to_jsonb(normalized_email)),
         updated_at    = now()
   where user_id = target_user_id
     and provider = 'email';

  -- c) The application profile, so username lookup returns the new address.
  update public.profiles
     set email = normalized_email
   where id = target_user_id;
end;
$$;

revoke all on function public.admin_update_login_email(uuid, text) from public;
grant execute on function public.admin_update_login_email(uuid, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Verification (read-only)
-- ----------------------------------------------------------------------------
-- select p.id, p.name, p.email as profile_email, u.email as auth_email
--   from public.profiles p
--   join auth.users u on u.id = p.id
--  where lower(p.email) <> lower(u.email);
-- Expect zero rows after this script is deployed.
-- ============================================================================
-- 4. RLS RECOMMENDATION (review before running — deliberately left commented)
--
-- The Admin Portal now clamps every registry query to the signed-in admin's
-- subtree, but that is a UX/perf layer. RLS is the only real gate.
--
-- Inspect what exists first:
--   select policyname, cmd, qual from pg_policies
--    where schemaname = 'public' and tablename = 'profiles';
--
-- Then, if `profiles` SELECT is currently open to all authenticated users,
-- replace it with the scoped policy below (adjust/drop the old policy name):
--
-- drop policy if exists "profiles_select_all" on public.profiles;
--
-- create policy "profiles_select_scoped" on public.profiles
--   for select to authenticated
--   using (
--     id = auth.uid()
--     or exists (
--       select 1 from public.profiles me
--        where me.id = auth.uid()
--          and (
--            me.role = 'National Admin'
--            or (
--              me.role in ('Regional Admin', 'District Admin')
--              and public.unit_in_scope(profiles.unit_id, me.unit_id)
--            )
--          )
--     )
--   );
-- ============================================================================

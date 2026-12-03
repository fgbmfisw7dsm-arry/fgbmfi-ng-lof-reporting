-- ============================================================================
-- FGBMFI Nigeria LOF — Scope the `profiles` table to the admin's jurisdiction
--
-- STATUS: run STEP A now. Run STEP B only AFTER the matching app build is live.
--
-- Why the ordering matters
-- ------------------------
-- `AuthProvider.login()` resolves a username to an email BEFORE the user is
-- authenticated, i.e. as the `anon` role. If the permissive SELECT policy is
-- removed before the app calls `resolve_login_email()`, every username login
-- fails with "Username not found". STEP A adds the function (no policy change),
-- so the old app keeps working; deploy the app, then run STEP B.
--
-- STEP A  -> safe with the currently deployed app. No access change.
-- STEP B  -> removes the unrestricted SELECT policy and revokes anon reads.
--
-- Policies are PERMISSIVE and OR together in PostgreSQL: adding a scoped policy
-- next to the old open one changes nothing. STEP B therefore drops the open
-- policy first. It only drops SELECT policies whose qualifier is always-true, so
-- any already-restricted policy is left alone.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- STEP A — Username login without reading the table
-- ----------------------------------------------------------------------------
create or replace function public.resolve_login_email(p_username text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.email
    from public.profiles p
   where lower(btrim(p.username)) = lower(btrim(p_username))
     and p.role <> 'Former Officer'
     and lower(coalesce(p.email, '')) not like '%@archived.lof'
   limit 1;
$$;

revoke all on function public.resolve_login_email(text) from public;
grant execute on function public.resolve_login_email(text) to anon, authenticated;

-- Helpers used by the policy. They are SECURITY DEFINER so the policy can read
-- the caller's own row without triggering "infinite recursion detected in
-- policy for relation profiles" (a policy may not query its own table directly).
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

revoke all on function public.current_profile_role() from public;
revoke all on function public.current_profile_unit() from public;
grant execute on function public.current_profile_role() to authenticated;
grant execute on function public.current_profile_unit() to authenticated;

-- Confirm STEP A worked (should return an email for a known username):
-- select public.resolve_login_email('some.username');


-- ============================================================================
-- STEP B — run only after the new build is live on Vercel
-- ============================================================================

-- 0. Look at what exists first.
-- select policyname, cmd, roles, qual
--    from pg_policies
--   where schemaname = 'public' and tablename = 'profiles'
--   order by cmd, policyname;

-- 1. Drop unrestricted SELECT policies on profiles.
do $$
declare
  pol record;
  dropped int := 0;
begin
  for pol in
    select policyname
      from pg_policies
     where schemaname = 'public'
       and tablename  = 'profiles'
       and cmd        = 'SELECT'
       and (qual is null or lower(btrim(qual)) in ('true', '(true)', 'true::boolean'))
  loop
    execute format('drop policy %I on public.profiles', pol.policyname);
    dropped := dropped + 1;
    raise notice 'Dropped unrestricted SELECT policy: %', pol.policyname;
  end loop;

  raise notice 'Unrestricted SELECT policies dropped: %', dropped;
end $$;

-- 2. Scoped SELECT policy: your own row, or an officer inside your subtree.
drop policy if exists "profiles_select_scoped" on public.profiles;
create policy "profiles_select_scoped" on public.profiles
  for select
  to authenticated
  using (
    id = auth.uid()
    or public.current_profile_role() = 'National Admin'
    or (
      public.current_profile_role() in ('Regional Admin', 'District Admin')
      and public.unit_in_scope(profiles.unit_id, public.current_profile_unit())
    )
  );

-- 3. No anonymous reads at all — login now goes through resolve_login_email().
revoke select on public.profiles from anon;

-- 4. Verify.
-- select policyname, cmd, roles, qual
--    from pg_policies
--   where schemaname = 'public' and tablename = 'profiles'
--   order by cmd, policyname;
-- Expect exactly one SELECT policy (profiles_select_scoped) and no anon access.

-- ============================================================================
-- ROLLBACK (only if something is wrong)
-- ----------------------------------------------------------------------------
-- drop policy if exists "profiles_select_scoped" on public.profiles;
-- create policy "profiles_select_all" on public.profiles
--   for select to anon, authenticated using (true);
-- grant select on public.profiles to anon;
-- ============================================================================

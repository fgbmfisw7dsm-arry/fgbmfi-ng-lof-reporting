-- ============================================================================
-- FGBMFI Nigeria LOF — Release login emails held by archived officers
--
-- Background
-- ----------
-- Archiving used to rewrite only `profiles.email`; `auth.users.email` kept the
-- officer's real address. That address stayed reserved by Auth, so re-adding the
-- same person failed with "already registered in Supabase Auth".
--
-- This script rebinds the AUTH identity of archived profiles to their archived
-- placeholder. It never touches an active officer, so live logins are unaffected.
--
-- Run the preview first. Everything below is inside one transaction: if any
-- statement fails, nothing changes.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 1. PREVIEW — nothing is modified by this section
-- ----------------------------------------------------------------------------

-- 1a. Archived profiles whose auth email still points at the real address.
select p.id,
       p.name,
       p.email              as profile_email,
       u.email              as auth_email
  from public.profiles p
  join auth.users u on u.id = p.id
 where (p.role = 'Former Officer' or lower(coalesce(p.email, '')) like '%@archived.lof')
   and lower(coalesce(u.email, '')) <> lower(coalesce(p.email, ''))
 order by p.name;

-- 1b. Legacy archives: role is Former Officer but the profile still holds the
--     real address (created before the current archive flow existed).
select p.id, p.name, p.email, p.username
  from public.profiles p
 where p.role = 'Former Officer'
   and lower(coalesce(p.email, '')) not like '%@archived.lof'
 order by p.name;

-- 1c. Any drift on ACTIVE officers — reported only, never auto-repaired here.
--     For an active officer the working login is auth.users.email, so rewriting
--     it could break a login that currently works. Fix those individually.
select p.id, p.name, p.email as profile_email, u.email as auth_email
  from public.profiles p
  join auth.users u on u.id = p.id
 where p.role <> 'Former Officer'
   and lower(coalesce(p.email, '')) not like '%@archived.lof'
   and lower(coalesce(u.email, '')) <> lower(coalesce(p.email, ''))
 order by p.name;


-- ----------------------------------------------------------------------------
-- 2. APPLY — archived officers only
-- ----------------------------------------------------------------------------
begin;

-- 2a. Safety: make sure no two archived profiles would end up on the same
--     address. Aborts the whole transaction if it would.
do $$
declare
  duplicates int;
begin
  select count(*) into duplicates
    from (
      select lower(p.email)
        from public.profiles p
       where p.role = 'Former Officer'
          or lower(coalesce(p.email, '')) like '%@archived.lof'
       group by lower(p.email)
      having count(*) > 1
    ) d;

  if duplicates > 0 then
    raise exception 'Aborting: % archived profile email address(es) are duplicated. Resolve these first.', duplicates;
  end if;
end $$;

-- 2b. Legacy archives: give them a placeholder identity.
update public.profiles p
   set email    = 'deleted_' || replace(p.id::text, '-', '') || '@archived.lof',
       username = 'deleted_' || replace(p.id::text, '-', '')
 where p.role = 'Former Officer'
   and lower(coalesce(p.email, '')) not like '%@archived.lof';

-- 2c. Repoint every archived AUTH identity at the archived profile address.
update auth.users u
   set email      = p.email,
       updated_at = now()
  from public.profiles p
 where p.id = u.id
   and p.email is not null
   and lower(p.email) like '%@archived.lof'
   and lower(coalesce(u.email, '')) <> lower(p.email);

-- 2d. Keep the email identity row in step.
update auth.identities i
   set identity_data = jsonb_set(coalesce(i.identity_data, '{}'::jsonb),
                                 '{email}', to_jsonb(p.email)),
       updated_at    = now()
  from public.profiles p
 where p.id = i.user_id
   and i.provider = 'email'
   and p.email is not null
   and lower(p.email) like '%@archived.lof';

commit;


-- ----------------------------------------------------------------------------
-- 3. VERIFY — expect zero rows
-- ----------------------------------------------------------------------------
-- Archived profiles whose auth email still differs from the profile:
-- select p.id, p.name, p.email, u.email
--   from public.profiles p join auth.users u on u.id = p.id
--  where p.role = 'Former Officer'
--    and lower(coalesce(u.email,'')) <> lower(coalesce(p.email,''));
-- ============================================================================

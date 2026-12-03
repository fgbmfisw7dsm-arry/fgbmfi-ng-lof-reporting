# FGBMFI Nigeria LOF Reporting App — Implementation Plan

**Project:** FGBMFI Nigeria LOF Reporting App
**Version:** 1.0 (current baseline)
**Repository:** `fgbmfisw7dsm-arry/fgbmfi-ng-lof-reporting`
**Last Updated:** Sep 14, 2026

---

## Session Log

### Session 1 — Sep 14, 2026: Documentation + Security & Config Hardening

**Goal:** Bring the repo up to the same operational standard as the sibling FGBMFI projects (EMS / RMM / SMS-LMS), verify codebase integrity, and fix two configuration issues before the next wave of updates.

#### What Was Delivered

| Item | Type | Status |
|------|------|--------|
| `AGENTS.md` | AI operational context (stack, architecture, scoping, RBAC, conventions, security checklist) | ✅ Created |
| `ARCHITECTURE.md` | System architecture + DB design + RBAC + scoping model + v2 roadmap | ✅ Created |
| `IMPLEMENTATION_PLAN.md` | This file — feature history, session log, phased roadmap | ✅ Created |
| `README.md` | Replaced AI Studio boilerplate with project-specific usage/setup | ✅ Rewritten |
| `vite-env.d.ts` | Vite + `ImportMetaEnv` typing for `VITE_SUPABASE_*` | ✅ Created |
| `.env.example` | Committed env template (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) | ✅ Created |
| `.env.local` | Local real values (git-ignored) | ✅ Updated |
| `services/supabaseClient.ts` | Hardcoded creds → env vars + fail-fast config guard | ✅ Migrated |
| `.gitignore` | Added `exit` / `exit.pub` | ✅ Updated |
| Git index | `git rm --cached exit exit.pub` (keys untracked, remain on disk) | ✅ Done |

#### Verification
- `npm install` ✅
- `npm run lint` (tsc `--noEmit`) ✅ 0 errors
- `npm run build` ✅ (Vite 5.4.21, 468 modules; benign chunk-size warning)

#### Decisions
- Documentation follows the `fgbmfi-ems` / `fgbmfi-ng-rmm-app` pattern (same React/Vite/Supabase stack).
- SSH keys removed from git tracking **without** rotation (old key remains in commit history — rotation advisable later).
- Full `supabase_schema.sql` versioning deferred to a later session (schema inferred from `apiService`; exact DDL lives in Supabase dashboard).

#### Blockers / User Actions
- **[REQUIRED before push]** Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in **Vercel → Project → Settings → Environment Variables** (Production + Preview) using the values currently in `.env.local`.
- Provide the live Vercel URL to fill in `AGENTS.md` / `README.md`.

#### Next Steps
1. Push Session 1 changes to `origin/main` (after Vercel env vars are set).
2. Phase A hardening items below.

---

### Session 2 — Dec 3, 2026: Officer Registry Lookup + Login Email Administration + Registry Scoping

**Goal:** let an admin find one officer instantly instead of scrolling the whole registry, make a login-email change safe (it previously locked the officer out), and stop non-national admins from loading the entire national registry.

#### What Was Delivered

| Item | Type | Status |
|------|------|--------|
| `supabase/admin_update_login_email.sql` | SECURITY DEFINER RPC updating `auth.users`, `auth.identities` and `profiles` in one transaction + `unit_in_scope()` helper + commented RLS policy template | ✅ Created |
| `services/userSearch.ts` | Pure helpers: accent/case normalisation, multi-token name matching with prefix-first scoring, `buildUnitMap`, `groupUsersByDesignation` | ✅ Created |
| `components/admin/UserRegistryToolbar.tsx` | Name search (with `/` and Ctrl/⌘+K focus, `Esc` clear), designation select, live result count, scope label, clear button | ✅ Created |
| `components/ui/HighlightedText.tsx` | Word-level match highlighting | ✅ Created |
| `UserManagementSection.tsx` | Toolbar wiring, collapsible designation groups with counts, sticky header + sticky actions column, name-only filtering, unit map, email-change orchestration, scoped refreshes | ✅ Rewritten |
| `UserFormModal` (AdminModals) | Login email is editable again and gated by an explicit "Change Login Email?" confirmation | ✅ Updated |
| `apiService.getUsers/getArchivedUsers` | Optional `currentUser`; `getAllDescendantIds` clamp for Regional/District Admins; shared `mapProfile` mapper | ✅ Updated |
| `apiService.updateLoginEmail` | Calls the new RPC with friendly errors for missing function / duplicate email / out-of-scope | ✅ Added |
| `apiService.deleteUser` | Best-effort rebind of the auth email to the archived placeholder (frees the real address for reuse) | ✅ Updated |
| `AdminPage.tsx` | Passes the signed-in admin into the registry load; null-guard on context user | ✅ Updated |

#### Verification
- `npm run lint` (tsc `--noEmit`) ✅ 0 errors
- `npm run build` ✅ (Vite 5.4.21, 471 modules; pre-existing chunk-size warning only)

#### Decisions
- **Rank == Designation (`role`)** per product owner, so no new column, no migration, no `types.ts` change.
- Search is **name-only** by product decision; role/unit remain separate filter/grouping axes.
- Email change is **admin-initiated only** — no self-service email change, no verification round-trip (admin vouches for the address; `email_confirmed_at` is set).
- Auth identity is written **before** the profile row, so a failure can never leave `profiles.email` and `auth.users.email` disagreeing.
- Filtering stays client-side (data already loaded); the matcher is isolated so it can move behind a server query if pagination lands.
- RLS policy is shipped as a **commented template only** — the live policies live in the Supabase dashboard and must be reviewed before replacing.

#### Blockers / User Actions
- **[REQUIRED]** Run `supabase/admin_update_login_email.sql` in the Supabase SQL Editor. Until it is deployed, editing an email shows a "not enabled on this database" error (by design — it refuses to desync the account).
- Review `pg_policies` for `public.profiles` and apply the scoped SELECT policy in section 4 of that script if the table is currently readable by all authenticated users.
- If a former officer's real address is still bound in `auth.users` from before this session, run the RPC (or re-archive + reactivate them) to free it.

#### Next Steps
1. Deploy the SQL script and verify with the read-only query at the bottom of it (expect zero rows).
2. Confirm RLS scoping for `profiles` (client clamp is UX/perf, not the gate).
3. Phase A hardening items below.

---

### Session 3 — Dec 3, 2026: `profiles` RLS Scoping + Archived Email Release

**Goal:** close the two follow-ups from Session 2 without touching any working module.

#### What Was Delivered

| Item | Type | Status |
|------|------|--------|
| `supabase/profiles_rls_scoping.sql` | `resolve_login_email()` RPC for pre-auth username lookup; `current_profile_role()` / `current_profile_unit()` SECURITY DEFINER helpers to avoid policy self-recursion; drops only always-true SELECT policies; creates the subtree-scoped policy; revokes `anon` reads | ✅ Created |
| `supabase/release_archived_login_emails.sql` | Preview queries (auth drift, legacy archives, active-officer drift), duplicate guard, transactional rebind of archived auth identities to the placeholder | ✅ Created |
| `AuthProvider.login` | Username resolution now uses the RPC with a direct-read fallback, so it works before and after the policy change | ✅ Updated |
| `UserFormModal` + `UserManagementSection` | Unit dropdown is clamped to the admin's subtree, matching what RLS will accept | ✅ Updated |

#### Verification
- `npm run lint` (tsc `--noEmit`) ✅ 0 errors
- `npm run build` ✅

#### Decisions
- **Two-step rollout is mandatory.** Username login reads `profiles` pre-auth, so removing the open policy before the app ships the RPC would lock every username login out. STEP A (RPC only) is safe with the old build; STEP B (policy + revoke) runs after the new build is live.
- Policies are permissive and OR together, so the script drops always-true SELECT policies rather than adding a second one (which would have changed nothing).
- Policy self-lookup goes through SECURITY DEFINER functions — a policy cannot query its own table without triggering infinite recursion.
- Archived-only scope for the email release; active-officer drift is reported, never auto-repaired, because for an active officer the working login is `auth.users.email`.
- Unit dropdown clamp added because, under scoped RLS, assigning an out-of-scope unit would write the row and then fail on `RETURNING` with a misleading "Profile Sync Blocked" error.

#### Blockers / User Actions
- Run **STEP A** of `profiles_rls_scoping.sql`, deploy this build, then run **STEP B**.
- Run `release_archived_login_emails.sql` after reading its preview output.
- Rollback snippet for STEP B is at the bottom of the file.

#### Next Steps
1. Verify the scoped policy with a District Admin login (registry should show only their subtree).
2. Phase A hardening: enforce a password change after the default `123456` reset.

---

## Feature History (git log → module map)

| Module | Feature | Landed commits |
|--------|---------|----------------|
| Auth / Login | Username-or-email login, login UX, password visibility, connection reset | `11d3ad9`, `d8deaf9`, `7e3cf19`, `c1aa8ae` |
| User Management | Officer registry CRUD, archive (soft-delete), deactivate/reactivate | `f70ca26`, `d6afd87`, `6f99e2a` |
| Reports (My Reports) | Delete-my-submission, report scoping, office events reports, standardized updates | `9555bcb`, `45a6778`, `f86dd12`, `008ea4a`-`4e4d40c` |
| Reports (Matrix) | Summary Events Matrix alignment | `dc699c9` |
| Admin | Year-end update, admin maintenance (archive validation / scoped wipe / clear all) | `c97c15f`, `450bfcf` |
| Access | Access to ENDs (National Executive Council) corrections | `00132f3` |
| Build fix | Phantom-legacy-file neutralisation (Vercel deploy errors) | `f03ec6d`, `bc5e7fb` |

---

## Current-State Inventory (v1.0)

| Area | Status |
|------|--------|
| Auth (Supabase Auth + `profiles`, 13 roles, realtime heartbeat) | ✅ Working |
| Login (username-or-email, reset connection) | ✅ Working |
| Dashboard (totals, growth trend, breakdown drill-down) | ✅ Working |
| Forms (event outcome entry; membership field for CP) | ✅ Working |
| Reports (aggregated summary, matrix, edits/deletes, PDF/CSV/Excel) | ✅ Working |
| Admin (org setup, officer lifecycle, year-end maintenance) | ✅ Working |
| Manuals + Change Password | ✅ Working |
| Config via env vars (`VITE_SUPABASE_*`) | ✅ Session 1 |
| Repository hygiene (SSH keys out of tracking) | ✅ Session 1 |
| Versioned `supabase_schema.sql` | ⬜ Pending |
| Password hardening (no fixed `123456`) | ⬜ Pending |
| Pagination / aggregate RPCs | ⬜ Pending |

---

## Phased Roadmap

### Phase A — Hardening (recommended next)
| Task | Effort | Status |
|------|--------|--------|
| Commit `supabase_schema.sql` (DDL + RLS policies) | 3 hrs | ⬜ |
| Enforce password change on first login / after admin reset | 6 hrs | ⬜ |
| Trim `console.log` noise in `AuthProvider` / `LoginScreen` / `apiService` | 2 hrs | ⬜ |
| Remove legacy stubs only if build stays green without them | 2 hrs | ⬜ |
| Reduce bundle size (code-split `jspdf` / `xlsx` imports) | 4 hrs | ⬜ |

### Phase B — Scale & Performance
| Task | Effort | Status |
|------|--------|--------|
| Paginate registry loads or replace with aggregate RPCs | 12 hrs | ⬜ |
| Optional TanStack Query for request dedup / cache | 12 hrs | ⬜ |
| Scope realtime to minimal payload | 2 hrs | ⬜ |

### Phase C — Feature Growth
| Task | Effort | Status |
|------|--------|--------|
| Year-end approval / sign-off workflow for reports | 16 hrs | ⬜ |
| Report notifications (message on new submission) | 8 hrs | ⬜ |
| Multi-sheet Excel exports (beyond events matrix) | 8 hrs | ⬜ |

---

## Session Log Rules
- **Every session:** append a dated entry to the Session Log above.
- Record: what shipped, files touched, decisions, blockers, next steps.
- Keep feature table + inventory current.
- Update `AGENTS.md` only for durable architecture/convention changes.

---

*Living document — update status as sessions progress.*
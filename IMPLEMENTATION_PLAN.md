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

### Session 4 — Dec 3, 2026: Submission Comments + Level Observations

**Goal:** capture the officers' qualitative input at every reporting level without touching the numeric reporting modules: an optional comment on each submission, plus one monthly summary observation per level rendered as the final row of that level's report.

#### What Was Delivered

| Item | Type | Status |
|------|------|--------|
| `supabase/level_observations.sql` | `event_reports.remarks` nullable column + `level_observations` table (one row per unit/month) + scoped RLS (read = subtree, write = officer posted at the unit) + `updated_at` trigger | ✅ Created |
| `types.ts` | `EventReport.remarks`, `LevelObservation`, `POSTING_ROLES` | ✅ Updated |
| `apiService.ts` | `remarks` mapped in insert/update/both report getters; `getLevelObservations`, `getLevelObservation`, `saveLevelObservation`, `deleteLevelObservation` (scope-clamped, month-normalised, friendly schema/RLS errors) | ✅ Updated |
| `EventReportForm.tsx` | Optional "Comments / Observations" textarea (2,000 chars), persisted on create and edit; text values no longer go through `Number()` | ✅ Updated |
| `LevelObservationCard.tsx` | Month picker + textarea + save/remove, shared by My Forms and the Reports modal | ✅ Created |
| `FormsPage.tsx` | Renders the monthly observation card under the event form | ✅ Updated |
| `ReportTable.tsx` + `LevelObservationPanel.tsx` | Observation rendered as the final table row after `GRAND TOTAL SUMMARY`; optional Comments column for event-level tables | ✅ Created / Updated |
| `ReportsPage.tsx` | Fetches observations alongside reports (failure-tolerant), derives the viewed unit's observation, owner-only edit modal, empty-state observation panel | ✅ Updated |
| `ReportsAppendix.tsx` | Collapsible read-only appendix: subordinate observations + comments on submissions | ✅ Created |
| `EventReportList.tsx` | Comment preview under the event type in My Submissions | ✅ Updated |
| `exportService.ts` | Optional `ReportNarrative`; observation appended as a full-width final row; PDF/CSV appendix tables; Comments column on non-aggregated exports | ✅ Updated |
| `UserManualPage.tsx`, `AdminManualPage.tsx` | Revised both manuals: username-or-email login, role capabilities, per-event comments, monthly observations and the report appendix, read-only admin oversight, officer search/scope, login-email changes, deactivate vs archive, and maintenance/wipe behaviour for the new records (PDF + on-screen content) | ✅ Updated |
| `ARCHITECTURE.md`, `AGENTS.md` | Documented the two narrative layers, permissions and deploy order | ✅ Updated |

#### Verification
- `npm run lint` (tsc `--noEmit`) ✅ 0 errors
- `npm run build` ✅ (Vite 5.4.21, 474 modules; pre-existing chunk-size warning only)

#### Decisions
- Two separate artefacts by request: a **per-submission comment** (`event_reports.remarks`) and a **per-level monthly observation** (`level_observations`). Neither is auto-generated from the other; the DC writes the summary after reading subordinate material in the appendix.
- Observations are keyed by `(unit_id, period_month)` — re-saving updates the month, not duplicates it. Month granularity aligns with the report date filters.
- Edit rights follow the "submitting officer only" answer: writes require `unit_id = current_profile_unit()` and a posting role. When an officer is replaced, the incoming officer can edit the level's record; archived officers cannot.
- The viewed unit's observation is shown (not always the viewer's), so a DC drilling into a chapter sees the CP's observation read-only.
- A missing table/column degrades to "no observations" instead of breaking Reports; writes surface a message pointing at the SQL script.
- Admin and view-only roles remain read-only here.

#### Blockers / User Actions
- **Run `supabase/level_observations.sql` before deploying this build.** Reads degrade safely, and event submissions fall back to saving without the comment if the column is missing, but level observations cannot be saved until the table exists.
- The script re-declares `current_profile_role`, `current_profile_unit` and `unit_in_scope` with `create or replace`; confirm `profiles_rls_scoping.sql` STEP A has been applied.

#### Next Steps
1. Spot-check one CP/FR/DC login: save an event comment, save a monthly observation, confirm the final row and both export formats.
2. Decide whether the Events Matrix should also carry the level observation footer (currently numeric-only by design).
3. Consider a pagination/cap for the appendix if a national-scope report accumulates very long histories.

---

### Session 5 — Dec 3, 2026: Reporting-Year Separation + Atomic Year-End Wipe

**Goal:** make a new reporting year start clean on screen (without deleting history) and make the year-end wipe remove the monthly level observations together with the event reports, in one transaction.

#### What Was Delivered

| Item | Type | Status |
|------|------|--------|
| `ReportsPage.tsx` | Filters initialise to the **current calendar year**; the scope-resolution effect now merges only the unit keys so a chosen year is never overwritten | ✅ Updated |
| `ReportFiltersSection.tsx` | New **Reporting Year** selector (current → 2024, plus **All Years**; manual dates show as **Custom Range**) | ✅ Updated |
| `apiService.archiveReportsByScope` | Validation now counts **event reports + level observations** for the scope/year range | ✅ Updated |
| `apiService.deleteReportsByScope` | Calls the new `admin_wipe_scope` RPC (reports + observations, atomic, role/scope re-checked) | ✅ Updated |
| `apiService.clearAllData` | Same RPC with `NATIONAL` scope; no more `.neq('id','0')` client-side delete | ✅ Updated |
| `supabase/admin_wipe_scope.sql` | SECURITY DEFINER RPC: resolves the scope subtree, deletes reports + observations in one transaction, returns counts; National Admin only for national scope | ✅ Created |
| `MaintenanceSection.tsx` | Shows report/observation counts; defaults the year range to the closing year; hides the national scope and the global Danger Zone for Regional/District Admins; year-end guidance updated | ✅ Updated |
| `AdminPage.tsx` | Passes the signed-in admin into the maintenance console | ✅ Updated |
| `UserManualPage.tsx`, `AdminManualPage.tsx` | Documented the default reporting year, the year selector, the two-record wipe and the new SQL script | ✅ Updated |
| `AGENTS.md`, `ARCHITECTURE.md` | Documented the reporting-period convention and the wipe RPC | ✅ Updated |

#### Verification
- `npm run lint` (tsc `--noEmit`) ✅ 0 errors
- `npm run build` ✅ (Vite 5.4.21; pre-existing chunk-size warning only)

#### Decisions
- **Separation is display-level first:** reports open on the current year and observations are month-keyed, so 2026 entries never become 2027 entries. History is retained and reachable through the year selector / All Years.
- **The wipe is atomic and server-authorized:** a SECURITY DEFINER RPC is used instead of a broad DELETE policy, so admins stay read-only on observations in the client API while the maintenance operation can still remove them.
- **Non-national admins are constrained in the UI** (no national scope option, no global Danger Zone) and again in the RPC, which rejects out-of-jurisdiction scopes. Previously a "global" wipe from a Regional/District Admin was silently filtered by RLS to their subtree.
- **The membership caveat is unchanged:** membership remains "latest per chapter within the selected year", so it starts at zero in the new year until the first CP report. Carrying a closing balance forward would be a separate product decision.
- "All Years" remains available for historical review; it is an explicit choice, not the default.
- The maintenance console now defaults the year range to the **closing year only** (previously it spanned last year → current year, which risked wiping new-year data in January).

#### Blockers / User Actions
- **Run `supabase/admin_wipe_scope.sql` before deploying this build**, otherwise the year-end wipe reports "not enabled".
- The script depends on `level_observations` and `unit_in_scope()` (already deployed).

#### Next Steps
1. Verify a year-end cycle with a National Admin and a District Admin on a test scope.
2. Confirm that a wiped year no longer shows its observation final row or appendix entries.
3. Decide separately whether membership should carry the closing balance into the new year.

---

## Feature History (git log → module map)

| Module | Feature | Landed commits |
|--------|---------|----------------|
| Auth / Login | Username-or-email login, login UX, password visibility, connection reset | `11d3ad9`, `d8deaf9`, `7e3cf19`, `c1aa8ae` |
| User Management | Officer registry CRUD, archive (soft-delete), deactivate/reactivate | `f70ca26`, `d6afd87`, `6f99e2a` |
| Reports (My Reports) | Delete-my-submission, report scoping, office events reports, standardized updates | `9555bcb`, `45a6778`, `f86dd12`, `008ea4a`-`4e4d40c` |
| Reports (Matrix) | Summary Events Matrix alignment | `dc699c9` |
| Reports (Narrative) | Per-submission comments + monthly level observations (final report row, appendix, exports) | Session 4 |
| Reporting period | Current-year default + Reporting Year selector; atomic year-end wipe (reports + observations) | Session 5 |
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
| Forms (event outcome entry; membership field for CP; per-event comments; monthly level observation) | ✅ Working |
| Reports (aggregated summary, current-year default + year selector, observation final row, comments appendix, matrix, edits/deletes, PDF/CSV/Excel) | ✅ Working |
| Admin (org setup, officer lifecycle, atomic year-end maintenance incl. observations) | ✅ Working |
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
# AGENTS.md — FGBMFI Nigeria LOF Reporting App (AI Operational Context)

## Project Overview
- **Name:** FGBMFI Nigeria LOF Reporting App
- **Domain:** Ladies of the Fellowship (LOF) of FGBMFI Nigeria — automated monthly / periodic reporting across all leadership levels (Chapter → Area → Zone → District → Region → National).
- **Stack:** React 19 + TypeScript 5.5 + Vite 5 + Supabase (PostgreSQL + Auth + Realtime) + Tailwind CSS (CDN) + jsPDF / jspdf-autotable + xlsx (SheetJS)
- **Deployment:** Vercel (fully client-side SPA — no server code, no custom API routes)
- **Repository:** `git@github-work:fgbmfisw7dsm-arry/fgbmfi-ng-lof-reporting.git` (GitHub: `fgbmfisw7dsm-arry/fgbmfi-ng-lof-reporting`)
- **Live Site:** Deployed on Vercel. *(Update this line with the exact Vercel URL when known.)*
- **Routing:** None (no React Router). Navigation is state-based — `Layout.tsx` holds `currentPage: 'Dashboard' | 'My Forms' | 'My Reports' | 'Admin' | 'User Manual'` and conditionally renders the page. **Do not add browser/hash routing.**
- **Data origin:** Supabase (PostgreSQL). Legacy localStorage/mock constants exist only as inert stubs (`constants.ts` MOCK arrays are empty, `saveData` no-ops).

## Technology Stack (Current)

| Layer | Technology | Version |
|-------|-----------|---------|
| Framework | React (Vite SPA) | 19.0 |
| Language | TypeScript (strict) | 5.5 |
| Build | Vite | 5.4 |
| Database | PostgreSQL (Supabase) | — |
| Auth | Supabase Auth (email/password) + `profiles` table | @supabase/supabase-js 2.45 |
| UI | Tailwind CSS (CDN in `index.html`, FGBMFI palette `fgbmfi-blue/red/gold`) | 3.x |
| State | React Context (`AuthProvider`, `DataContext`) | — |
| PDF | jsPDF + jspdf-autotable (`services/exportService.ts`) | 2.5 / 3.8 |
| Excel | xlsx / SheetJS (only in `SummaryEventsMatrix.tsx`) | 0.18 |
| Hosting | Vercel (SPA, static `dist/`) | — |

> ⚠️ Credentials now come from env vars, NOT the codebase. See `services/supabaseClient.ts` and **Environment Variables** below.

## System Architecture

### Current Architecture (SPA)
```
Browser (React SPA — single page, state-driven navigation)
    ↕ React Context
AuthProvider / AuthContext  (session, profile, realtime heartbeat)
DataContext                 (dataVersion bump → page refetch trigger)
    ↕ services/
supabaseClient.ts  (Supabase singleton + config guard)
apiService.ts      (ALL DB reads/writes; pages never call Supabase directly)
exportService.ts   (jsPDF PDF export + CSV blob export)
    ↕ Supabase SDK
supabase.co (xdvdplvfqtspbffiyvfa.supabase.co)
 ├── PostgreSQL (9 tables: profiles, regions, districts, zones, areas, chapters,
 │              event_types, event_reports, level_observations)
 ├── Auth (email/password, managed profiles)
 └── Realtime (profile update channels)
```

### Key Architectural Decisions
1. **No custom API server** — the browser talks to Supabase directly; all business logic (aggregation, scoping, snapshot logic) lives client-side in `apiService.ts`.
2. **No router** — navigation is a `useState<Page>` switch in `Layout.tsx`. This is what makes the SPA deploy to Vercel trivially (single `index.html`).
3. **Service abstraction is mandatory** — components fetch data through `apiService.*` only. Never `supabase.from().select()` inside a component.
4. **Context-based auth session** — `AuthProvider` owns `currentUser`, login, logout, profile realtime sync, and a 5-minute heartbeat that evicts archived/deactivated users.
5. **Downward-scope security model** — every unit-scoped query resolves the user's ancestor tree via `getAllDescendantIds()` and clamps filters so a user can only ever read/write their own jurisdiction (see Scoping below).
6. **Soft-delete only for people** — profiles are archived (renamed, `@archived.lof`, role → `FORMER_OFFICER`), never hard-deleted, to preserve report linkage.

## Project Structure

```
fgbmfi-nigeria-lof-reporting-app/
├── components/
│   ├── admin/
│   │   ├── AdminPage.tsx            # Admin shell + tabs
│   │   ├── AdminModals.tsx          # Shared admin modals (user create/edit, org nodes)
│   │   └── sections/
│   │       ├── OrgSetupSection.tsx  # Region/District/Zone/Area/Chapter CRUD
│   │       ├── UserManagementSection.tsx  # Officer registry, archive, deactivate, reset
│   │       └── MaintenanceSection.tsx     # Year-end archive + scoped wipe / clear data
│   ├── auth/LoginScreen.tsx         # Username-or-email + password; reset connection
│   ├── dashboard/                   # DashboardPage, StatCard, SummaryChart
│   ├── forms/                       # FormsPage, EventReportForm, LevelObservationCard, ChapterReportForm
│   ├── layout/                      # Layout, Sidebar, Header
│   ├── reports/                     # ReportsPage, ReportTable, LevelObservationPanel,
│   │                               # ReportsAppendix, EventReportList, SummaryEventsMatrix,
│   │                               # ReportFiltersSection
│   ├── support/                     # UserManualPage, AdminManualPage, DesignDocumentPage
│   ├── ui/Icon.tsx                  # SVG icon set
│   └── user/ChangePasswordModal.tsx
├── context/
│   ├── AuthContext.tsx              # Auth context type + default
│   ├── AuthProvider.tsx             # Session, login, logout, realtime, heartbeat
│   └── DataContext.tsx              # dataVersion + refreshData (refetch trigger)
├── services/
│   ├── supabaseClient.ts            # Supabase singleton + env guard (never modify casually)
│   ├── apiService.ts                # ALL data access + business logic
│   ├── userSearch.ts                # Pure registry lookup helpers (normalise, match, group, unit map)
│   └── exportService.ts             # jsPDF + CSV export
├── supabase/
│   ├── admin_update_login_email.sql # Auth email RPC + unit scope helper (+ RLS template)
│   ├── profiles_rls_scoping.sql     # Username-login RPC + scoped `profiles` SELECT policy
│   ├── level_observations.sql       # event_reports.remarks + level_observations table/RLS
│   ├── admin_wipe_scope.sql         # Atomic year-end wipe RPC (reports + observations)
│   └── release_archived_login_emails.sql # Frees real emails held by archived profiles
├── .env.example                     # Committed template for environment variables
├── AGENTS.md                        # This file
├── ARCHITECTURE.md                  # System architecture + roadmap
├── App.tsx                          # AuthProvider → DataProvider → AppContent
├── IMPLEMENTATION_PLAN.md           # Feature history + phased roadmap + session log
├── constants.ts                     # LOGO, STORAGE_KEYS, empty MOCK placeholders
├── index.html                       # Tailwind CDN + FGBMFI theme + print CSS
├── index.tsx                        # ReactDOM.createRoot entry
├── metadata.json                    # AI Studio metadata
├── package.json
├── types.ts                         # Role enum + all interfaces
├── vite-env.d.ts                    # Vite + env typing (VITE_SUPABASE_*)
└── vite.config.ts
```

## Database Design (9 Tables — managed in Supabase dashboard)

| Table | Purpose | Key Columns | Notes |
|-------|---------|------------|-------|
| `profiles` | Officer accounts (1:1 with auth.users) | `id` (UUID), `name`, `username`, `email`, `phone`, `role`, `unit_id`, `is_active`, `deactivated_at`, `reactivated_at` | Archived users: email `...@archived.lof`, username `deleted_*`, role `FORMER_OFFICER` |
| `regions` | Top-level units | `id`, `name`, `national_id` | child of NATIONAL |
| `districts` | Units under region | `id`, `name`, `region_id` | |
| `zones` | Units under district | `id`, `name`, `district_id` | |
| `areas` | Units under zone | `id`, `name`, `zone_id` | |
| `chapters` | Leaf units under area | `id`, `name`, `area_id` | Reports belong to chapters |
| `event_types` | Report event-type catalog | `id`, `name` | Managed via Admin |
| `event_reports` | All LOF outcome reports | `id`, `reporting_officer_id`, `unit_id`, `officer_role`, `date_of_event`, `event_type`, `attendance`, `first_timers`, `salvations`, `holy_ghost_baptism`, `membership_intention`, `membership_count`, `offering`, `remarks` | `unit_id` stored UPPERCASE-trimmed; `remarks` = optional per-submission comment |
| `level_observations` | Monthly summary observation per reporting level | `id`, `unit_id`, `author_id`, `author_name`, `officer_role`, `period_month`, `remarks`, `created_at`, `updated_at` | One row per `(unit_id, period_month)`; rendered as the report's final row; writes locked to the officer posted at that unit |

> Standard-sized namespaces follow `apiService` (e.g., `p.id`, `p.name`, `p.unit_id`). Column mapping lives in `apiService.ts` mapper functions — prefer those over raw queries.

### Supabase RPC
- `admin_reset_password(target_user_id, new_password)` — resets an officer's password (current default: `123456`; flagged as a hardening item).
- `admin_update_login_email(target_user_id, new_email)` — updates `auth.users` + `auth.identities` + `profiles.email` atomically (SQL lives in `supabase/`). Must be used for any login email change; writing `profiles.email` alone locks the officer out. Also called by `deleteUser` to free the real address on archive.
- `resolve_login_email(p_username)` — resolves a username to its email for pre-auth login without exposing `profiles` to the `anon` role. `AuthProvider.login` uses it and falls back to the direct read if the function is not deployed.

## Authentication, Authorization & Lifecycle

### Auth Flow (`AuthProvider.tsx`)
1. On mount: `supabase.auth.getSession()`; handle `INITIAL_SESSION`, `SIGNED_IN`, `SIGNED_OUT`, `TOKEN_REFRESHED`.
2. `fetchProfile(userId)` → read `profiles` row: missing → sign out; `is_active === false` → sign out (deactivated); role `FORMER_OFFICER` or `@archived.lof` → sign out (revoked).
3. `login(identifier, password)`: resolve username → email via `profiles.username`, then `signInWithPassword`.
4. Realtime subscription on `public:profiles:id=eq.{userId}` UPDATE events — kicks user out if archived mid-session.
5. Heartbeat every 5 min re-validates the profile.
6. **Loading screen** with 8s safety timeout → "Syncing Cloud Identity…" + a reset link.

### Roles (13 — `types.ts` `Role` enum)
| Role | Posting | Read/Dashboard Scope |
|------|---------|---------------------|
| National Admin | — (admin) | NATIONAL (all) |
| Regional Admin | — (admin) | Region subtree |
| District Admin | — (admin) | District subtree |
| National President (NP) | Yes | All units (office events at NATIONAL) |
| Regional Vice President (RVP) | Yes | Region subtree |
| District Coordinator (DC) | Yes | District subtree |
| National Director (ND) | Yes | Zone subtree |
| Field Representative (FR) | Yes | Area subtree |
| Chapter President (CP) | Yes (+ membership_count) | Own chapter |
| District Board Member (DBM) | Read | District subtree |
| Regional Executive Council (REC) | Read | Region subtree |
| National Executive Council (NEC) | Read | All units |
| Former Officer (FO) | Revoked | No access |

- **Nav gating** (`Sidebar.tsx`): `isAdmin` = role in `{National, Regional, District} Admin`; `hasForms` = any posting role in `{CP, FR, ND, DC, RVP, NP}`.
- **Security rule:** role checks in the UI are convenience only — enforce via unit scoping + Supabase RLS. NEVER trust client-side alone for correctness.

## Unit Hierarchy & Scoping (Critical)

```
NATIONAL
 └─ regions      (national_id = 'national')
    └─ districts (region_id)
       └─ zones  (district_id)
          └─ areas (zone_id)
             └─ chapters (area_id)  ← leaf reporting unit
```

- `unit_id` must be stored and compared as **UPPERCASE + trimmed** (`normalizedUnitId`).
- `apiService.getAllDescendantIds(unitId)` crawls the org tree and returns `{ descendantIds, chapterIds }`. `'NATIONAL'` short-circuits to every unit.
- Every report/dashboard query resolves `descendantIds` and filters `unit_id IN (...)`; if a requested filter lies outside the user's scope it is **clamped to the user's own unit** (`getEventReports` / `getChapterReports`).
- Membership rollup = **latest value per chapter** (snapshot logic, not sum of all rows).

## Key Feature Patterns

### 1. Report submission (`submitEventReport`)
- `unit_id` uppercased; numeric fields coerced with `Number(x || 0)`; `date_of_event` ISO.

### 2. Aggregated dashboard (`getDashboardData`)
- Fetches vertical slices of all org tables once, then computes client-side (heavily cached in one parallel `Promise.all`).
- `growthTrend`: attendance summed per calendar month.
- `breakdown`: rolls up subordinate units (role → OfficeEvent label mapping), `Intl.Collator` `numeric/sensitivity:'base'` sort, filters zero-value rows.

### 3. Profile lifecycle (Admin)
- **Create user:** temp non-persist Supabase client (`persistSession:false`) → `auth.signUp(email, password '123456', data:{is_managed:true})` then `upsertUser`. Never loses the admin's own session.
- **Archive (deleteUser):** rename profile to `(Former) …`, email → `deleted_<ts>_<id8>@archived.lof`, username → marker, role → `FORMER_OFFICER`. Preserves report history by keeping the UUID.
- **Deactivate/reactivate:** toggle `is_active` + timestamp.
- **Reset password:** `admin_reset_password` RPC → `123456`.

### 4. Year-end maintenance
- `archiveReportsByScope` = **validation only**; it counts matching event reports **and** level observations before enabling the wipe.
- `deleteReportsByScope` calls the `admin_wipe_scope(scope_unit, from_year, to_year)` RPC, which re-checks the admin role/jurisdiction and deletes reports, their comments and level observations in one transaction.
- `clearAllData` = the same RPC with `NATIONAL` scope (National Admin only). The global Danger Zone is hidden for Regional/District Admins.
- Requires `supabase/admin_wipe_scope.sql` to be deployed; the client surfaces a "not enabled" message otherwise.

### 5. Narrative layer (comments + level observations)
- **Per submission:** `event_reports.remarks` (optional, trimmed, `null` when empty). Mapped in `submitEventReport` / `updateEventReport` / both report getters — missing it in the getter silently wipes it on edit.
- **Per level/month:** `level_observations` (`unit_id`, `period_month`, `remarks`, author snapshot), one row per `(unit_id, period_month)` via `saveLevelObservation` upsert.
- `ReportTable` renders `LevelObservationPanel` as the **final row**; `ReportsAppendix` lists subordinate observations + submission comments read-only.
- Edit rights are the officer currently posted at the viewed unit (`POSTING_ROLES` from `types.ts`); admins/view-only roles read only.
- Observation reads are wrapped in a catch that returns `[]`, so a database missing the new table/column never blanks the Reports page.

### 6. Exports
- PDF: jsPDF + `autoTable`, FGBMFI blue header, bold highlight for `GRAND TOTAL SUMMARY` row; optional `ReportNarrative` appends the observation row and appendix tables.
- CSV: quoted metadata header rows + data rows, Blob download; non-aggregated exports carry a Comments column.
- Excel (xlsx): only in `SummaryEventsMatrix.tsx`.

### 7. Reporting period (year separation)
- The Reports page initialises `startDate`/`endDate` to the current calendar year and offers a **Reporting Year** selector (current → 2024, plus All Years); manual dates show as a Custom Range.
- The Dashboard is always year-filtered. Observations are month-keyed and only fetched when their month falls inside the report range, so a new year starts clean without deleting history.
- Do not reintroduce an unfiltered default; it mixes prior years into the new year's report.

## Code Conventions

- **Files:** PascalCase components/pages; camelCase services (`apiService.ts`), hooks-free; types in `types.ts` (PascalCase interfaces, SCREAMING_SNAKE enums).
- **Imports:** relative paths within the project.
- **Errors:** try/catch in callers; Supabase errors wrapped with `throw new Error('...')` and surfaced via `alert()`/inline state. No toast system.
- **Types:** strict TS; avoid `any` in new code (existing legacy `any` in `apiService.ts` accepted).
- **Comments:** only for non-obvious logic. Keep the existing pattern of brief headed comments (e.g., `// SECURITY:`, `// PERMANENT FIX FOR DATA LOSS:`).
- **Tailwind:** utility classes only; use `fgbmfi-blue` / `fgbmfi-red` / `fgbmfi-gold`.

### Avoid
- Adding a router, Redux/Zustand, or a server framework — current SPA + Context pattern is deliberate.
- Direct `supabase.from().select()` in components — always `apiService`.
- Hard-coding Supabase credentials — always env vars (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).
- Hard-deleting profiles or dropping historical reports.
- React Server Components / SSR — Vercel serves static files only.

## Deployment

### Vercel
- **Build:** `npm run build` (→ `tsc && vite build`, output `dist/`)
- **Framework preset:** Other / Static (SPA)
- **Env vars required (Production + Preview):**
  - `VITE_SUPABASE_URL` — `https://xdvdplvfqtspbffiyvfa.supabase.co`
  - `VITE_SUPABASE_ANON_KEY` — Supabase anon key (`eyJ…`)
- **No server config** — fully client-side.

### Local Development
```
npm install
npm run dev      # Vite dev server on port 3000 (strictPort)
npm run lint     # tsc --noEmit
npm run build    # production build to dist/
```
- Copy `.env.example` → `.env.local` and set the two real values (or they're already present locally).

## Security Constraints

### MUST
- Read data through `apiService` so scoping + normalization are always applied.
- Uppercase + trim `unit_id` before compare/storage.
- Clamp any unit filter to the user's downward scope (`getAllDescendantIds`).
- Preserve RLS as the authoritative access gate; keep client checks in sync.
- Keep `exit`, `exit.pub`, `.env.local`, and any `*.key` files git-ignored and **out of history**.
- Keep level-observation writes locked to the officer posted at that unit (`unit_id = current_profile_unit()` + posting role); do not open it to admins or other units.

### MUST NOT
- Commit secrets, env files, or SSH keys.
- Trust client-side role checks alone for authorization-critical decisions.
- Hard-delete profiles (breaks historical report linkage).
- Introduce non-`VITE_`-prefixed env access (Vite only inlines `import.meta.env.VITE_*`).
- Bypass scoping with raw `unit_id` comparisons outside `apiService`.

### Known Vulnerabilities / Debt
1. **Default password `123456`** for user creation and admin reset (`apiService.createNewUserAuth`, `adminResetPassword`) — users are expected to change it; flag for enforced KBA/reset flow.
2. **Fetch-all pattern** (`REGISTRY_LIMIT = 10000`) — dashboards/reports pull large result sets client-side; no pagination. Fine at current scale, must paginate before large growth.
3. **RLS dependence** — all data safety ultimately relies on Supabase RLS policies (managed in dashboard; `supabase_schema.sql` not versioned in repo).
4. **Supabase anon key exposure is by design** but requires RLS to be airtight; audit policies on `profiles`/`event_reports` before adding rows.
5. **Chunk-size warning on build** (`index-aPmJ0Bis.js` 1.2 MB) — jsPDF + xlsx inflate the bundle; code-split when needed.
6. **`npm audit`**: 13 vulnerabilities (build/dev tooling, not runtime) — review before `npm audit fix --force` (lockfile-aware).
7. **Legacy stubs** (`ChapterMonthlyReport`, `submitChapterReport`, empty MOCK arrays, `saveData` no-op) exist to neutralise "phantom legacy files" build errors — remove carefully only if the phantom-file risk is fully eliminated.
8. **`console.log` noise** in `AuthProvider`/`LoginScreen`/`apiService` — reduce for production hygiene.

## AI Agent Operational Rules

### Before Writing Code
1. Read the relevant existing files first (components, `apiService`, `types.ts`).
2. Confirm the operation touches the right scope — verify `getAllDescendantIds`/unit normalization applies.
3. Check whether the change needs a `profiles`-lifecycle rule (archive vs deactivate vs hard delete).
4. Look for an existing pattern in `apiService` / neighboring components before adding a new one.

### File Modification Priority
1. **Never modify casually:** `services/supabaseClient.ts` (singleton + env guard), `types.ts` (foundational), `constants.ts` (branding/keys).
2. **Prefer modifying:** `apiService.ts` methods, page components, `exportService.ts`, section components.
3. **Create new files:** only when a new module/page/section is required; keep the `components/`, `context/`, `services/` structure.

### After Each Session
- Append to **`IMPLEMENTATION_PLAN.md`** (Session Log): what shipped, files touched, decisions, blockers, next steps.
- Update this `AGENTS.md` only for durable architecture/convention changes.

### Security Checklist (before finishing any change)
- [ ] Env vars used (never inline secrets)
- [ ] Unit scope verified (`getAllDescendantIds`) for queries/filters
- [ ] Profile lifecycle respected (no hard deletes)
- [ ] No new `any` (prefer explicit types)
- [ ] `npm run lint` and `npm run build` pass
- [ ] No sensitive files staged (`exit*`, `.env.local`, key files)
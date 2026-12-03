# ARCHITECTURE.md — FGBMFI Nigeria LOF Reporting App

## System Architecture Document & Roadmap

**Document Status:** Current baseline (v1.0) + planned evolution
**Current Baseline:** React 19 + Vite 5 SPA (client-side only, no server)

---

## 1. Purpose & Scope

The LOF Reporting App automates **monthly / periodic reporting** for the Ladies of the Fellowship (LOF) of FGBMFI Nigeria. The platform replaces paper forms and spreadsheets with a single, role-scoped reporting portal that aggregates outcomes (attendance, salvations, offerings, membership) across every leadership tier:

**Chapter → Area → Zone → District → Region → National**

The application is a **fully client-side SPA**: the browser talks directly to Supabase (PostgreSQL + Auth), all aggregation/scoping/snapshot logic runs in the browser (`apiService.ts`), and output is delivered as on-screen tables, PDF, CSV, and Excel exports.

---

## 2. Architectural Principles

| Principle | Description |
|-----------|-------------|
| **Supabase-first** | PostgreSQL + Auth + Realtime is the entire backend. No custom API server, no server routes. |
| **Service abstraction** | All DB access flows through `apiService.*` so scoping/normalization is always applied. Components never call Supabase directly. |
| **No router (state-based nav)** | `Layout.tsx` switches pages via `useState<Page>`. This makes Vercel SPA deployment trivial. |
| **Downward-scope security** | Every unit-scoped read/write is clamped to the user's own jurisdiction via the org tree. |
| **Snapshot logic, not sums** | Membership is the **latest reported value per chapter**, never the sum of all rows. |
| **Soft-delete only for people** | Archived officers keep their UUID so historical reports stay linked. |

---

## 3. Current Architecture (v1.0)

```
Browser (React SPA — single index.html)
   ├── LoginScreen  ──┐
   ├── Layout ────────┤  AuthProvider decides Login vs Layout
   │   ├── Sidebar / Header (role-gated nav)
   │   ├── Dashboard    (stats, growth trend, breakdown drill-down)
   │   ├── My Forms     (EventReportForm + LevelObservationCard, ChapterReportForm)
   │   ├── My Reports   (ReportTable + LevelObservationPanel, ReportsAppendix, EventReportList, SummaryEventsMatrix, filters)
   │   ├── Admin        (OrgSetup, UserManagement, Maintenance)
   │   └── User Manual / Change Password
   └
   ↕ React Context
      AuthProvider / AuthContext   (session, profile, realtime heartbeat)
      DataContext                  (dataVersion bump → refetch trigger)
   ↕ services/
      supabaseClient.ts  (singleton + env guard)
      apiService.ts      (ALL reads/writes + business logic)
      exportService.ts   (jsPDF autoTable + CSV blob)
   ↕ Supabase SDK
   supabase.co (xdvdplvfqtspbffiyvfa.supabase.co)
   ├── PostgreSQL (9 tables)
   ├── Auth (email/password)
   └── Realtime (per-profile UPDATE channels)
```

### Data Flow

1. `AuthProvider` restores the session, fetches the `profiles` row, rejects deactivated/archived/missing users, subscribes to profile UPDATE events, and heartbeats every 5 minutes.
2. Pages fetch data through `apiService`; a successful write (or the user-configured `refreshData()`) bumps `DataContext.dataVersion`, which triggers page-level refetch effects.
3. Org/dashboard queries fetch vertical slices of the org tables in parallel (`Promise.all`) then compute aggregates client-side; report queries resolve the target unit's descendant set via `getAllDescendantIds`.

---

## 4. Database Design (9 Tables)

Managed in the Supabase dashboard (RLS-enabled; `supabase_schema.sql` not yet versioned in the repo).

```
profiles (1:1 with auth.users)
  id UUID PK, name, username, email, phone, role, unit_id,
  is_active, deactivated_at, reactivated_at

org tree
  regions:    id UUID PK, name, national_id ('national')
  districts:  id UUID PK, name, region_id → regions.id
  zones:      id UUID PK, name, district_id → districts.id
  areas:      id UUID PK, name, zone_id → zones.id
  chapters:   id UUID PK, name, area_id → areas.id   ← leaf reporting unit

event_types: id UUID PK, name

event_reports: id UUID PK
  reporting_officer_id → profiles.id
  unit_id (UPPERCASE-trimmed)
  officer_role
  date_of_event (date/ISO)
  event_type
  attendance, first_timers, salvations, holy_ghost_baptism,
  membership_intention, membership_count, offering
  remarks (nullable)            ← officer comment on this submission

level_observations: id UUID PK
  unit_id (UPPERCASE-trimmed), author_id → profiles.id, author_name (display snapshot)
  officer_role, period_month (1st of month), remarks
  created_at, updated_at
  UNIQUE (unit_id, period_month) ← one monthly observation per level
```

`remarks` and `level_observations` are created by `supabase/level_observations.sql`.

### RPC
- `admin_reset_password(target_user_id, new_password)` — admin password reset.
- `admin_wipe_scope(scope_unit, from_year, to_year)` — atomic year-end wipe of event reports + level observations; re-checks the caller's admin role and jurisdiction (`supabase/admin_wipe_scope.sql`).

### Key Column Conventions
- `unit_id` is always stored and compared **UPPERCASE + trimmed**.
- `event_reports` aggregates are numeric (default `0`), coerced via `Number(x || 0)`.
- Column mapping lives in the `apiService` mappers (snake_case ↔ camelCase) — prefer those over raw queries.

---

## 5. Authentication & RBAC

### Auth Flow
1. `supabase.auth.getSession()` on mount.
2. `fetchProfile(userId)` → missing profile = sign out; `is_active=false` = sign out; `FORMER_OFFICER` or `*@archived.lof` = sign out.
3. Login: identifier may be **username or email** — username is resolved to email via `profiles.username`, then `signInWithPassword`.
4. Realtime channel `public:profiles:id=eq.{userId}` — archived mid-session ⇒ immediate sign-out.
5. 5-minute heartbeat re-validates the profile.
6. Loading screen with 8s safety timeout.

### Roles (13)

| Role | Posting | Scope |
|------|---------|-------|
| National Admin | — | NATIONAL |
| Regional Admin | — | Region subtree |
| District Admin | — | District subtree |
| National President (NP) | Yes | All units |
| Regional Vice President (RVP) | Yes | Region subtree |
| District Coordinator (DC) | Yes | District subtree |
| National Director (ND) | Yes | Zone subtree |
| Field Representative (FR) | Yes | Area subtree |
| Chapter President (CP) | Yes (+ membership) | Own chapter |
| District Board Member (DBM) | Read | District subtree |
| Regional Executive Council (REC) | Read | Region subtree |
| National Executive Council (NEC) | Read | All units |
| Former Officer (FO) | Revoked | — |

UI gating (`Sidebar.tsx`): `isAdmin` = {Nat, Reg, Dist} Admin; `hasForms` = {CP, FR, ND, DC, RVP, NP}. Server truth is RLS — UI is convenience only.

---

## 6. Unit Hierarchy & Scoping Model

```
NATIONAL
 └─ regions      (national_id = 'national')
    └─ districts (region_id)
       └─ zones  (district_id)
          └─ areas (zone_id)
             └─ chapters (area_id)
```

- `getAllDescendantIds(unitId)` fetches slice-by-slice then crawls downward, returning `{ descendantIds, chapterIds }`. `'NATIONAL'` short-circuits to all units.
- Incident units are **UPPERCASE-normalized** and de-duplicated (`Array.from(new Set(...))`).
- `getEventReports` / `getChapterReports`:
  1. Resolve the filter target (chapter→area→zone→district→region→own unit).
  2. If the user is not NATIONAL and the target lies outside their descendant set, **clamp targetUnitId to their own unit**.
  3. Filter `event_reports.unit_id IN (descendantIds)` (+ optional date/officer filters).

---

## 7. Aggregation & Report Logic

### Dashboard (`getDashboardData`)
- Totals for attendance, first timers, salvations, holy ghost baptisms, offerings, membership intentions, membership.
- **Membership = latest `membership_count` per chapter** in scope (latest date wins) — then summed across chapters.
- `growthTrend`: attendance per calendar month.
- `breakdown`: subordinate unit roll-ups; role → label mapping ("Regional Events", "District Events", "Zonal Events", "Area Events", "Office Events"); `Intl.Collator` (numeric, base-sensitivity) sort; zero-value rows filtered.

### Reports
- `ReportTable` / `EventReportList`: aggregated summaries and officer submission lists (edit + delete on own submissions).
- **Narrative layer** (two distinct artefacts):
  - `event_reports.remarks` — the officer's comment on one submission. Shown in the chapter history "Comments" column, the My Submissions row preview, and the reports appendix.
  - `level_observations` — one monthly summary observation per unit, written by the officer posted at that unit. Rendered by `LevelObservationPanel` as the **final row** of that level's report (after `GRAND TOTAL SUMMARY`). The "Observations & Comments from Submissions" appendix (`ReportsAppendix`) surfaces subordinate observations and submission comments read-only.
  - Editing is restricted to the officer currently posted at the viewed unit; admins and view-only roles read only. Observations are month-keyed and filtered by the report's date range.
- `SummaryEventsMatrix`: event-type × unit heatmap; **Excel export via `xlsx`**.
- Filters: **Reporting Year (defaults to the current year, with All Years)**, date range (start/end), unit drill-down (region/district/zone/area/chapter), reporting officer. A new year therefore starts clean without deleting history.
- Exports (PDF/CSV) via `exportService`; metadata header rows; `GRAND TOTAL SUMMARY` highlighted row; the level observation is appended as a full-width final row and the appendix is exported as supporting tables.

### Year-end Maintenance
- `archiveReportsByScope` = validation-only count check over **event reports + level observations** (safety gate).
- `deleteReportsByScope` = the `admin_wipe_scope` RPC: deletes reports, their comments and observations for the scope/year range atomically after an in-database role/scope check.
- `clearAllData` = the same RPC with `NATIONAL` scope; the UI only offers the global Danger Zone to National Admins.

---

## 8. Module Inventory

| Module | Files | Scope |
|--------|-------|-------|
| Auth | `LoginScreen`, `AuthProvider`, `AuthContext` | Login, session, profile validation |
| Dashboard | `DashboardPage`, `StatCard`, `SummaryChart` | Totals, growth, breakdown drill-down |
| Forms | `FormsPage`, `EventReportForm`, `LevelObservationCard`, `ChapterReportForm` | Outcome entry (+ membership for CP), per-submission comments, monthly level observation |
| Reports | `ReportsPage`, `ReportTable`, `LevelObservationPanel`, `ReportsAppendix`, `EventReportList`, `SummaryEventsMatrix`, `ReportFiltersSection`, `exportService` | Aggregates, observation final row, comments appendix, matrix, PDF/CSV/Excel |
| Admin | `AdminPage`, `AdminModals`, `OrgSetupSection`, `UserManagementSection`, `MaintenanceSection` | Org tree CRUD, officer lifecycle, year-end wipe |
| Support | `UserManualPage`, `AdminManualPage`, `DesignDocumentPage` | Manuals (PDF export) |
| Settings | `ChangePasswordModal` | Self-service password change |

---

## 9. Security Model

1. **RLS is the authoritative gate** — client scoping is defense-in-depth, not the boundary.
2. **Downward-scope clamp** on every unit-scoped query.
3. **Profile lifecycle**: archive by rename + `FORMER_OFFICER` + `@archived.lof` (keeps UUID), deactivate via `is_active=false`.
4. **Secrets**: credentials via `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` only (`supabaseClient.ts` fails fast when missing). SSH keys (`exit*`) and `.env.local` must never be committed.
5. **Managed accounts**: created with default `123456` password (must-change hardening is a known item).
6. **Level observations**: RLS allows writes only where `unit_id = current_profile_unit()` and the caller holds a posting role, so an officer can never annotate another level. Reads follow `unit_in_scope()`, the same downward-scope rule as reports.

---

## 10. Risks & Known Debt

| Risk / Debt | Severity | Mitigation |
|-------------|----------|-----------|
| Default password `123456` on create/reset | HIGH | Enforced password change / KBA reset flow |
| Fetch-all pattern (`REGISTRY_LIMIT = 10000`) | MEDIUM | Pagination / RPC aggregates before scale-out |
| RLS dependence (schema not versioned) | MEDIUM | Commit `supabase_schema.sql`; audit policies |
| Bundle warning (jsPDF + xlsx → 1.2 MB chunk) | LOW | Code-split export modules |
| 13 npm vulnerabilities (dev/build tooling) | LOW | Review before `npm audit fix --force` |
| Legacy stubs (MOCK arrays, `ChapterMonthlyReport`, `submitChapterReport`) | LOW | Remove only when phantom-file risk eliminated |
| `console.log` noise | LOW | Trim in production hygiene pass |

---

## 11. Evolution Roadmap (v2)

### Phase A — Hardening (recommended next)
- Version `supabase_schema.sql` + RLS policy audit.
- Enforce password change on first login / after admin reset.
- Reduce console noise; remove legacy stubs once build is confirmed stable without them.

### Phase B — Scale & Performance
- Paginate / add aggregate RPCs away from client-side fetch-all.
- Optional TanStack Query to dedupe concurrent officer requests and stop context re-render storms.

### Phase C — Feature Growth
- Year-end approval/review workflow, report sign-off, notifications.
- Structured officer registry enhancements (photo, phone verification).
- Deeper Excel exports (multi-sheet) beyond the events matrix.

### What Stays the Same
- Supabase backend, Postgres schema, Vercel SPA hosting, service-abstraction rule, scoping model, snapshot membership logic.

---

*Living document — update as architecture and phases evolve.*
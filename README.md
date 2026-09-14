<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# FGBMFI Nigeria LOF Reporting App

Automated monthly / periodic outcome reporting for the Ladies of the Fellowship (LOF) of **FGBMFI Nigeria** — from Chapter through Area, Zone, District, Region, to National level.

## ✨ Features

- **Role-scoped dashboards** — aggregated attendance, salvations, baptisms, offerings, and membership across your jurisdiction (13 LOF officer roles).
- **Event outcome forms** — submit attendance / first-timers / salvations / offerings per event; Chapter Presidents add current membership counts.
- **Reports** — aggregated summaries, a Summary Events Matrix heatmap, "My Submissions" with edit/delete, unit + date-range filters.
- **Exports** — formatted **PDF**, **CSV**, and **Excel** (events matrix).
- **Admin console** — org structure setup (regions → chapters), officer registry (create / archive / deactivate / reset password), and year-end maintenance.
- **Downward-scope security** — every officer only ever read/writes their own unit subtree (enforced client-side via `apiService` + Supabase RLS).

## 🛠 Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | React 19 + Vite 5 (SPA, client-side only) |
| Language | TypeScript 5.5 (strict) |
| Database | PostgreSQL (Supabase) |
| Auth | Supabase Auth (email/password) + `profiles` RBAC |
| UI | Tailwind CSS (CDN, FGBMFI palette) |
| PDF / Excel | jsPDF + jspdf-autotable / SheetJS (xlsx) |
| Hosting | Vercel (static SPA) |

## 🚀 Local Development

**Prerequisites:** Node.js 18+

```bash
npm install
```

Copy `.env.example` → `.env.local` and set the real values:

```ini
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

> `.env.local` is git-ignored. Locally, the real values may already be present.

Run the app (Vite dev server on port 3000):

```bash
npm run dev
```

Check types / build:

```bash
npm run lint     # tsc --noEmit
npm run build    # production build → dist/
```

## ☁️ Vercel Deployment

1. Push to the GitHub repo — Vercel auto-deploys the static SPA (`dist/`).
2. **Required environment variables** (Production + Preview):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Framework preset: **Other / Static (SPA)** — no server config, no custom routes.

## 📚 Project Docs

| Doc | Purpose |
|-----|---------|
| [`AGENTS.md`](AGENTS.md) | AI operational context (architecture, scoping, RBAC, conventions, security checklist) |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | System architecture, database design, scoping model & roadmap |
| [`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md) | Feature history, session log, phased roadmap |

## 🔐 Security Notes

- Supabase uses **Row-Level Security**; the anon key is intentionally public. Do not weaken RLS policies.
- Credentials are supplied via `VITE_SUPABASE_*` env vars — never hard-code them.
- Never commit `.env.local`, SSH keys, or secrets.

---

*FGBMFI Nigeria — Ladies of the Fellowship Reporting System*
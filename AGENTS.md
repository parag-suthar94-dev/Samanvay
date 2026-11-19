# Samanvay — AI Developer & Repository Instructions (`AGENTS.md`)

Welcome, AI Assistant. This repository powers **Samanvay — Unified Operations Portal**, a full-stack multi-organization ERP, HRMS, Stock, Payroll, Invoicing, Company Calendar, and Document E-Sign platform built with **Next.js 15 App Router**, **React 19**, **TypeScript 5**, **Prisma 6 (PostgreSQL / SQLite)**, and **Tailwind CSS 4**.

Before planning or implementing any change, read the relevant Knowledge Base files below so your edits preserve all architectural invariants and **always keep the Knowledge Base synchronized with your changes**.

---

## 1. Living Knowledge Base Index

| Document | Read When You Need To… |
| :--- | :--- |
| [README.md](README.md) | Understand product overview, tech stack, demo login accounts (`admin@office.com`, `manager@office.com`, `employee@office.com`, `account@office.com`), official Samanvay brand colors, and visual UI tour (`docs/screenshots/*.png`). |
| [docs/AUTO_KNOWLEDGE_INDEX.md](docs/AUTO_KNOWLEDGE_INDEX.md) | Inspect an always-current auto-generated inventory of every Prisma model, App Router page, API route handler (`GET/POST/PUT/PATCH/DELETE`), `src/lib/*` library, and `src/components/*` component. |
| [docs/KNOWLEDGE_BASE.md](docs/KNOWLEDGE_BASE.md) | Review multi-organization workspace rules, 6 RBAC levels, role defaults, approval notification inbox, `/demo-control`, and Samanvay vs. custom organization white-labeling. |
| [docs/MODULES_AND_WORKFLOWS.md](docs/MODULES_AND_WORKFLOWS.md) | Modify functional behavior for Stock, Invoices, Employees, Attendance & Leaves, Company Calendar, 6-stage Employee Loans + E-Sign Sanction/NOC + auto-adjusting EMI/penalty math, or Document Vault. |
| [docs/ARCHITECTURE_AND_DATABASE.md](docs/ARCHITECTURE_AND_DATABASE.md) | Work with the 29-model Prisma schema, Edge JWT middleware (`src/middleware.ts`), pooled Cloud Postgres connections (`src/lib/prisma.ts`), or the gzipped demo snapshot engine (`src/lib/demo-snapshot.ts`). |
| [docs/CLOUD_DEPLOY_AND_GITHUB_SYNC.md](docs/CLOUD_DEPLOY_AND_GITHUB_SYNC.md) | Deploy the current demo on Vercel + Cloud Postgres, move later to Cloudflare / Docker / any PaaS, use the GitHub owner `/demo-control` remote, or sync updates via `npm run github:sync`. |

---

## 2. Mandatory Rule: Keep Knowledge Base Always Updated

Whenever you add, rename, or change:
- **Database models or fields** (`prisma/schema.prisma`),
- **API routes, auth rules, or env vars** (`src/app/api/**`, `.env.example`),
- **UI pages, modules, sub-tabs, or user workflows** (`src/app/**`, `src/components/**`),
- **Demo accounts or seeded sample data** (`prisma/seed.ts`, `prisma/dev.db`),

you **MUST** in the same change:
1. Run `npm run kb:update` (`tsx scripts/update-knowledge-base.ts`) to regenerate `docs/AUTO_KNOWLEDGE_INDEX.md` (note: `.githooks/pre-commit` and `npm run github:sync` also run this automatically before commit/push).
2. Update the relevant narrative doc (`README.md`, `docs/KNOWLEDGE_BASE.md`, `docs/MODULES_AND_WORKFLOWS.md`, `docs/ARCHITECTURE_AND_DATABASE.md`, or `docs/CLOUD_DEPLOY_AND_GITHUB_SYNC.md`) so behavioral docs never drift from actual code.
3. If seeded/sample data changed for cloud demos, run `npm run db:snapshot:export` to update `prisma/demo-snapshot.json.gz`.

---

## 3. Critical Architectural Invariants (Do Not Break)

1. **Dynamic vs. Default Samanvay Branding (`AppShell.tsx`, `login/page.tsx`, `WorkspaceSettingsCenter.tsx`, `payslip-config.ts`)**:
   - Organizations without custom overrides automatically inherit **Samanvay Official Default Branding** (`/brand/samanvay-icon.png`, `SAMANVAY`, `UNIFIED OPERATIONS PORTAL`, `#0F1035` / `#181240` / `#1CA39E` / `#2573B8` / `#F4F7FA`).
   - Organizations with custom logo, **Browser Tab Favicon** (`/api/favicon` + `syncBrowserFavicon`), **Brand Name**, **Company Legal Name**, **Sidebar Title Mode (`BRAND_NAME` / `COMPANY_NAME` / `BOTH`)**, **Sidebar Tagline Visibility**, **Font Color + Bold/Italic/Underline (`TextColorConfig`)**, or **Portal Theme** dynamically render their configured identity across every screen.
   - Do **not** restore a static `src/app/icon.png`; browser favicons are dynamically served via `src/app/api/favicon/route.ts` and `generateMetadata()` in `src/app/layout.tsx`.
2. **E-Sign Slot Markers (`src/lib/document-studio.ts`)**:
   - Keep `<!--OPSPULSE_ESIGN_SLOT_START-->` and `<!--OPSPULSE_ESIGN_SLOT_END-->` verbatim so existing signed/pending documents in `EmployeeDocument` continue rendering correctly.
3. **GitHub Owner-Only `/demo-control`, `/repo-share`, & Private Knowledge Base (`src/lib/demo-control.ts`, `src/lib/repo-share.ts`, `/api/demo-control/knowledge-base`)**:
   - Never grant `admin@office.com` or generic `ADMIN` users access to `/demo-control`, `/api/demo-control/knowledge-base`, or the `Demo: ON` header pill, and never let them bypass `Demo: OFF`.
   - `/demo-control` (Demo ON/OFF remote, **Shareable Repo Link** `/repo-share` manager, and Private AI Knowledge Base tab) is strictly locked to verified GitHub repository owner(s) listed in `DEMO_OWNER_GITHUB_LOGIN` (default `parag-suthar94-dev`) via the signed `HttpOnly` `samanvay_demo_owner` cookie. Never expose `repoShareKey` or `repoShareSeed` to unauthenticated callers, and never bundle `AGENTS.md`, `GEMINI.md`, `docs/*.md`, `.env*`, or `demo-control` source into `prisma/repo-share-snapshot.json.gz`.
   - **Privacy Rule for `README.md`**: Never include `/demo-control`, `/repo-share` owner instructions, `11-demo-on-off-remote.png`, or internal Knowledge Base links (`AGENTS.md`, `GEMINI.md`, `docs/*.md`) in public `README.md`; keep them private for the GitHub repository owner only.
4. **Hosting-Agnostic Portability & Prisma Dual-Mode (Local SQLite <-> Cloud PostgreSQL)**:
   - Keep Samanvay vendor-neutral so it runs identically on Cloudflare (`wrangler.jsonc`, `HYPERDRIVE_URL`), Docker (`Dockerfile`, `docker-compose.yml`), any Node PaaS, and the Vercel demo (`scripts/cloud-build.ts`, `src/lib/public-origin.ts`, `/api/health`).
   - Keep `scripts/db-snapshot.ts` supporting `use-sqlite` / `use-postgres` and keep `outputFileTracingIncludes` in `next.config.ts` bundling `prisma/demo-snapshot.json.gz`.
5. **Security & Git Hygiene**:
   - Never commit `.env*`, `.vercel`, `prisma/*.db*`, or GitHub/OAuth tokens. Run `npx tsc --noEmit` after TypeScript edits.

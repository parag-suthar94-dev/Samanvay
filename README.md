<div align="center">
  <img src="./public/brand/samanvay-logo-horizontal-dark.jpg" alt="Samanvay — Unified Operations Portal" width="680" />

  <h1>SAMANVAY — Unified Operations Portal</h1>
  <p><strong>Attendance & Shifts · HR & Workforce · Payroll & Loans (E-Sign) · Stock & Inventory · Invoices · Document & Letterhead Vault</strong></p>

  <p>
    <img src="https://img.shields.io/badge/Next.js-15.5_App_Router-0F1035?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js 15" />
    <img src="https://img.shields.io/badge/React-19-1CA39E?style=for-the-badge&logo=react&logoColor=white" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.8-2573B8?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 5" />
    <img src="https://img.shields.io/badge/Prisma-6.5-3A53B4?style=for-the-badge&logo=prisma&logoColor=white" alt="Prisma 6.5" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-4.1-38286E?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
    <img src="https://img.shields.io/badge/Vercel-Demo_Host-181240?style=for-the-badge&logo=vercel&logoColor=white" alt="Vercel Cloud Demo" />
    <img src="https://img.shields.io/badge/Cloudflare_&_Docker-Portable-F38020?style=for-the-badge&logo=cloudflare&logoColor=white" alt="Cloudflare & Docker Portable" />
  </p>
</div>

---

## Overview

**Samanvay** is a full-stack, multi-organization ERP, HRMS, and Operations Management web portal engineered with **Next.js 15 App Router**, **React 19**, **Prisma ORM**, and **Tailwind CSS 4**. Currently hosted on **Vercel + Cloud PostgreSQL for live multi-device demoing**, it is architected to be **100% hosting-agnostic**—ready for production cutover to **Cloudflare** (Workers/Hyperdrive or Containers), **Docker Compose**, **Railway**, **Render**, **Fly.io**, **Coolify**, **AWS**, or any **Linux VPS** with zero vendor lock-in. It includes a pre-hydrated **29-model database snapshot**, granular role-based access control (**RBAC**), dynamic per-organization white-label branding with automatic Samanvay defaults, `/api/health` container readiness checks, and a **1-Tap Web Demo ON/OFF Remote** (`/demo-control`) accessible from any phone, tablet, or desktop browser.

### Core Modules (Mapped to Samanvay's Four Interwoven Loops)

1. **Attendance & Shifts** — Daily attendance logs, time policies, sandwich leave rules, compensatory leave & regularization requests, late/early tracking, and interactive **Company Calendar** (festive icons for Diwali, Dhanteras, Kali Chaudas, Padatar Divas, Gujarati New Year, Labh Pancham, team birthdays, work anniversaries, and Company Founding Day).
2. **HR & Workforce** — Employee directory (Horilla card & table views), interactive organization chart, onboarding/offboarding workflows, asset batches & allocations, organization policies with read-acknowledgement tracking, and recruitment pipeline.
3. **Payroll, Finance & Employee Loans** — Monthly payroll processing, custom payslip layout studio, reimbursements & encashments, 2-way contracts, rent ledgers, and a **6-stage Employee Loan & Salary Advance Ledger** with Admin proposal terms, Employee **E-Sign Sanction Letter** in Vault, UTR disbursement, live auto-adjusting interest/interest-free EMI repayment schedule (including missed-month penalty rules), and automatic **No-Dues Certificate (NOC)**.
4. **Stock, Invoicing & Smart Document Vault** — Multi-label stock inventory (`Pantry`, `Stationery`, `Housekeeping`, `Printing`, custom labels) with real-time Stock In/Out & vendor bills, dual-direction multi-brand GST **Invoices & Billing Hub**, Form 16 TDS certificates, and a **Smart A4 Document & Letterhead Studio** with automated gender/pronoun inflection, custom signatures/stamps, and E-Sign Vault delivery.

---

## Multi-Device Cloud Demo (Vercel) & 1-Tap ON/OFF Remote

Samanvay is built to run 100% in the cloud via **GitHub -> Vercel** so you can open and demo it from **any phone, tablet, or laptop** without running a local development server:

- **GitHub Repo Owner 1-Tap Switch (`/demo-control`)**:
  - Demo ON/OFF controls are **restricted exclusively to the GitHub repository owner (`@parag-suthar94-dev`)** across any phone, tablet, or desktop browser. Public demo logins (including `admin@office.com`) do **not** see the `Demo: ON` header button and cannot toggle `/demo-control`.
  - Unlock `/demo-control` on any device via **1-click GitHub OAuth Sign-In** (`Sign in with GitHub`) or **GitHub Personal Access Token verification** (`read:user`), which sets an encrypted 30-day HTTP-only cookie (`samanvay_demo_owner`) and reveals the `Demo: ON` / `Demo: OFF` header toggle for that browser/device.
  - **When `Demo: ON`**: All demo accounts (`Admin`, `Manager`, `Employee`, `Accountant`) and invited users can sign in normally.
  - **When `Demo: OFF`**: All public & demo accounts (`admin@office.com`, `employee@office.com`, `manager@office.com`, `account@office.com`, etc.) are paused at `/login` with your customizable notice, while any browser verified as the GitHub repository owner remains unlocked.
- **Hard Cloud Pause (Vercel Dashboard)**:
  - Open your Vercel project on any browser -> **Project Settings -> General -> Pause Project** to completely take the deployment offline, and **Unpause Project** whenever needed.
- **Zero-Config Snapshot Hydration**:
  - `prisma/demo-snapshot.json.gz` bundles all 29 database tables in foreign-key dependency order. When connected to a fresh Cloud PostgreSQL database on Vercel, `ensureBootstrapped()` (`src/lib/prisma.ts`) detects an empty `User` table on the very first request and restores all organizations, employees, festive calendar icons, loan ledgers, invoice templates, and Vault documents automatically.

---

## Demo Login Accounts & Role Permissions

All four role-based accounts below are pre-seeded in `prisma/seed.ts` and `prisma/demo-snapshot.json.gz`:

| Role | Email | Password | Access Scope & Capabilities |
| :--- | :--- | :--- | :--- |
| **Office Admin** | `admin@office.com` | `admin123` | Full ERP workspace control across all organizations, user invites, role RBAC matrix, org branding & theme studio, loan sanction/disbursement, and approvals inbox. |
| **Operations Manager** | `manager@office.com` | `manager123` | Operational management across Employees, Attendance & Leave approvals, Payroll & Loan proposals/EMI penalties, Stock In/Out, Assets, Recruitment, and change approval reviews. |
| **Employee (`Aarav Mehta`)** | `employee@office.com` | `emp123` | Self-service profile, My Attendances, My Leave Requests, Salary Slips, submitting Employee Loan requests + **Approve & E-Sign Sanction Letters**, live loan repayment schedule, and Employee Document & NDA Vault. |
| **Accountant / External Biller** | `account@office.com` | `account123` | Focused financial workspace for **Raise Invoice** (`InvoiceGenerator`, client billing) and viewing **Organization Policies**. |

---

## Technology Stack

| Layer | Technology / Library | Role in Samanvay |
| :--- | :--- | :--- |
| **Framework & Routing** | **Next.js 15.5** (App Router, SSR + API Routes) | Full-stack application server, optimistic navigation shell, route handlers & Edge middleware |
| **Frontend Runtime** | **React 19** + **TypeScript 5.8** | Strict type-safe interactive portals, real-time previews, printable A4 views |
| **Styling & Design System** | **Tailwind CSS 4.1** + CSS Custom Properties (`--samanvay-*`, `--org-*`) | Responsive multi-viewport UI, per-organization live CSS variable theme engine |
| **Typography** | `Montserrat` (headings) · `Plus Jakarta Sans` (taglines) · `Inter` (`tabular-nums`) | High-legibility executive UI & aligned numerical payroll/stock columns |
| **ORM & Database** | **Prisma 6.5** (Cloud **PostgreSQL** in production · **SQLite** locally) | 29 relational models covering multi-org HR, stock, invoices, loans, documents & RBAC |
| **Authentication & Security** | **`jose`** (Edge JWT cookies) · **`bcryptjs`** (password hashing) | Edge-compatible `stock_att_session` verification, invite/reset tokens, Gmail OAuth hooks, RBAC middleware & Demo Gate |
| **Icons & Visuals** | **`lucide-react`** + Custom Festive SVG Icon Registry | Clean vector UI controls + Diwali, Dhanteras, Kali Chaudas, Gujarati New Year, Founding Day icons |
| **Document & PDF Studio** | HTML5-to-Print A4 Letterhead Engine + E-Sign Injection Slots | Smart HR templates (NDA, Offer, Joining, Relieving, Loan Sanction Letter, NOC) with multi-color brand headers & signature/stamp positioning |
| **Snapshot & Cloud Sync** | Gzipped JSON snapshot (`zlib`) + `tsx` CLI (`scripts/db-snapshot.ts`) | Lossless SQLite <-> PostgreSQL portability & automated GitHub push helper (`npm run github:sync`) |

---

## Official Brand System & Dynamic Organization White-Labeling

Samanvay uses an adaptive **per-organization branding resolver** across `AppShell.tsx`, `login/page.tsx`, `WorkspaceSettingsCenter.tsx`, `PayslipRenderer.tsx`, and `DocumentLetterheadSheet.tsx`:

1. **Default Samanvay Branding (Automatic Fallback)**:
   - Whenever an organization has no custom logo, brand name, company title, tagline, or theme configured (or via the 1-click **`Use Samanvay Default Branding`** button), the portal automatically displays the official **Samanvay** emblem (`/brand/samanvay-icon.png`), `SAMANVAY` wordmark, `UNIFIED OPERATIONS PORTAL` tagline, and Samanvay palette:
     - **Midnight Navy Sidebar**: `#0F1035` · **Deep Indigo Navy Headings**: `#181240`
     - **Vibrant Teal (`Attendance`)**: `#1CA39E` · **Cerulean Blue (`HR / Primary`)**: `#2573B8`
     - **Royal Cobalt (`Payroll`)**: `#3A53B4` · **Violet-Indigo (`Stock`)**: `#38286E`
     - **Ice Gray-White Canvas**: `#F4F7FA`
2. **Dynamic Custom Organization Branding, Favicon & Font Customizer**:
   - When an organization configures a custom logo, **Browser Tab Favicon** (defaults to the org logo automatically or supports a dedicated custom upload), **Workspace Short / Brand Name**, **Company Legal Name**, **Organization Tagline**, or **Portal Theme**, switching organizations dynamically updates the browser favicon, Sidebar Masthead, Mobile Header, Topbar Pill, Login Screen, Salary Slips, Invoices, and A4 Letterheads.
   - Configurable **Sidebar Masthead Options** let each organization choose whether the sidebar top title shows **Workspace Short / Brand Name**, **Company Legal Name**, or **Show Both**, plus whether to **Show or Hide the Tagline** in the sidebar.
   - Supports independent **Bold (`B`) · Italic (`I`) · Underline (`U`)** toggles alongside multi-color styling (`Default`, `1 Color`, `By Word` [Split / Alternate / Click Each Word], `By Length (%)`, and `Linear Gradient`) across Sidebar, Login, Salary Slips, and Document Letterheads for:
     - **Workspace Short / Brand Name** (`brandNameColor`)
     - **Company Legal Name** (`companyNameColor`)
     - **Organization Tagline** (`taglineColor`)

---

## Visual Walkthrough — Live Application Screenshots

### 1. Samanvay Login & Self-Service Activation (`/login`)
![Samanvay Login Portal](./docs/screenshots/01-login-portal.png)
*Automatic role & organization detection, Google/Gmail sign-in support, invitation linking, and live Demo ON/OFF pause awareness.*

### 2. Executive Operations Dashboard (`/dashboard`)
![Executive Operations Dashboard](./docs/screenshots/02-executive-dashboard.png)
*Organization announcements, birthday & work anniversary reminders, Company Founding Day & marked milestones, attendance/payroll/assets/stock telemetry cards, and pending approvals inbox.*

### 3. Real-Time Stock & Inventory Management (`/stock?tab=inventory`)
![Stock Inventory Manager](./docs/screenshots/03-stock-inventory.png)
*Custom stock category labels (`Pantry`, `Stationery`, `Housekeeping`, `Printing`), healthy/low/out-of-stock status alerts, 1-click Stock In/Out ledger, and bulk CSV import/export.*

### 4. Employee Directory & Workforce Compensation (`/employees?tab=employees`)
![Employee Directory](./docs/screenshots/04-employees-workforce.png)
*Multi-organization staff filter, contract CTC & hourly breakdowns, free leave quotas, bank/PAN details, profile drawer, and Horilla card/table views.*

### 5. Company Calendar & Festive Celebrations (`/holidays?tab=celebrations-calendar`)
![Company Calendar & Festive Holidays](./docs/screenshots/05-company-calendar.png)
*Unified interactive calendar combining Employee Birthdays, Work Anniversaries, Public Holidays (Dhanteras, Kali Chaudas, Deepavali, Padtar Divas, Gujarati New Year, Labh Pancham), and manual Company Founding Day / special milestones.*

### 6. Employee Loans, E-Sign Sanction & Live Repayment Ledger (`/payroll?tab=loans-advances`)
![Employee Loans and Live EMI Ledger](./docs/screenshots/06-payroll-and-loans-esign.png)
*Role-scoped 6-stage loan workflow: Employee Request -> Admin/Manager Proposal -> Employee Approve/Deny + E-Sign Sanction Letter -> Bank/Cash Disbursement -> Auto-adjusting missed-EMI & bank-style penalty ledger -> Automatic Closure NOC.*

### 7. Dual-Direction Invoicing & Multi-Brand Templates (`/invoices?tab=templates`)
![Multi-Brand Invoice Studio](./docs/screenshots/07-invoices-billing.png)
*Independent brand invoice templates (`Classic Corporate`, `Modern Stripe`), organization invoice generator with PDF export, Accountant `Raise Invoice` workflow, and client directory.*

### 8. Smart Document, Letterhead & E-Sign Vault (`/documents?tab=document-studio`)
![Smart Document & Letterhead Studio](./docs/screenshots/08-documents-letterhead-vault.png)
*14 dynamic HR/Legal/Loan letter templates with automatic gender/pronoun inflection, multi-page A4 print/PDF preview, dual signatures & rubber stamps, and interactive Employee Vault E-Sign.*

### 9. Organization Profile, Favicon, Sidebar Title & Font Color Studio (`/settings?tab=organization`)
![Organization & Brand Name Font Color Settings](./docs/screenshots/09-org-branding-customization.png)
*Customize Organization Logo & Browser Tab Favicon (with Samanvay default fallback), Sidebar Top Title (`Brand Name` / `Company Legal Name` / `Both`), Sidebar Tagline Show/Hide toggle, Workspace Short / Brand Name Font Color, Company Name Font Color, Tagline Font Color, 12 Portal Themes, and live previews.*

### 10. Dynamic Multi-Organization Branding Switch (Live Custom Org)
![Dynamic Custom Organization Branding](./docs/screenshots/10-custom-org-branding-switch.png)
*Switching organizations in 1 click dynamically transforms the browser tab favicon, Sidebar Masthead logo, multi-color `BrandText`, tagline, legal subtitle, topbar org pill, and portal theme (`Sibyll Software` shown live alongside `Samanvay`).*

### 11. GitHub Owner-Only Demo ON/OFF Remote (`/demo-control`)
![Demo ON/OFF Remote Control](./docs/screenshots/11-demo-on-off-remote.png)
*Repo-owner-only mobile & desktop remote (`/demo-control`) protected by GitHub owner verification (`@parag-suthar94-dev` via GitHub OAuth or Token) to pause or resume all demo access from any device.*

---

## Local Development, Snapshot Export & GitHub Sync

### Local Setup (SQLite Mode)

```bash
npm install
npx prisma generate
npx prisma db push
npm run db:seed
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Portable Cloud PostgreSQL & Cloudflare / Docker Cutover (Zero Vendor Lock-In)

Vercel hosts the current multi-device demo, while the codebase is fully portable to Cloudflare, Docker, Railway, Render, Fly.io, AWS, or your own VPS:

```bash
# 1. Self-hosted / VPS / Docker Compose (PostgreSQL 16 + Samanvay standalone container)
docker compose up -d --build

# 2. Cloudflare (Hyperdrive / Workers / Containers via wrangler.jsonc + Dockerfile)
# Set secrets (DATABASE_URL / HYPERDRIVE_URL, JWT_SECRET, NEXT_PUBLIC_APP_URL) & deploy

# 3. Manual PostgreSQL switch for any PaaS (switches schema provider -> postgresql)
npm run db:use-postgres
npx prisma db push
npm run db:snapshot:restore
```

> To switch back to local SQLite development at any time: `npm run db:use-sqlite`. See [`docs/CLOUD_DEPLOY_AND_GITHUB_SYNC.md`](docs/CLOUD_DEPLOY_AND_GITHUB_SYNC.md) for full Cloudflare, Docker, and multi-host steps.

### Push Local Changes to GitHub (Auto-Updates GitHub & Connected Vercel Demo)

```bash
# Stage & push code changes cleanly
npm run github:sync -- "Describe your update"

# Re-export prisma/demo-snapshot.json.gz from local DB before committing & pushing
npm run github:sync -- --with-snapshot "Updated demo data"
```

---

## AI-Ready Living Knowledge Base (Auto-Updated on Every Change)

Samanvay ships with a self-maintaining Knowledge Base designed so any AI coding assistant (Antigravity, Gemini, Claude Code, Codex, Cursor, GitHub Copilot) understands the exact architecture and **keeps documentation synchronized on every change**:

- **`AGENTS.md`**, **`GEMINI.md`**, and **`.agents/rules/knowledge-base-sync.md`** instruct AI tools automatically on repository invariants and enforce doc updates whenever code, schema, UI, or APIs change.
- **`npm run kb:update`** (`scripts/update-knowledge-base.ts`) introspects Prisma models, App Router pages, HTTP methods on every API endpoint, libraries, and UI components into **[`docs/AUTO_KNOWLEDGE_INDEX.md`](docs/AUTO_KNOWLEDGE_INDEX.md)**.
- **Automatic Sync on Commit & Push**: `.githooks/pre-commit` (activated via `git config core.hooksPath .githooks` / `npm install`) and `npm run github:sync` run `npm run kb:update` automatically before commits and GitHub pushes.

| Document | Contents |
| :--- | :--- |
| [AI Agent Guide (`AGENTS.md`)](AGENTS.md) | Architectural invariants, rules for future AI edits & Knowledge Base checklist |
| [Auto Knowledge Index](docs/AUTO_KNOWLEDGE_INDEX.md) | Live auto-generated map of all Prisma models, routes, API endpoints, libs & components |
| [Master Knowledge Base](docs/KNOWLEDGE_BASE.md) | Platform overview, multi-organization workspaces, RBAC model, approval workflow, theme & date/time settings, and demo credentials |
| [Modules & Workflows](docs/MODULES_AND_WORKFLOWS.md) | Detailed functional specs for Stock, Invoices, Employees, Attendance & Leaves, Company Calendar, Payroll & Loans/Advances (6-stage E-Sign & Missed-EMI engine), Document Vault, Assets & Recruitment |
| [Architecture & Database](docs/ARCHITECTURE_AND_DATABASE.md) | Directory structure, all 29 Prisma models, API endpoints, Edge JWT auth, Demo Gate middleware & compressed snapshot restore system |
| [Cloud Deploy & GitHub Sync](docs/CLOUD_DEPLOY_AND_GITHUB_SYNC.md) | No-local-server cloud operations guide, Vercel + Cloud PostgreSQL deployment, `/demo-control` remote ON/OFF, and local-to-GitHub sync |

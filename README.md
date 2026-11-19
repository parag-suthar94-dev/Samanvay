# Samanvay — Unified Stock, HRMS, Attendance, Payroll, Invoices & Document Vault Suite

**Samanvay** is a full-stack multi-organization ERP & HRMS portal built with **Next.js 15 App Router**, **React 19**, **Prisma ORM**, and **Tailwind CSS 4**, ready to run entirely in the cloud on **GitHub + Vercel + Cloud PostgreSQL** with zero local server required, plus a built-in **1-Tap Web Demo ON / OFF Remote** (`/demo-control`).

---

## Knowledge Base Index

| Document | Contents |
|---|---|
| [Master Knowledge Base](docs/KNOWLEDGE_BASE.md) | Platform overview, multi-organization workspaces, RBAC model, approval workflow, theme & date/time settings, and demo credentials |
| [Modules & Workflows](docs/MODULES_AND_WORKFLOWS.md) | Detailed functional specs for Stock, Invoices, Employees, Attendance & Leaves, Public Holidays & Company Calendar, Payroll & Loans/Advances (6-stage E-Sign & Missed-EMI engine), Documents Vault, Assets, Recruitment, Onboarding, Offboarding & Reports |
| [Architecture & Database](docs/ARCHITECTURE_AND_DATABASE.md) | Tech stack, directory structure, all 29 Prisma models, API endpoints, JWT auth, Demo Gate middleware, and snapshot restore system |
| [Cloud Deploy & GitHub Sync](docs/CLOUD_DEPLOY_AND_GITHUB_SYNC.md) | No-local-server cloud operations guide, pushing updates from local Mac to GitHub (`npm run github:sync`), using `/demo-control` ON/OFF from any device, and Vercel Pause/Unpause |

---

## Default Login Accounts (Preloaded in Demo Snapshot)

| Role | Email | Password | Portal Scope |
|---|---|---|---|
| **Office Admin** | `admin@office.com` | `admin123` | Full workspace control across all organizations & Demo ON/OFF remote |
| **HR / Operations Manager** | `manager@office.com` | `manager123` | Operational management across modules, approvals & loans |
| **Employee (`Aarav Mehta`)** | `employee@office.com` | `emp123` | Self-service profile, attendance, leaves, payslips, requests, Loan requests/E-Sign & Document Vault |
| **Accountant / External Biller** | `account@office.com` | `acc123` *(or Admin-set)* | Focused access to Invoices (`Raise Invoice`) and Organization Policies |

---

## Web Demo ON / OFF Control (Any Phone, Tablet, or Computer)

When hosted on Vercel, you can access Samanvay from any browser worldwide with no local machine running.

1. **Software 1-Tap Visitor Switch (`/demo-control`)**:
   - Sign in as Admin and click the **`Demo: ON` / `Demo: OFF`** pill in the top header, **or** open `/demo-control` directly on any mobile phone / desktop browser (protected by Admin credentials or a custom **Quick Demo PIN**).
   - **Demo ON**: All visitors & demo accounts can log in and browse.
   - **Demo OFF**: Non-admin logins (`employee@office.com`, `manager@office.com`, `account@office.com`, etc.) and API sessions are blocked with your custom paused message on `/login`, while `ADMIN` login stays open so you can manage or turn it back ON anytime.
2. **Hard Cloud Shutdown (Vercel)**:
   - Open your Vercel Dashboard on any device → **Project Settings → General → Pause Project** to completely take the deployment offline, and **Unpause Project** to restore it.

---

## Cloud Database & Zero-Config Demo Snapshot

- This repository includes **`prisma/demo-snapshot.json.gz`**, a compressed export of all **29 Prisma tables** (organizations, role permissions, custom holidays & icons, employees, attendance, payroll, loan ledgers, invoice templates, and Vault documents).
- When deployed to an empty **Cloud PostgreSQL** database on Vercel, `ensureBootstrapped()` (`src/lib/prisma.ts`) automatically detects an empty database on the first request and hydrates the entire demo snapshot safely in foreign-key dependency order (`restoreDatabaseSnapshotIfEmpty`).

---

## Quick Commands (Local Development & GitHub Sync)

### Push Updates from Local Mac to GitHub (Auto-Deploys Web Demo)
```bash
# Commit & push code changes to GitHub
npm run github:sync -- "Describe your change"

# Also re-export current local SQLite demo data before pushing
npm run github:sync -- --with-snapshot "Updated demo data"
```

### Run Locally (SQLite)
```bash
npm install
npx prisma generate
npx prisma db push
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

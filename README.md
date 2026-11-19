<div align="center">
  <img src="./public/brand/samanvay-logo-horizontal-dark.jpg" alt="Samanvay — Unified Operations Portal" width="680" />

  <h1>SAMANVAY — Unified Operations Portal</h1>
  <p><strong>Attendance & Shifts · HR & Workforce · Payroll & Loans (E-Sign) · Stock & Inventory · Invoices · Document & Letterhead Vault</strong></p>

  <p>
    <a href="https://samanvay-delta.vercel.app"><img src="https://img.shields.io/badge/Live_Demo-Vercel_Cloud-1CA39E?style=for-the-badge&logo=vercel&logoColor=white" alt="Live Vercel Cloud Demo" /></a>
    <img src="https://img.shields.io/badge/Next.js-15.5_App_Router-0F1035?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js 15" />
    <img src="https://img.shields.io/badge/React-19-1CA39E?style=for-the-badge&logo=react&logoColor=white" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.8-2573B8?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 5" />
    <img src="https://img.shields.io/badge/Prisma-6.5-3A53B4?style=for-the-badge&logo=prisma&logoColor=white" alt="Prisma 6.5" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-4.1-38286E?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
    <img src="https://img.shields.io/badge/Cloudflare_&_Docker-Portable-F38020?style=for-the-badge&logo=cloudflare&logoColor=white" alt="Cloudflare & Docker Portable" />
  </p>
</div>

---

## Live Multi-Device Cloud Demo

- **Live Web App URL**: [https://samanvay-delta.vercel.app](https://samanvay-delta.vercel.app) *(open from any desktop, tablet, or mobile browser — no local server required)*
- Sign in using any of the pre-seeded role accounts below to explore multi-organization branding, live payroll & loan workflows, stock & GST billing, and document e-signing.

---

## Overview

**Samanvay** is a full-stack, multi-organization ERP, HRMS, and Operations Management web portal engineered with **Next.js 15 App Router**, **React 19**, **Prisma ORM**, and **Tailwind CSS 4**. Currently hosted on **Vercel** for live multi-device evaluation, it is architected to be **100% hosting-agnostic**—ready for production cutover to **Cloudflare** (Workers/Hyperdrive or Containers), **Docker Compose**, **Railway**, **Render**, **Fly.io**, **Coolify**, **AWS**, or any **Linux VPS** with zero vendor lock-in.

### Core Modules (Mapped to Samanvay's Four Interwoven Loops)

1. **Attendance & Shifts** — Daily attendance logs, time policies, sandwich leave rules, compensatory leave & regularization requests, late/early tracking, and interactive **Company Calendar** (festive icons for Diwali, Dhanteras, Kali Chaudas, Padatar Divas, Gujarati New Year, Labh Pancham, team birthdays, work anniversaries, and Company Founding Day).
2. **HR & Workforce** — Employee directory across multiple organizations (Horilla card & table views), interactive organization chart, onboarding/offboarding workflows, asset batches & allocations, organization policies with read-acknowledgement tracking, and recruitment pipeline.
3. **Payroll, Finance & Employee Loans** — Monthly payroll processing, custom payslip layout studio, reimbursements & encashments, 2-way contracts, rent & TDS property ledgers, and a **6-stage Employee Loan & Salary Advance Ledger** with Admin proposal terms, Employee **E-Sign Sanction Letter** in Vault, UTR disbursement, live auto-adjusting interest/interest-free EMI repayment schedule (including missed-month penalty rules), and automatic **No-Dues Certificate (NOC)**.
4. **Stock, Invoicing & Smart Document Vault** — Multi-label stock inventory (`Pantry`, `Stationery`, `Housekeeping`, `Printing`, custom labels) with real-time Stock In/Out & GST vendor bills, dual-direction multi-brand GST **Invoices & Billing Hub**, client directory, Form 16 TDS certificates, and a **Smart A4 Document & Letterhead Studio** with automated gender/pronoun inflection, custom signatures/stamps, and E-Sign Vault delivery.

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
| **ORM & Database** | **Prisma 6.5** (**PostgreSQL** in production · **SQLite** locally & instant cloud demo fallback) | 29 relational models covering multi-org HR, stock, invoices, rent, loans, documents & RBAC |
| **Authentication & Security** | **`jose`** (Edge JWT cookies) · **`bcryptjs`** (password hashing) | Edge-compatible `stock_att_session` verification, invite/reset tokens, Gmail OAuth hooks & RBAC middleware |
| **Icons & Visuals** | **`lucide-react`** + Custom Festive SVG Icon Registry | Clean vector UI controls + Diwali, Dhanteras, Kali Chaudas, Gujarati New Year, Founding Day icons |
| **Document & PDF Studio** | HTML5-to-Print A4 Letterhead Engine + E-Sign Injection Slots | Smart HR templates (NDA, Offer, Joining, Relieving, Loan Sanction Letter, NOC) with multi-color brand headers & signature/stamp positioning |
| **Portability & Containers** | Docker Multi-Stage (`standalone`) · `wrangler.jsonc` · `/api/health` | Zero vendor lock-in across Vercel, Cloudflare, Docker Compose, Railway, Render, Fly.io, and VPS |

---

## Official Brand System & Dynamic Organization White-Labeling

Samanvay uses an adaptive **per-organization branding resolver** across the entire application (`AppShell`, `Login`, `WorkspaceSettingsCenter`, `PayslipRenderer`, and `DocumentLetterheadSheet`):

1. **Default Samanvay Branding (Automatic Fallback)**:
   - Whenever an organization has no custom logo, brand name, company title, tagline, or theme configured (or via **`Use Samanvay Default Branding`**), the portal automatically displays the official **Samanvay** emblem (`/brand/samanvay-icon.png`), `SAMANVAY` wordmark, `UNIFIED OPERATIONS PORTAL` tagline, and Samanvay palette:
     - **Midnight Navy Sidebar**: `#0F1035` · **Deep Indigo Navy Headings**: `#181240`
     - **Vibrant Teal (`Attendance`)**: `#1CA39E` · **Cerulean Blue (`HR / Primary`)**: `#2573B8`
     - **Royal Cobalt (`Payroll`)**: `#3A53B4` · **Violet-Indigo (`Stock`)**: `#38286E`
     - **Ice Gray-White Canvas**: `#F4F7FA`
2. **Dynamic Custom Organization Branding, Favicon & Typography Studio**:
   - Configure custom logos, **Browser Tab Favicon** (inherits org logo automatically or accepts a dedicated custom favicon), **Workspace Short / Brand Name**, **Company Legal Name**, **Organization Tagline**, and **Portal Themes**.
   - **Sidebar Masthead Options** choose between displaying **Workspace Short / Brand Name**, **Company Legal Name**, or **Show Both**, plus showing or hiding the sidebar tagline.
   - Supports independent **Bold (`B`) · Italic (`I`) · Underline (`U`)** toggles alongside multi-color styling (`Default`, `1 Color`, `By Word` [Split / Alternate / Click Each Word], `By Length (%)`, and `Linear Gradient`) across Sidebar, Login, Salary Slips, and Document Letterheads.

---

## Visual Walkthrough — Live Application Screenshots

### 1. Samanvay Login & Self-Service Activation (`/login`)
![Samanvay Login Portal](./docs/screenshots/01-login-portal.png)
*Unified 4-loop operations overview (`Attendance`, `HRMS`, `Payroll & E-Sign Loans`, `Stock & Billing`), automatic role & organization detection, email/Google sign-in, and self-service invitation/password recovery.*

### 2. Executive Operations Dashboard (`/dashboard`)
![Executive Operations Dashboard](./docs/screenshots/02-executive-dashboard.png)
*Organization announcements, birthday & work anniversary reminders, Company Founding Day & marked milestones, attendance/payroll/assets/stock telemetry cards, and pending approvals inbox.*

### 3. Real-Time Stock & Inventory Management (`/stock?tab=inventory`)
![Stock Inventory Manager](./docs/screenshots/03-stock-inventory.png)
*Custom stock category labels (`Pantry`, `Stationery`, `Housekeeping`, `Printing`), healthy/low/out-of-stock status alerts, 1-click Stock In/Out ledger, vendor bills, and bulk CSV import/export.*

### 4. Employee Directory & Workforce Compensation (`/employees?tab=employees`)
![Employee Directory](./docs/screenshots/04-employees-workforce.png)
*Multi-organization staff roster, contract CTC & hourly breakdowns, free leave quotas, bank/PAN details, profile drawer, and Horilla card/table views.*

### 5. Company Calendar & Festive Celebrations (`/holidays?tab=celebrations-calendar`)
![Company Calendar & Festive Holidays](./docs/screenshots/05-company-calendar.png)
*Unified interactive calendar combining Employee Birthdays, Work Anniversaries, Public Holidays (Dhanteras, Kali Chaudas, Deepavali, Padtar Divas, Gujarati New Year, Labh Pancham), and manual Company Founding Day / special milestones.*

### 6. Employee Loans, E-Sign Sanction & Live Repayment Ledger (`/payroll?tab=loans-advances`)
![Employee Loans and Live EMI Ledger](./docs/screenshots/06-payroll-and-loans-esign.png)
*Role-scoped 6-stage loan workflow: Employee Request -> Admin/Manager Proposal -> Employee Approve/Deny + E-Sign Sanction Letter -> Bank/Cash Disbursement -> Auto-adjusting missed-EMI & bank-style penalty ledger -> Automatic Closure NOC.*

### 7. Dual-Direction Invoicing & Multi-Brand Billing Hub (`/invoices?tab=generator`)
![Multi-Brand Invoice Hub](./docs/screenshots/07-invoices-billing.png)
*Generated client GST invoices (`PAID`, `SENT`, `PARTIAL`), PDF export, Accountant `Raise Invoice` workflow, multi-brand templates, and commercial property rent ledgers.*

### 8. Smart Document, Letterhead & E-Sign Vault (`/documents?tab=document-studio`)
![Smart Document & Letterhead Studio](./docs/screenshots/08-documents-letterhead-vault.png)
*14 dynamic HR/Legal/Loan letter templates with automatic gender/pronoun inflection, multi-page A4 print/PDF preview, dual signatures & rubber stamps, and interactive Employee Vault E-Sign.*

### 9. Organization Profile, Favicon, Sidebar Title & Font Studio (`/settings?tab=organization`)
![Organization & Brand Name Font Color Settings](./docs/screenshots/09-org-branding-customization.png)
*Customize Organization Logo & Browser Tab Favicon (with Samanvay default fallback), Sidebar Top Title (`Brand Name` / `Company Legal Name` / `Both`), Tagline Show/Hide toggle, `B` / `I` / `U` + Multi-Color font editors, 12 Portal Themes, and live previews.*

### 10. Dynamic Multi-Organization Branding Switch (Live Custom Org)
![Dynamic Custom Organization Branding](./docs/screenshots/10-custom-org-branding-switch.png)
*Switching organizations dynamically transforms the browser tab favicon, Sidebar Masthead logo, multi-color `BrandText`, tagline, legal subtitle, topbar org pill, and portal theme (`Sibyll Software` shown live alongside `Samanvay`).*

---

## Local Development & Multi-Host Deployment

### Local Setup (SQLite Mode)

```bash
npm install
npx prisma generate
npx prisma db push
npm run db:seed
npx tsx scripts/seed-rich-demo.ts
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Portable Cloud PostgreSQL, Cloudflare & Docker Cutover

Samanvay works cleanly across Vercel, Cloudflare, Docker, Railway, Render, Fly.io, Coolify, and any Linux VPS:

```bash
# 1. Self-hosted / VPS / Docker Compose (PostgreSQL 16 + Samanvay standalone container)
docker compose up -d --build

# 2. Manual PostgreSQL switch for any PaaS (switches schema provider -> postgresql)
npm run db:use-postgres
npx prisma db push
npm run db:snapshot:restore
```

> To switch back to local SQLite development at any time: `npm run db:use-sqlite`. Healthcheck endpoint available at `GET /api/health`.

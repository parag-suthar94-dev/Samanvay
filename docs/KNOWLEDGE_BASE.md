# Samanvay Master Knowledge Base

## 1. Platform Summary
Samanvay is an integrated multi-company Operations & HR management platform designed for Indian SMEs and multi-entity organizations. It combines:
- **Operations**: Office Stock Inventory, **Expense & Petty Cash / Staff Advance Manager** (`/stock?tab=expenses`), Vendors & Bills, Dual-Direction **Indian GST Tax Invoice (`INV`) & Credit Note (`CRN`)** with Rule 46 validation, NIC IRP v1.1 JSON export, GST/No-GST toggle, Letterhead-style Signature & Stamp Studio, role-scoped **Multi-Agency Directory** (`/invoices?tab=agencies`), Multi-Brand Invoice Templates, Property Rent & Rent Payroll, and **Company Asset Register** (6 Condition statuses, `Purchased` vs `Assigned` lifecycle dates, Purchase Bill upload, and Per-Asset Repair Cost & Voucher History).
- **HRMS & Workforce**: Employees, Organization Chart, Work Schedules, Shift/Document Requests, Policies & Discipline, Recruitment Pipeline, and **Onboarding & Offboarding Document Checklists** (Company-Issued Letterhead `View & Send` + `Edit in Studio`, Employee Upload, HR Reminders, Employee Dashboard Checklist, and Offboarding Allocated Assets Clearance).
- **Time, Attendance & Leave**: Daily Attendance Logs, `Check In` Quick Modal & standalone `/desktop-checkin` companion, Biometric/Shift Time Policies, Late/Early tracking, Compensatory Off, Leave Balances, Sandwich vs. Just-Taken Leave Deduction rules, Public Holidays with Indian Festive Icon Studio, Automated Jan 1 Holiday Rollover, and Company Calendar (Marked Days + Birthdays + Work Anniversaries).
- **Payroll, Loans & Compliance**: Monthly Payroll Calculation, **Salary Increment / Decrement Tracker** (`/payroll?tab=revisions`) with automatic salary/TDS/PF/contract recalculation and effective-month-only Salary Slip breakdown, Statutory PF/PT/TDS & Tax Slabs (FY 2025-26 / 2026-27), Encashments & Reimbursements, 2-Way Employment Contracts, Bank-Style Loans & Salary Advances (6-Stage Workflow + Sanction E-Sign + Missed-EMI Auto-Adjustment + Closure NOC), PDF Salary Slips, **Document Studio Power Suite** (`Bulk Issue`, `Send Email`, 1-Click Placeholder Chips, Full-Screen Studio & Letterhead Config popup modal, Draft Auto-Save & Revision History), and E-Signed Employee Vault.

---

## 2. Multi-Organization Architecture
Samanvay supports multiple legal entities / companies within a single deployment (`src/lib/organization-store.ts`):
- **Default Organization** (`id: "default"`, *Samanvay Unified Operations*) and **Additional Workspace Organizations** created and edited under **Organization Details & Theme** (`/settings?tab=organization`). The demo workspace ships with two pre-seeded organizations: `default` (**Samanvay Unified Operations**) and `org_nexora_labs` (**Nexora Digital Labs Pvt. Ltd.** / `Nexora Labs`) for live multi-organization branding, theme, favicon, invoice, and letterhead switching.
- **Active Organization Switcher**: Admins and multi-org users can switch organizations cleanly from the top-left header dropdown (`/api/organization/switch`), stored per browser via cookie `opspulse_active_org` (`ACTIVE_ORG_COOKIE`), with optimistic header/theme transitions.
- **Custom Portal Theme & Org Tax/Contact Identity**: Each organization stores its own brand colors, sidebar background, topbar tint, canvas background, logo, address, separate **GSTIN / TAN / CIN** (`companyGstin`, `companyTan`, `companyCin`), **Multi-Role Contacts** (`companyContactsJson`), bank details, and payslip configuration (`AttendancePolicy.portalThemeJson` & `payslipConfigJson`).
- **Unified 7-Tab Settings Center** (`/settings`): `Organization Details & Theme` (`organization`), `Date & Time Format` (`datetime`), `Users & Invitations` (`users` with live Search & Filters), `Module Access` (`module-access`), `Profile Field Access` (`profile-access`), `Documents & Policies` (`documents-policies`), and `Download` (`apps` — Multi-OS Desktop Check-In Companion & Mobile Full Portal hub with auto-detected Recommended OS badge, also available at `/downloads`), unified with a **Sticky Save Bar** and **Unsaved-Changes Guard**.
- **Per-Organization Date & Time Format** (`/settings?tab=datetime`): Configurable patterns (`DD MMM YYYY`, `DD/MM/YYYY`, `YYYY-MM-DD`, etc.; 12-hour vs 24-hour time) formatted consistently across the UI via `useWorkspaceSession().formatDate` / `formatTime` / `formatDateTime` (`src/lib/datetime-format.ts`).

---

## 3. Role-Based Access Control (RBAC) & Approval Queue
RBAC is driven centrally by `src/lib/rbac.ts` (`RolePermission` table) and enforced both on the server (`src/lib/server-access.ts`, API routes) and in the UI (`RouteAccessGuard` inside `src/components/AppShell.tsx`):

### Access Levels
- `NONE` — Module/sub-module hidden from navigation and blocked at API (`403`).
- `READ` — Own-scoped read-only access (e.g., employee sees own payslips/attendance/calendar).
- `REQUEST` — Can view own records and submit requests (`REQUEST` routes enable request forms/modals and route write attempts into `ChangeApprovalRequest` where applicable, while keeping `data-ro-keep="true"` interactive buttons visible).
- `WRITE` — Create/edit scoped records; non-admin edits can submit approval requests via `createChangeApprovalRequest` when configured.
- `READ_ALL` — Organization-wide read-only visibility.
- `WRITE_ALL` — Organization-wide full administrative create/edit/approve/delete access (`ADMIN` & `MANAGER`).

### Default Roles
1. **`ADMIN`**: System administrator with full access across organizations, User & Role settings, Document Studio templates, Payroll finalization, and Loan proposals/disbursement.
2. **`MANAGER`**: Full operational approval access (`isFullAccessRole` returns `true` for both `ADMIN` and `MANAGER`).
3. **`EMPLOYEE`**: Self-service role scoped to own `employeeId`: My Profile, Organization Chart (`RO`), Requests (`REQ`), My Attendances (`RO`), My Leave Requests & Comp-Off (`REQ`), Loans & Reimbursements (`REQ`), Payslips (`RO`), My Documents & E-Sign Vault (`REQ`), Holidays & Company Calendar (`RO`), Income Tax/TDS (`RO`), Asset Requests (`REQ`).
4. **`ACCOUNTANT`**: Focused external billing role with `WRITE` access to `Invoices → Raise Invoice` (automatically gaining own-scoped `Invoices → Agencies` access under `/invoices?tab=agencies` so billers manage only their own saved agencies while `ADMIN`/`MANAGER` see and manage all workspace agencies) and `READ` access to `Organization Policies`.

### Cross-Role Approval Notifications
When any user requests a profile update, email change, or tracked change, `ChangeApprovalRequest` notifies reviewers in the top header **`Approvals`** badge (`/approvals`) and delivers decision notifications back to the requester in the **`Notifications`** popover (`requesterNotified` dismissal).

---

## 4. Public Website Demo Access Control & Secret Repo Link (`/demo-control` & `/repo-share`)
To let the repository owner manage demo access and share read-only repository access without making GitHub public:
- Access is restricted exclusively to the verified **GitHub repository owner** (`DEMO_OWNER_GITHUB_LOGIN`, default `parag-suthar94-dev`), verified via GitHub OAuth or a GitHub Personal Access Token (`samanvay_demo_owner` `HttpOnly` JWT cookie). Public/demo logins including `admin@office.com` never see the `Demo: ON` button and cannot access or toggle `/demo-control`.
- State is persisted in `HrRecord` (`module: "SYSTEM"`, `category: "DEMO_ACCESS_CONTROL"`).
- **Demo ON / OFF Remote**:
  - **When `Demo: ON`**: Normal logins succeed for all active roles.
  - **When `Demo: OFF`**: `/api/auth/login`, `/api/auth/signup`, and Google login return HTTP `503` with the configurable `pausedMessage` for all non-owner visitors (including demo `admin@office.com`). Existing non-owner sessions receive `503` from `/api/auth/me` and are redirected to `/login?paused=1`, while API mutations via `getAccessContext()` fail closed (`401`). Any browser verified as `@parag-suthar94-dev` remains unlocked.
- **Secret Shareable Repo Link (`/repo-share?key=<token>`)**:
  - While the GitHub repository stays `Private`, `/demo-control` → **Shareable Repo Link** generates an HMAC-signed secret URL (`computeRepoShareKey(repoShareSeed)` in `src/lib/repo-share.ts`) backed by `prisma/repo-share-snapshot.json.gz`.
  - Recipients with the secret link can browse the `README.md` showcase, screenshots (`/api/repo-share/asset`), and sanitized read-only source files without a GitHub login. Private owner docs (`AGENTS.md`, `GEMINI.md`, `docs/*.md`, `demo-control`, `.env*`) are never included in `repo-share-snapshot.json.gz`.
  - Owner controls in `/demo-control` can pause/enable the share link, toggle **README + Read-Only Code** vs **README & Screenshots Showcase Only**, or **Regenerate & Revoke Link** (`rotateRepoShareKey`).

---

## 5. Official Samanvay Brand Identity, Palette & Typography

**Portal Name**: **SAMANVAY — UNIFIED OPERATIONS PORTAL**

### Brand Logo Assets & Dynamic Organization Favicon (`public/brand/` & `/api/favicon`)
- `public/brand/samanvay-icon.png` — Transparent PNG interwoven 4-loop emblem (default portal emblem & default favicon)
- **Dynamic Organization Branding, Font Styling & Favicon**: Active organizations automatically override sidebar masthead, login hero, and `/api/favicon` browser tab icons (supporting either the org logo automatically or a custom uploaded favicon, **Brand Name / Company Legal Name / Both** sidebar title selector, **Show / Hide Tagline** toggle, and independent **Bold / Italic / Underline + Multi-Color** styling for Brand Name, Company Legal Name, and Tagline).
- `public/brand/samanvay-logo-horizontal-light.jpg` — Horizontal wordmark for light surfaces
- `public/brand/samanvay-logo-stacked-light.jpg` — Stacked emblem + wordmark
- `public/brand/samanvay-logo-horizontal-dark.jpg` — Horizontal wordmark for Midnight Navy dark surfaces
- `public/brand/samanvay-emblem.jpg` — Source emblem artwork

### Official Color Palette (`src/app/globals.css`, `src/lib/portal-theme.ts`)
| Role / Module Mapping | Color Name | Hex |
|---|---|---|
| Wordmark & Primary Text | Deep Indigo Navy | `#181240` |
| Dark Sidebar & Auth Backdrop | Midnight Navy | `#0F1035` |
| Loop 1 — Attendance & Shifts | Vibrant Teal | `#1CA39E` |
| Loop 2 — HR & Workforce (Primary Theme) | Cerulean Blue | `#2573B8` |
| Loop 3 — Payroll & Finance | Royal Cobalt | `#3A53B4` |
| Loop 4 — Stock & Inventory | Deep Violet-Indigo | `#38286E` |
| Subtitles & Muted Labels | Slate Teal | `#1A5E63` |
| Light Canvas Background | Ice Gray-White | `#F4F7FA` |

### Typography (`next/font/google` in `src/app/layout.tsx`)
- **Headings & Brand**: `Montserrat` (`700` Bold / `800` ExtraBold, `0.04em` letter spacing)
- **Taglines & Section Subtitles**: `Plus Jakarta Sans` (`500` Medium / `600`, `0.12em` tracking)
- **UI Body & Data Tables**: `Inter` (`400`–`700` with `font-variant-numeric: tabular-nums`)


---

## 6. Sign-in Methods, Own-Profile Rules & Role-Aware UX
- **Google OAuth login** (`/api/auth/google`, `/api/auth/google/callback`, `/api/auth/providers`): enabled when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. Only pre-existing users may sign in; a Google email with no matching user gets a **404 / "no account"** result on `/login` (no auto-signup). Redirect URIs: `http://localhost:3000/api/auth/google/callback` and `https://<your-domain>/api/auth/google/callback`.
- **Local Gmail simulator**: without Google credentials in local dev, the login page offers a simulated Gmail chooser so the flow can be tested offline.
- **Own profile**: Admin, Manager and Accountant see an account view of their own profile; `CREATE_SELF_EMPLOYEE` creates their Employee record if missing; managers can "view team member".
- **Role-aware copy**: labels and loan filters differ for own-scope vs. org-wide roles.
- **Workspace Setup Checklist** & **Employee Onboarding/Offboarding Dashboard Checklist** (`DashboardLifecycleChecklist`) on `/dashboard`; **⌘K Command Palette** (`GET /api/search`); streamlined top header with `Check In` Quick Modal (`QuickCheckInModal`) and role-aware `Request` hover/click menu; short org labels via `src/lib/org-label.ts`.
- **Native Desktop & Mobile Companion Readiness**: Standalone `/desktop-checkin` route (`apps/desktop` Electron Check-In Companion), Capacitor 7 mobile full-portal wrapper (`apps/mobile`), and auto-OS-detecting Multi-OS Downloads Hub (`/downloads` and `/settings?tab=apps`, `DownloadAppsPanel.tsx`).

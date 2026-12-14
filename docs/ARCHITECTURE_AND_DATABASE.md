# Samanvay Architecture & Database Reference

## 1. Technology Stack
- **Framework**: Next.js 15 (`15.5.0`) with App Router (`src/app/`)
- **UI**: React 19 + Tailwind CSS 4 + Lucide React icons
- **ORM / Database**: Prisma (`6.5.0`) — supports local **SQLite** (`provider = "sqlite"`) and production **PostgreSQL** (`provider = "postgresql"` with optional `DATABASE_URL_POOLED`)
- **Authentication**: Stateless `HS256` JWT sessions via `jose` accepted from both the HttpOnly cookie `stock_att_session` and `Authorization: Bearer <token>` headers (cookie verified first, then Bearer fallback), paired with `bcryptjs` password hashing (`src/lib/auth.ts`, `src/lib/auth-emails.ts`, `src/middleware.ts`). Native clients passing `clientType: "desktop" | "mobile"` to `POST /api/auth/login` also receive the signed 7-day JWT `token` in the JSON response (plus `redirectTo: "/desktop-checkin"` for desktop).
- **PWA, Responsive Shell & Native Packaging**: `public/manifest.json` (`standalone` display, maskable icons, `#0F1035` theme color) + `viewportFit: "cover"` and `appleWebApp` metadata in `src/app/layout.tsx`, paired with a collapsible desktop sidebar (`samanvay_sidebar_collapsed`) with hover flyout submenu (`CollapsedSidebarFlyout`) and mobile slide-over drawer triggered solely by `MobileBottomNav`'s Menu button (redundant top-right mobile burger removed) in `AppShell.tsx`. Native wrappers live in `apps/desktop` (Electron Check-In Companion) and `apps/mobile` (Capacitor 7 full portal), guided by `docs/DESKTOP_AND_MOBILE_APPS.md` and `src/lib/client-platform.ts`.
- **Hosting Model**: Hosting-agnostic — GitHub repository → **Vercel** (current multi-device demo auto-deploy), **Cloudflare** (`wrangler.jsonc` + Hyperdrive / Workers / Containers), or **Docker / Any Cloud PaaS / Linux VPS** (`Dockerfile` + `docker-compose.yml`) with Managed PostgreSQL

---

## 2. Directory Structure

```text
├── apps/
│   ├── desktop/                    # Electron Check-In Companion scaffold (440×700 -> /desktop-checkin)
│   └── mobile/                     # Capacitor 7 Android/iOS full portal wrapper (in.samanvay.portal)
├── docs/                           # Complete workspace Knowledge Base
│   ├── KNOWLEDGE_BASE.md
│   ├── MODULES_AND_WORKFLOWS.md
│   ├── ARCHITECTURE_AND_DATABASE.md
│   ├── CLOUD_DEPLOY_AND_GITHUB_SYNC.md
│   └── DESKTOP_AND_MOBILE_APPS.md  # Electron desktop & Capacitor mobile packaging guide
├── Dockerfile                      # Multi-stage standalone Node 22 + Prisma production container
├── docker-compose.yml              # One-command Postgres 16 + Samanvay self-hosted/VPS stack
├── wrangler.jsonc                  # Cloudflare Workers / Containers compatibility configuration
├── prisma/
│   ├── schema.prisma               # 30 Prisma models across ERP, HRMS, Payroll, Loans & Calendar
│   ├── seed.ts                     # Minimal standalone DB seed script
│   └── demo-snapshot.json.gz       # Compressed export of full demo database (auto-restored in cloud)
├── scripts/
│   ├── cloud-build.ts              # Portable build script (detects Cloudflare/Vercel/Docker/Postgres vs local SQLite)
│   ├── db-snapshot.ts              # Snapshot export/restore & sqlite <-> postgres provider switcher
│   ├── docker-entrypoint.sh        # Container startup schema push (`prisma db push`) + server launch
│   ├── vercel-build.ts             # Legacy wrapper delegating to `scripts/cloud-build.ts`
│   └── sync-to-github.sh           # One-command local commit + push updater (auto-updates KB & triggers Vercel deploy)
├── src/
│   ├── middleware.ts               # Auth JWT verification & public route allowlist (Edge runtime)
│   ├── app/
│   │   ├── demo-control/page.tsx   # Mobile/Web 1-tap Demo ON / OFF remote control page
│   │   ├── login/page.tsx          # Sign In / Sign Up / Forgot Password + Demo Paused banner
│   │   ├── dashboard/              # Executive dashboard KPIs
│   │   ├── stock/                  # Inventory, In/Out movements, Vendor Bills & Expense Manager
│   │   ├── invoices/               # Invoice Generator (GST INV/CRN), Raise Invoice, Rent, Templates & Clients
│   │   ├── employees/              # Staff directory, Org Chart, Schedules, Requests, Discipline
│   │   ├── attendance/             # Daily attendance, Leaves, Comp-Off, Late/Early, Time Policies
│   │   ├── desktop-checkin/        # Standalone compact Desktop Attendance Companion (SelfAttendanceCard)
│   │   ├── payroll/                # Monthly payroll, Loans/Advances, Reimbursements, Contracts, Rent
│   │   ├── salary-slips/           # Payslip generation & PDF printing
│   │   ├── documents/              # Employee Vault, TDS Form 16, Letterhead Studio & E-Sign
│   │   ├── policies/               # Organization Policies with acknowledgement tracking
│   │   ├── holidays/               # Holidays, Custom Festive Icons, Auto-Rollover & Company Calendar
│   │   ├── tax-configuration/      # Income Tax regimes & TDS rules
│   │   ├── recruitment/            # Pipeline, Jobs, Candidates, Interviews & Survey
│   │   ├── onboarding/             # Candidate onboarding checklist
│   │   ├── offboarding/            # Exit process & clearances
│   │   ├── assets/                 # Asset inventory, Batches, Allocations & History
│   │   ├── reports/                # Standard reports & Explorer
│   │   ├── settings/               # Organizations, Users, Role Permissions, Theme & Date/Time formats
│   │   ├── my-profile/             # Employee self-service profile
│   │   ├── approvals/              # Pending Change Approval Requests
│   │   └── api/                    # Node API route handlers
│   ├── components/
│   │   ├── AppShell.tsx            # Collapsible Sidebar + CollapsedSidebarFlyout, MobileBottomNav & Drawer, TopHeader, Org Switcher, Demo Pill & RouteAccessGuard
│   │   ├── LoansAdvancesPanel.tsx  # 6-stage Loan/Advance UI, E-Sign flow & Live Schedule Drawer
│   │   ├── ESignModal.tsx          # Draw / Type / Upload electronic signature pad (Portal z-[110])
│   │   ├── StockExpensesPanel.tsx  # Direct Expenses + Petty Cash / Staff Advance (Imprest) & Daily Ledger UI
│   │   ├── InvoiceGeneratorPanel.tsx # Branded Invoice Generator + Indian GST INV/CRN & IRP v1.1 JSON
│   │   ├── InvoiceSheetPreview.tsx # A4 custom-template print/PDF preview (Rule 46, HSN summary, IRN/QR)
│   │   └── ...                     # Calendar, Holidays, Invoices, Documents, Recruitment panels
│   └── lib/
│       ├── client-platform.ts      # SSR-safe runtime platform detection (web / Electron / Tauri / Capacitor) & origin helper
│       ├── prisma.ts               # Pooled DB client (Hyperdrive/Neon/PgBouncer) + ensureBootstrapped() + auto snapshot restore
│       ├── public-origin.ts        # Hosting-agnostic origin resolver (`CF-Visitor`, `X-Forwarded-*`, Docker, Cloudflare, Vercel)
│       ├── demo-snapshot.ts        # 30-model gzip export & FK-ordered restore utility
│       ├── demo-control.ts         # Persistent Demo ON/OFF flag, GitHub repo owner JWT verification & paused message
│       ├── rbac.ts                 # Permission matrix, route map & default roles
│       ├── server-access.ts        # Server RBAC & Demo-OFF non-owner blocking
│       ├── organization-store.ts   # Multi-org store, separate GSTIN/TAN/CIN, role contacts & org resolution
│       ├── stock-expenses.ts       # Direct & Advance/Imprest parsers, balance/summary math & CSV export
│       ├── invoice-studio.ts       # Invoice presets, GST meta, item-level totals, HSN summary & IRP adapters
│       ├── gst-invoice-engine.ts   # Indian GST calculations, Rule 46/PIN/HSN checks, Indian words & NIC IRP v1.1
│       ├── indian-tax.ts           # FY 2025-26/2026-27 Income Tax (New/Old, 87A & Surcharge marginal relief) & TDS refs
│       ├── loan-engine.ts          # Amortization, missed-EMI shift/penalty math & stage normalizer
│       ├── loan-workflow.ts        # Transactional rebalance & overdue auto-sync
│       └── loan-letterhead.ts      # Sanction & Closure NOC letterhead builder + Vault storage
```

---

## 3. Database Schema (30 Prisma Models)

| Domain | Models |
|---|---|
| **Auth & Access** | `User`, `RolePermission`, `ChangeApprovalRequest` |
| **Organization & Calendar** | `AttendancePolicy` (includes `companyGstin`, `companyTan`, `companyCin`, `companyContactsJson`), `Holiday`, `HolidayYearRollover`, `HolidayCustomIcon`, `MarkedDay`, `OrganizationPolicy`, `Announcement` (includes `targetRolesJson` for All Roles or multi-role targeting) |
| **Employees & Attendance** | `Employee`, `AttendanceRecord`, `LeaveRecord` |
| **Payroll & Loans** | `PayrollRecord`, `EmployeeLoan`, `LoanEmiInstallment` |
| **Documents & Generic HR** | `EmployeeDocument`, `HrRecord` |
| **Stock & Procurement** | `StockCategory`, `StockItem`, `StockTransaction`, `StockVendor`, `VendorBill`, `StockExpense` (`entryType`, `spentItemsJson`, `topUpsJson`, `returnedAmount`, `settledAt` for Petty Cash Imprest) |
| **Invoicing** | `InvoiceClient`, `InvoiceTemplate`, `WorkspaceInvoice` (includes `docType`, `gstMetaJson`) |
| **Rent Payroll** | `RentProperty`, `RentDocument`, `RentPayrollRecord` |

---

## 4. Security & Runtime Architecture Notes

1. **Pooled Connections, Multi-Host Origins & Dual-Tier Cloud Builds**: `src/lib/prisma.ts` prefers `HYPERDRIVE_URL` / `DATABASE_URL_POOLED` / `POSTGRES_PRISMA_URL` / `POSTGRES_URL` / `DATABASE_URL` across Cloudflare Hyperdrive, Vercel Functions, or pooled containers, and automatically copies bundled `prisma/cloud-demo.sqlite` to `/tmp/samanvay-cloud-demo.db` on cold start when deployed to serverless without an external DB URL yet. `npm run build` (`scripts/cloud-build.ts`) automatically switches between **Cloud PostgreSQL** (pushing schema whenever `postgres://` or `postgresql://` is configured), **Instant Zero-DB Serverless Demo** (pre-hydrating `prisma/cloud-demo.sqlite` from `prisma/demo-snapshot.json.gz`), and **Local SQLite**. `src/lib/public-origin.ts` resolves canonical `https://` origins across reverse proxies and Edge runtimes, and `GET /api/health` provides container/edge healthchecks.
2. **Automatic Empty-DB Snapshot Hydration**: On cold start, `ensureBootstrapped()` calls `restoreDatabaseSnapshotIfEmpty(prisma)`. When `user.count() === 0`, it decompresses `prisma/demo-snapshot.json.gz`, hydrates DateTime fields, and inserts all 30 models in 3 foreign-key dependency tiers using bounded batch sizes. If the database already contains users, it exits immediately in one `COUNT` query.
3. **Edge Middleware + GitHub Repo Owner Demo Gate**: `src/middleware.ts` runs at the Edge using `jose` JWT verification and allows public routes (`/login`, `/demo-control`, `/api/favicon`, `/brand/*`, `/api/demo-control/*`, `/api/auth/*`, `GET /api/organization`). Prisma-backed Demo ON/OFF enforcement and `DEMO_OWNER_GITHUB_LOGIN` owner checks execute in Node API routes (`/api/demo-control/*`, `/api/auth/login`, `/api/auth/signup`, `/api/auth/me`, and `getAccessContext`).

## 5. Recent Additions
- **Auth & Native Desktop/Mobile Clients (`apps/desktop`, `apps/mobile`, `docs/DESKTOP_AND_MOBILE_APPS.md`)**: `src/lib/auth.ts` (`getSessionUser`) and `src/middleware.ts` accept `Authorization: Bearer <jwt>` alongside the `stock_att_session` HttpOnly cookie. `POST /api/auth/login` accepts `clientType: "desktop" | "mobile"` to return a signed 7-day Bearer `token` in JSON (and `redirectTo: "/desktop-checkin"` for desktop). `src/lib/client-platform.ts` provides SSR-safe `detectClientPlatform()`, `isNativeApp()`, `isDesktopCompanionApp()`, and `getConfiguredAppOrigin()`. Packaging scaffolds live in `apps/desktop` (Electron Check-In Companion) and `apps/mobile` (Capacitor 7 full portal). `src/app/api/auth/google/*` implements Google OAuth (env `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`; unknown emails return 404).
- **Self Check-In, Regularization & Desktop Companion**: `GET/POST /api/attendance/self-checkin` enforces same-day self check-in/check-out and submits past/future dates as `ATTENDANCE` / `REGULARIZATION_REQUEST` approval items; `/api/approvals` auto-upserts `AttendanceRecord` with recalculated `hoursWorked` on approval; `/desktop-checkin` provides a standalone compact attendance companion UI.
- **Responsive Shell, Sidebar Flyout & PWA**: `AppShell.tsx` provides a collapsible desktop sidebar (`localStorage` `samanvay_sidebar_collapsed`) with a viewport-clamped hover submenu (`CollapsedSidebarFlyout`), plus `MobileBottomNav` whose Menu button is the single trigger for the mobile slide-over drawer (redundant top-right mobile burger menu removed); `public/manifest.json` + `src/app/layout.tsx` enable Android/iOS standalone PWA installation.
- **Dashboard Notifications, Dismissal & Role-Targeted Announcements**: `GET /api/dashboard` returns a unified, role-scoped `notifications` array (up to 40 items) combining Approvals, Documents/E-Sign, Loans/Payroll, and Announcements/Upcoming 7-day Events. `Announcement.targetRolesJson` supports All Roles (`[]`) or multi-role targeting (Admins see all active announcements), and `/dashboard` supports per-item notification dismissal (`localStorage` `samanvay_dismissed_notifs_v1_<userId>`) with a **Restore removed** control.
- **Company Calendar Day-Status Badges**: `CelebrationsCalendarPanel.tsx` renders `Working Day`, `Weekly Off`, or `Official Off` badges beside `Observed` on non-holiday events (birthdays, work anniversaries, marked days).
- **FY 2025-26 / FY 2026-27 Indian Income Tax & TDS Engine**: `src/lib/indian-tax.ts` centralizes New/Old regime slab math, Section 87A rebate + marginal relief, surcharge with marginal relief, and Finance Act 2025 TDS section thresholds (including Sec 194J ₹50,000/FY); `/tax-configuration` saves `companyTan` via targeted `PUT /api/organization` with approval-workflow support.
- **Search**: `GET /api/search` powers the ⌘K Command Palette.
- **Seeding**: `src/lib/prisma.ts` HR seeding is idempotent (count-guarded); `scripts/dedupe-demo-data.ts` cleans duplicate rows; `src/lib/policy-categories.ts` holds canonical categories + `normalizePolicyCategory`.
- **Helpers**: `src/lib/org-label.ts` (short org labels); `SectionSubTabs` supports a "More ▾" overflow.
- Employee API supports a `CREATE_SELF_EMPLOYEE` action for own-profile creation.

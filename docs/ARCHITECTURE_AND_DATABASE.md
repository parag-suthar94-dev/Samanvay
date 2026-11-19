# Samanvay Architecture & Database Reference

## 1. Technology Stack
- **Framework**: Next.js 15 (`15.5.0`) with App Router (`src/app/`)
- **UI**: React 19 + Tailwind CSS 4 + Lucide React icons
- **ORM / Database**: Prisma (`6.5.0`) — supports local **SQLite** (`provider = "sqlite"`) and production **PostgreSQL** (`provider = "postgresql"` with optional `DATABASE_URL_POOLED`)
- **Authentication**: Stateless `HS256` JWT sessions via `jose` stored in HttpOnly cookie `stock_att_session`, paired with `bcryptjs` password hashing (`src/lib/auth.ts`, `src/lib/auth-emails.ts`, `src/middleware.ts`)
- **Hosting Model**: GitHub repository → Vercel automatic builds & serverless Next.js deployment + Managed Cloud PostgreSQL

---

## 2. Directory Structure

```text
├── docs/                           # Complete workspace Knowledge Base
│   ├── KNOWLEDGE_BASE.md
│   ├── MODULES_AND_WORKFLOWS.md
│   ├── ARCHITECTURE_AND_DATABASE.md
│   └── CLOUD_DEPLOY_AND_GITHUB_SYNC.md
├── prisma/
│   ├── schema.prisma               # 29 Prisma models across ERP, HRMS, Payroll, Loans & Calendar
│   ├── seed.ts                     # Minimal standalone DB seed script
│   └── demo-snapshot.json.gz       # Compressed export of full demo database (auto-restored in cloud)
├── scripts/
│   ├── db-snapshot.ts              # Snapshot export/restore & sqlite <-> postgres provider switcher
│   ├── vercel-build.ts             # Auto-detects Vercel / Postgres URLs, switches provider & pushes schema
│   └── sync-to-github.sh           # One-command local commit + push updater
├── src/
│   ├── middleware.ts               # Auth JWT verification & public route allowlist (Edge runtime)
│   ├── app/
│   │   ├── demo-control/page.tsx   # Mobile/Web 1-tap Demo ON / OFF remote control page
│   │   ├── login/page.tsx          # Sign In / Sign Up / Forgot Password + Demo Paused banner
│   │   ├── dashboard/              # Executive dashboard KPIs
│   │   ├── stock/                  # Inventory, In/Out movements & Vendor Bills
│   │   ├── invoices/               # Invoice Generator, Raise Invoice, Rent, Templates & Clients
│   │   ├── employees/              # Staff directory, Org Chart, Schedules, Requests, Discipline
│   │   ├── attendance/             # Daily attendance, Leaves, Comp-Off, Late/Early, Time Policies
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
│   │   ├── AppShell.tsx            # Sidebar, TopHeader, Org Switcher, Demo ON/OFF Pill & RouteAccessGuard
│   │   ├── LoansAdvancesPanel.tsx  # 6-stage Loan/Advance UI, E-Sign flow & Live Schedule Drawer
│   │   ├── ESignModal.tsx          # Draw / Type / Upload electronic signature pad (Portal z-[110])
│   │   └── ...                     # Calendar, Holidays, Invoices, Documents, Recruitment panels
│   └── lib/
│       ├── prisma.ts               # Pooled DB client + ensureBootstrapped() + auto snapshot restore
│       ├── demo-snapshot.ts        # 29-model gzip export & FK-ordered restore utility
│       ├── demo-control.ts         # Persistent Demo ON/OFF flag, GitHub repo owner JWT verification & paused message
│       ├── rbac.ts                 # Permission matrix, route map & default roles
│       ├── server-access.ts        # Server RBAC & Demo-OFF non-owner blocking
│       ├── organization-store.ts   # Multi-org store & employee-to-org resolution
│       ├── loan-engine.ts          # Amortization, missed-EMI shift/penalty math & stage normalizer
│       ├── loan-workflow.ts        # Transactional rebalance & overdue auto-sync
│       └── loan-letterhead.ts      # Sanction & Closure NOC letterhead builder + Vault storage
```

---

## 3. Database Schema (29 Prisma Models)

| Domain | Models |
|---|---|
| **Auth & Access** | `User`, `RolePermission`, `ChangeApprovalRequest` |
| **Organization & Calendar** | `AttendancePolicy`, `Holiday`, `HolidayYearRollover`, `HolidayCustomIcon`, `MarkedDay`, `OrganizationPolicy`, `Announcement` |
| **Employees & Attendance** | `Employee`, `AttendanceRecord`, `LeaveRecord` |
| **Payroll & Loans** | `PayrollRecord`, `EmployeeLoan`, `LoanEmiInstallment` |
| **Documents & Generic HR** | `EmployeeDocument`, `HrRecord` |
| **Stock & Procurement** | `StockCategory`, `StockItem`, `StockTransaction`, `StockVendor`, `VendorBill` |
| **Invoicing** | `InvoiceClient`, `InvoiceTemplate`, `WorkspaceInvoice` |
| **Rent Payroll** | `RentProperty`, `RentDocument`, `RentPayrollRecord` |

---

## 4. Security & Runtime Architecture Notes

1. **Pooled Connections & Zero-Config Cloud Builds**: `src/lib/prisma.ts` prefers `DATABASE_URL_POOLED` / `POSTGRES_PRISMA_URL` / `POSTGRES_URL` for runtime queries on Vercel Functions while direct `DATABASE_URL` is used for schema pushes. `npm run build` (`scripts/vercel-build.ts`) automatically detects Cloud PostgreSQL / `VERCEL`, switches `prisma/schema.prisma` to `postgresql` and runs `prisma db push --skip-generate --accept-data-loss` in CI while leaving local SQLite untouched.
2. **Automatic Empty-DB Snapshot Hydration**: On cold start, `ensureBootstrapped()` calls `restoreDatabaseSnapshotIfEmpty(prisma)`. When `user.count() === 0`, it decompresses `prisma/demo-snapshot.json.gz`, hydrates DateTime fields, and inserts all 29 models in 3 foreign-key dependency tiers using bounded batch sizes. If the database already contains users, it exits immediately in one `COUNT` query.
3. **Edge Middleware + GitHub Repo Owner Demo Gate**: `src/middleware.ts` runs at the Edge using `jose` JWT verification and allows public routes (`/login`, `/demo-control`, `/api/favicon`, `/brand/*`, `/api/demo-control/*`, `/api/auth/*`, `GET /api/organization`). Prisma-backed Demo ON/OFF enforcement and `DEMO_OWNER_GITHUB_LOGIN` owner checks execute in Node API routes (`/api/demo-control/*`, `/api/auth/login`, `/api/auth/signup`, `/api/auth/me`, and `getAccessContext`).

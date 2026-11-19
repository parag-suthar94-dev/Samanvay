# OpsPulse Master Knowledge Base

## 1. Platform Summary
OpsPulse is an integrated multi-company Operations & HR management platform designed for Indian SMEs and multi-entity organizations. It combines:
- **Operations**: Office Stock Inventory, Vendors & Bills, Invoices, Multi-Brand Invoice Templates, Property Rent & Rent Payroll, Asset Inventory & Batches.
- **HRMS & Workforce**: Employees, Organization Chart, Work Schedules, Shift/Document Requests, Policies & Discipline, Recruitment Pipeline, Onboarding & Offboarding Exit Process.
- **Time, Attendance & Leave**: Daily Attendance Logs, Biometric/Shift Time Policies, Late/Early tracking, Compensatory Off, Leave Balances, Sandwich vs. Just-Taken Leave Deduction rules, Public Holidays with Indian Festive Icon Studio, Automated Jan 1 Holiday Rollover, and Company Calendar (Marked Days + Birthdays + Work Anniversaries).
- **Payroll, Loans & Compliance**: Monthly Payroll Calculation, Statutory PF/PT/TDS & Tax Slabs, Encashments & Reimbursements, 2-Way Employment Contracts, Bank-Style Loans & Salary Advances (6-Stage Workflow + Sanction E-Sign + Missed-EMI Auto-Adjustment + Closure NOC), PDF Salary Slips, Document & Letterhead Studio, and E-Signed Employee Vault.

---

## 2. Multi-Organization Architecture
OpsPulse supports multiple legal entities / companies within a single deployment (`src/lib/organization-store.ts`):
- **Default Organization** (`id: "default"`, e.g. *Sibyll Software (OPC) Private Limited*) and **Additional Organizations** (e.g. *Sibyll Software Copy*) created and edited under **Organization Details & Theme** (`/settings?tab=organization`).
- **Active Organization Switcher**: Admins and multi-org users can switch organizations cleanly from the top-left header dropdown (`/api/organization/switch`), stored per browser via cookie `opspulse_active_org` (`ACTIVE_ORG_COOKIE`), with optimistic header/theme transitions.
- **Custom Portal Theme**: Each organization stores its own brand colors, sidebar background, topbar tint, canvas background, logo, address, GST/PAN/CIN, bank details, and payslip configuration (`AttendancePolicy.portalThemeJson` & `payslipConfigJson`).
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
1. **`ADMIN`**: System administrator with full access across organizations, User & Role settings, Document Studio templates, Payroll finalization, Loan proposals/disbursement, and **Demo ON/OFF Control** (`/demo-control`).
2. **`MANAGER`**: Full operational approval access (`isFullAccessRole` returns `true` for both `ADMIN` and `MANAGER`).
3. **`EMPLOYEE`**: Self-service role scoped to own `employeeId`: My Profile, Organization Chart (`RO`), Requests (`REQ`), My Attendances (`RO`), My Leave Requests & Comp-Off (`REQ`), Loans & Reimbursements (`REQ`), Payslips (`RO`), My Documents & E-Sign Vault (`REQ`), Holidays & Company Calendar (`RO`), Income Tax/TDS (`RO`), Asset Requests (`REQ`).
4. **`ACCOUNTANT`**: Focused external billing role with `WRITE` access to `Invoices → Raise Invoice` and `READ` access to `Organization Policies`.

### Cross-Role Approval Notifications
When any user requests a profile update, email change, or tracked change, `ChangeApprovalRequest` notifies reviewers in the top header **`Approvals`** badge (`/approvals`) and delivers decision notifications back to the requester in the **`Notifications`** popover (`requesterNotified` dismissal).

---

## 4. Public Website Demo Access Control (`/demo-control`)
To let the owner turn public demo access ON or OFF from any mobile or desktop browser:
- State is persisted in `HrRecord` (`module: "SYSTEM"`, `category: "DEMO_ACCESS_CONTROL"`).
- **When `Demo: ON`**: Normal logins succeed for all active roles.
- **When `Demo: OFF`**:
  - `/api/auth/login` returns HTTP `503` with the configurable `pausedMessage` for all non-Admin roles.
  - Existing non-Admin sessions receive `503` from `/api/auth/me` and are redirected to `/login?paused=1`, while API mutations via `getAccessContext()` fail closed (`401`).
  - `ADMIN` login and `/demo-control` remain accessible so the owner can sign in, inspect data, or flip the demo back `ON` in one tap.

# Samanvay Modules & Business Workflows

## 1. Stock Management (`/stock`)
- **Tabs**: `Stock Inventory` (`inventory`), `Stock In/Out History` (`history`), `Vendors & Bills` (`vendors`), `Expense Manager` (`expenses`).
- **Capabilities**:
  - Default categories (*Pantry Stock*, *Stationery Stock*, *Housekeeping Stock*, *Printing Stock*) plus custom stock labels.
  - Real-time low-stock and out-of-stock status alerts against `minThreshold`.
  - Quick `IN` / `OUT` ledger movements (`StockTransaction`) with party/employee attribution, invoice references, CSV export, and vendor payable tracking (`StockVendor` & `VendorBill`).
  - **Expense Manager & Petty Cash Imprest (`/stock?tab=expenses`, `StockExpensesPanel.tsx`, `/api/stock/expenses`, `/api/stock/expenses/[id]`)**: Org-scoped expense and staff petty-cash ledger (`StockExpense` model, helpers in `src/lib/stock-expenses.ts`) supporting two entry types (`StockExpense.entryType`: `DIRECT` | `ADVANCE`), 4 payment modes (`CASH`, `UPI`, `CARD`, `BANK_TRANSFER`), 8 categories (`HOUSEKEEPING`, `PANTRY`, `STATIONERY`, `MAINTENANCE`, `CONVEYANCE`, `UTILITIES`, `PRINTING`, `MISC`), payee role presets (*Sweeper*, *Cleaner*, *Office Boy*, *Electrician*, *Plumber*, *Delivery Partner*, *Local Vendor*, *Staff*, *Other*, or custom text), *Why / Purpose*, payment reference/bill #, quick-entry chips (including `Office Boy Daily Float (₹500)`), multi-criteria filters (`entryType`, `paymentMode`, `category`, `status`, `month`, `q`), KPI cards (including *Petty Cash in Hand* & *Overspent Due*), and CSV export (`DIRECT`, `ADVANCE (FLOAT)`, and itemized `ADVANCE_SPEND` rows):
    - **Direct Expenses (`DIRECT`)**: Single-payout records following status workflow `RECORDED` → `APPROVED` → `REIMBURSED`.
    - **Petty Cash / Staff Advance (Imprest) & Daily Itemized Spend Tracking (`ADVANCE`)**: Issue cash/UPI floats to staff (e.g., Office Boy) with `status: "OPEN"` and track day-to-day usage inside the interactive **Daily Ledger** drawer via `PATCH /api/stock/expenses/[id]` actions:
      - **Daily Spend Logging** (`spentItemsJson` via `ADD_SPEND_ITEM`, `UPDATE_SPEND_ITEM`, `DELETE_SPEND_ITEM`): Log itemized purchases (`date`, `item`, `where` / shop, `amount`, `paymentMode`, `notes`) using quick-item chips (*Milk*, *Tea / Coffee*, *Sugar & Biscuits*, *Cigarettes / Misc*, *Drinking Water Jar*, *Cleaning Supplies*, *Auto / Local Conveyance*, *Courier / Photocopy*), grouped chronologically by date (`groupSpendItemsByDate`).
      - **Cash Top-Ups** (`topUpsJson` via `ADD_TOP_UP`, `DELETE_TOP_UP`): Replenish an existing float with dated top-up handovers (`amount`, `paymentMode`, `paymentRef`, `notes`, `addedBy`); adding a top-up automatically reopens a `SETTLED` float to `OPEN` and clears `settledAt`.
      - **Live Imprest Balance & Settlement** (`computeAdvanceBalance`, `returnedAmount`, `settledAt` via `SETTLE` / `REOPEN`): Computes `totalGiven = initialGiven + topUpTotal`, `balanceInHand = max(0, totalGiven - totalSpent - returnedAmount)`, `overspentAmount = max(0, totalSpent - totalGiven)` (flagged as *Overspent — Due to Staff*), and `utilizationPercent`. Settling records `returnedAmount` (defaulting to `balanceInHand`), transitions status to `SETTLED`, and stamps `settledAt`; `REOPEN` restores `OPEN` and clears `settledAt`.

---

## 2. Invoices & Rent Billing (`/invoices`)
- **Tabs**: `Invoice Generator` (`generator`), `Raise Invoice` (`raise-invoice`), `Rent` (`rent`), `Invoice Templates` (`templates`), `Clients` (`clients`), `Agency` (`agencies`).
- **Capabilities**:
  - Multi-brand `InvoiceTemplate` builder supporting GSTIN, CIN, PAN, Bank/IFSC/UPI details, 6 layout presets (`CLASSIC_CORPORATE`, `MODERN_STRIPE`, `EXECUTIVE_DARK_BAND`, `MINIMAL_CLEAN`, `CREATIVE_SIDEBAR`, `COMPACT_GST`), custom colors, prefixes, logos, signature/stamp, and terms.
  - Integrated **Indian GST Tax Invoice (`INV`) & Credit Note (`CRN`)** workflow inside **Invoices → Invoice Generator** (`/invoices?tab=generator`, `InvoiceGeneratorPanel.tsx`, `InvoiceSheetPreview.tsx`, `src/lib/invoice-studio.ts`, `src/lib/gst-invoice-engine.ts`, `/api/invoices`, `/api/invoices/[id]`), persisted on `WorkspaceInvoice` via `docType` (`INV` | `CRN`), `gstMetaJson` (`InvoiceGstMeta`), and `templateId`:
    - **Document Type & Credit Note Flow**: Switch between Tax Invoice (`INV`) and Credit Note (`CRN`) (`+ Create Tax Invoice`, `+ Issue Credit Note`, `ALL | INV | CRN` filter) with separate sequential numbering (`INV-YYYY-NNN` vs `CRN-YYYY-NNN` via `suggestNextSequentialDocNumber`), Credit Note reference metadata (`originalInvoiceId`, `originalInvoiceNumber`, `originalInvoiceDate`, `creditNoteReason`: *Sales Return*, *Post-Sale Discount*, *Deficiency in Services*, *Price Correction*), and 1-click **Issue CRN** on any `INV` row while preserving its exact custom `InvoiceTemplate` & `styleConfig`.
    - **Rule 46 Compliance & Validation**: Live validation (`validateWorkspaceInvoiceGst`) across all 37 Indian GST state/UT codes (`INDIAN_GST_STATES`) with 6-digit PIN-prefix checks, 15-character GSTIN format & state prefix match, Rule 46 document numbers (`<= 16` chars, alphanumeric/hyphen/slash, no leading `0`), 6-digit HSN/SAC codes, Reverse Charge toggle, Shipping Address (*Same as Billing* option), live `B2B` / `B2C` badge, saveable Seller Defaults (`localStorage` `samanvay_gst_seller_profile_v1` + organization prefill from `GET /api/invoices` `orgProfile`), and Client directory quick-pick.
    - **Automated Tax, Rounding & HSN/SAC Math**: Auto-switches `CGST_SGST` (intra-state) vs `IGST` (inter-state), supports per-item `%` or `₹` (`discountMode: "AMOUNT"`) discounts, exact 2-decimal item-level CGST/SGST/IGST matching header totals (`calculateInvoiceTotals`), optional nearest-rupee `enableRoundOff`, TDS deduction, **HSN/SAC Tax Summary** table (`hsnSummary`), and Indian Numbering System amount in words (`invoiceAmountInWords`).
    - **A4 Print, PDF, NIC IRP v1.1 e-Invoice JSON & Ledger**: Live custom-template A4 preview (`InvoiceSheetPreview.tsx`) with **B2B e-Invoice IRN & Signed QR Code** box/placeholder, **Download PDF** (`downloadWorkspaceInvoiceAsPdf`), isolated **Print A4**, **NIC IRP v1.1 e-Invoice JSON** export (`buildWorkspaceInvoiceIrpJson` -> `<docNumber>_eInvoice_v1.1.json`) with blocking pre-export compliance checks, statuses (`DRAFT`, `SENT`, `ISSUED`, `IRN_GENERATED`, `PARTIAL`, `PAID`, `OVERDUE`, `CANCELLED`, `CANCELLED_24H`), email delivery, payment reminders, and `localStorage` history mirror (`samanvay_invoice_generator_history_v1`).
  - **Raise Invoice (`/invoices?tab=raise-invoice`, `RaiseInvoicePanel.tsx`, `/api/invoices/raise-profile`, `/api/invoices/agencies?scope=mine`)**:
    - **Per-User Agency Profiles (`/api/invoices/agencies?scope=mine` & `/api/invoices/raise-profile`)**: RBAC-gated to users with Raise Invoice access, allowing each user to save multiple personal/agency billing profiles (name, address, PAN/GSTIN, bank/UPI, and signature/stamp preferences) without overwriting organization-wide settings, and pre-fill or switch exclusively among their own saved agencies inside **Raise Invoice**.
    - **Guided Tabbed Editor & Live Summary**: Explicit labeled fields with a live fee/tax breakdown across three tabs: `1. Your Details`, `2. Fees & Tax`, and `3. Bank & Sign`.
  - **Agency Directory (`/invoices?tab=agencies`, `InvoiceAgenciesPanel.tsx`, `src/lib/invoice-agencies.ts`, `/api/invoices/agencies`, `/api/invoices/agencies/[id]`)**:
    - Positioned directly after `Clients`, managing reusable agency billing profiles per organization.
    - **Admin & Manager**: View, create, edit, and delete all saved agencies across users in the organization, with optional owner assignment.
    - **Non-Admin/Manager Roles with Raise Invoice Access**: Automatically see the **Agency** tab scoped strictly to their own agencies (supporting multiple agencies per user), feeding **Raise Invoice** exclusively with their own saved agencies via `/api/invoices/agencies?scope=mine`.
  - **Authorized Signatory & Digital Stamp (`InvoiceSignStampControls.tsx`, `SignAssetLibrary`)**: Available on **both** **Raise Invoice** and **Generate Tax Invoice / Credit Note**, providing letterhead-style signature and company stamp controls with automatic background removal, ink recoloring, reusable saved assets, and fine-grained `X`, `Y`, `Width`, `Height`, and `Rotate°` positioning on the A4 preview and PDF/print output.

---

## 3. Employee Directory & HR Operations (`/employees`)
- **Tabs**: `Dashboard`, `Employees`, `Organization Chart`, `Requests`, `Work Schedules`, `Policies & Discipline`, `Configuration`.
- **Profile Sections**: 14 modular profile sections (`basicIdentity`, `contactAddress`, `personalDetails`, `emergencyContact`, `position`, `employmentDetails`, `reportingLocation`, `contactCompensation`, `salaryContract`, `salaryTaxDeduction`, `leavePolicy`, `accountInformation`, `bankAddress`, `rolePortalAccess`) with per-role section & field-level read/write permissions.
- **Compensation Structures**: Supports Salaried (Basic/HRA/Special Allowance + PF/PT) and Contract/Retainer roles (`isContractBased`).

---

## 4. Attendance, Leave Engine & Company Calendar (`/attendance`, `/holidays`)

### Attendance (`/attendance`) & Self Check-In / Desktop Companion
- **Tabs**: `Dashboard`, `Attendances`, `My Attendances`, `My Leave requests`, `Compensatory Leave Requests`, `Leave Requests`, `Late Arrival & Early Departure`, `Monthly Attendance Summary`, `Time Policies`, `Configuration`.
- Supports per-day `PRESENT`, `LATE`, `HALF_DAY`, `ON_LEAVE`, `ABSENT`, `HOLIDAY`, `WEEKLY_OFF` statuses, work hours tracking, and leave types (`FREE`, `CL`, `SL`, `PL`, `UNPAID`, `COMP_OFF`).
- **Same-Day Self Check-In / Check-Out & Past/Future Regularization (`/api/attendance/self-checkin`, `SelfAttendanceCard.tsx`, `QuickCheckInModal.tsx`)**:
  - Authenticated employees with a linked `Employee` profile can punch **Check In** / **Check Out** for **today only** (strictly server-enforced same-day guard), either from the Attendance card or directly from the top header bar's **Check In** button (`QuickCheckInModal.tsx`).
  - For past or future dates, employees submit an **Attendance Regularization Request** (`module: "ATTENDANCE"`, `actionType: "REGULARIZATION_REQUEST"`) specifying date, requested status (`PRESENT`, `HALF_DAY`, `LATE`), check-in/check-out times, and reason.
  - **Auto-Apply on Approval (`/api/approvals`)**: When an Admin or Manager approves a `REGULARIZATION_REQUEST`, `/api/approvals` automatically upserts the target `AttendanceRecord` with recomputed `hoursWorked`, `isValidated: true`, approval notes, and `markedBy` attribution.
  - The `Desktop Check-In View` link is hidden from the web-portal `SelfAttendanceCard`; users preview the standalone companion from the **Download** hub's **View Desktop App** button (`/desktop-checkin`).
- **Standalone Desktop Attendance Companion (`/desktop-checkin`, `apps/desktop`)**: Compact, distraction-free companion page (brand-aware header, user profile summary, sign-out, and embedded `SelfAttendanceCard`) packaged via the Electron scaffold in `apps/desktop` (`440×700` focused window loading `${SAMANVAY_APP_URL}/desktop-checkin`) and also previewable via **View Desktop App** in `/downloads` or usable as a mobile home-screen shortcut. See `docs/DESKTOP_AND_MOBILE_APPS.md` for packaging instructions.

### Sandwich vs Just-Taken Leave Rule
- **Company Default Policy** (`AttendancePolicy.leaveDeductMode`): Choose `JUST_TAKEN` (count only applied working leave days) or `SANDWICH` (count intervening Weekly Offs & Public Holidays when bridged by leaves on adjacent working days).
- Supports per-leave override (`POLICY` | `JUST_TAKEN` | `SANDWICH`), yearly Free Leave quotas (`freeLeaveConfigJson`), monthly caps (`freeLeavePerMonth`), and excess-leave auto-conversion to Unpaid Leave (`LOP`).

### Public Holidays, Custom Indian Festive Icons & Automatic Rollover (`/holidays?tab=public-holidays`)
- Rich Indian festival icon gallery & editor supporting built-in and custom SVG/title entries (including *Diwali*, *Dhanteras*, *Kali Chaudas*, *Gujarati New Year*, *Bhai Dooj*, *Labh Pancham*, *Padatar Divas*, *Holi / Dhuleti*, *Uttarayan*, *Maha Shivratri*, *Eid*, *Christmas*, *Republic Day*, *Independence Day*, etc.).
- Users can add/edit festive icons and custom titles (`HolidayCustomIcon` model).
- **Jan 1 Automatic Holiday Rollover** (`HolidayYearRollover`): On New Year (or first access in a new year), inspects prior year's declared festivals and automatically calculates & adds matching upcoming dates for fixed and lunisolar festivals without duplicating already declared dates.

### Company Calendar & Marked Days (`/holidays?tab=celebrations-calendar`)
- Unified monthly visual calendar + chronological list (`CelebrationsCalendarPanel.tsx`) displaying:
  - Public Holidays (with custom festive icons)
  - Employee Birthdays
  - Employee Work Anniversaries
  - Manually **Marked Days** (`MarkedDay` model — e.g., *Company Founding Day*, *Annual Townhall*, custom milestones with icon & category picker; opens contextually in the view where the user triggers `+ Add Day`).
  - **Day-Status Badges on Non-Holiday Events**: Birthdays, Work Anniversaries, and Marked Days render an explicit **`Working Day`**, **`Weekly Off`**, or **`Official Off`** badge alongside **`Observed`** (based on organization weekly working days and declared public holidays) so staff can immediately tell whether the date is a normal working day or an off day.

---

## 5. Monthly Payroll & Rent Payroll (`/payroll`)
- **Tabs**: `Dashboard`, `Salary Revisions` (`revisions`), `Loans & Salary Advances`, `Encashments & Reimbursements`, `Contracts`, `Rent`, `Configuration`.
- **Salary Increment / Decrement Tracker (`/payroll?tab=revisions`, `/api/payroll/revisions`, `SalaryRevisionsPanel.tsx`, `src/lib/salary-revisions.ts`)**:
  - Records **Increments**, **Decrements**, and **Custom Adjustments** (by `%`, fixed `₹`, or target new monthly salary) with optional promotion/designation and department updates.
  - Automatically recalculates `monthlySalary`, `salaryPerHour`, proportional `basicSalary` / `hraSalary` / `specialAllowance`, FY 2025-26 `tdsDeduction`, statutory `pfDeduction`, and contract sync on save—all cleanly restorable via **Revert & Delete** (`DELETE /api/payroll/revisions?id=...&revert=true`).
  - **Effective-Month Salary Slip Behavior**: `GET /api/payroll?month=YYYY-MM` attaches `monthRevision` **only** for the revision's effective month, displaying a distinct `Salary Increment` / `Salary Decrement` Earnings line + 1-line summary banner on that month's Salary Slip (and a `+₹X Incr.` / `-₹X Decr.` pill in Payroll), while all subsequent months display only the revised total salary.
  - Provides a 1-click **Issue Letter** deep-link straight to Document Studio.
- **Payroll Calculation** (`src/lib/payroll.ts`, `src/app/api/payroll/route.ts`):
  - Computes scheduled working days per employee, LOP & Sandwich days, prorated Basic/HRA/Allowances, Bonus, PF, PT, TDS, and scheduled Loan EMIs (`otherDeduction`).
  - Live comparison across `POLICY`, `JUST_TAKEN`, and `SANDWICH` modes.
  - Status lifecycle: `DRAFT` → `FINALIZED` → `PAID` (triggers Salary Slip availability in `/salary-slips` and auto-recovers scheduled `ACTIVE` Loan EMIs).
- **Rent Payroll**: Manages office/residential lease properties (`RentProperty`), monthly Rent + GST + Section 194-I TDS calculation (`RentPayrollRecord`), and lease documents (`RentDocument`).
- **Indian Income Tax & TDS Engine (`/tax-configuration`, `src/lib/indian-tax.ts`)**:
  - Implements **FY 2025-26 (AY 2026-27) / FY 2026-27** Finance Act 2025 rules across **New Tax Regime (Section 115BAC, default)** and **Old Tax Regime (opt-in)**:
    - **New Regime**: ₹75,000 Standard Deduction (salaried), 7 slabs (`0–4L: 0%`, `4–8L: 5%`, `8–12L: 10%`, `12–16L: 15%`, `16–20L: 20%`, `20–24L: 25%`, `>24L: 30%`), **Section 87A Rebate** up to ₹60,000 (₹0 tax up to ₹12,00,000 taxable / ₹12,75,000 gross salary), **Section 87A Marginal Relief** capping pre-cess tax at `(taxableIncome − ₹12,00,000)`, Surcharge capped at 25% (`10% / 15% / 25%`) with **surcharge marginal relief** at every threshold, and 4% Health & Education Cess.
    - **Old Regime**: ₹50,000 Standard Deduction, Chapter VI-A / HRA / 80C / 80D / 24(b) exemptions, classic slabs (`0–2.5L`, `2.5–5L`, `5–10L`, `>10L`), Section 87A Rebate up to ₹12,500 (`<= ₹5L`), Surcharge (`10% / 15% / 25% / 37%`) with marginal relief, and 4% Cess.
    - **Statutory TDS Reference (`INDIAN_TDS_SECTIONS_FY2025_26`)**: Updated Finance Act 2025 thresholds including **Section 194J(a)/(b) ₹50,000/FY** (revised from ₹30,000), Section 194I ₹50,000/month, Section 194H 2% / ₹20,000/FY, Section 194C, and Section 192.
    - **Safe `companyTan` Save**: Saving Employer TAN from `/tax-configuration` sends a targeted `PUT /api/organization` `{ companyTan }` payload without clobbering other organization fields and respects the `202` pending-approval workflow for non-full-access roles.

---

## 6. Employee Loan & Salary Advance Workflow (`/payroll?tab=loans-advances`)
Implements a strict **6-stage lifecycle** across roles (`src/lib/loan-engine.ts`, `src/lib/loan-workflow.ts`, `src/lib/loan-letterhead.ts`, `src/components/LoansAdvancesPanel.tsx`):

1. **Stage 1 — `REQUESTED` (Employee / Non-Admin Request)**
   - Non-Admin/Manager roles see **only 5 fields**: `Facility Type` (`Employee Loan` or `Salary Advance`), `Applicant Employee`, `Loan Title / Purpose`, `Principal Amount (₹)`, and multi-paragraph `Remarks`, plus `Submit`.
   - `requestDate` is automatically assigned by the server (`YYYY-MM-DD`) and locked non-editable for everyone; `status` automatically begins at `REQUESTED`.
2. **Stage 2 — `PROPOSED` (Admin / Manager Term Configuration)**
   - Admin/Manager reviews the request (`requestDate` locked) and edits Interest & EMI Schedule Configuration (`Interest-Free (0%)` or `Interest % p.a.` with `REDUCING` / `FLAT` and `TENURE_MONTHS` / `EMI_AMOUNT`), **Preferred Payout Mode** (`Bank (Via IMPS, RTGS or UPI)` or `Cash`), and **Missed-EMI Penalty Rules** (`NONE`, `PERCENT`, `FIXED`, or **`LOWER_OF_BOTH`** — whichever is lower between `% of EMI` and `Fixed ₹`).
   - Submitting transitions the record to `PROPOSED`.
3. **Stage 3 — Requester Decision (`Approve` / `Deny`) & Sanction Letter E-Sign**
   - Applicant views their request + proposed terms + live repayment table completely **read-only** with two actions:
     - **`Deny`** → marks loan `CLOSED_BY_REQUESTER` (`Closed by <Name>`) in audit history.
     - **`Approve`** → generates and displays **`EMPLOYEE LOAN / SALARY ADVANCE SANCTION LETTER`** (including full terms, payout mode, penalty norms, multi-paragraph remarks, and amortization table) for electronic signature (`ESignModal` — Draw / Type / Upload).
   - Once e-signed (`REQUESTER_SIGN_SANCTION`), the signed Sanction Letter (`category: "LOAN_ADVANCE_DOC"`, `eSignStatus: "SIGNED"`) is stored in the **Employee Document Vault**, and status moves to `PENDING_DISBURSEMENT`.
4. **Stage 4 — `ACTIVE` (Admin / Manager Disbursement)**
   - Admin/Manager sees all approved terms completely locked and provides `Disbursement Date`, `Disbursement Ref / UTR`, and clicks **`Disbursement`** → transitions loan to `ACTIVE`.
5. **Stage 5 — Live Repayment Schedule & Automatic Missed-EMI Rebalancing (All Roles)**
   - Every role can view the live repayment ledger drawer.
   - Whenever a past month remains unpaid (`syncOverdueActiveLoans`) or Admin clicks **Not Paid This Month** (`SKIPPED`):
     - **Interest-Free (`0%`)**: Shifts/extends remaining EMIs forward automatically with `₹0` interest and `₹0` penalty.
     - **Interest-Bearing (`> 0%`)**: Accrues monthly interest, applies configured penalty (`PERCENT`, `FIXED`, or `LOWER_OF_BOTH`), updates outstanding balance, and re-projects future installments until balance hits `₹0`.
6. **Stage 6 — `COMPLETED` & Automatic Closure NOC**
   - Recording the final EMI manually (`RECORD_EMI`) or automatically via `PAID` payroll marks the loan **`COMPLETED`**, sets `remainingBalance: 0`, and generates **`LOAN CLOSURE & NO-DUES CERTIFICATE (NOC)`** (with optional E-Sign toggle) in the **Employee Document Vault**.

---

## 7. Documents, Letterhead Studio, E-Sign Vault & Payslips (`/documents`, `/salary-slips`)
- **Document & Letterhead Studio**: Create custom reusable company letterheads and issue Offers, NDAs, Experience/Appraisal letters, Salary Revision letters, and Loan/Advance Sanction & NOC letters.
- **Document Studio Power Suite (`/documents?tab=studio`, `DocumentStudioEmailModal.tsx`, `/api/document-studio/send-email`)**:
  - **Bulk Issue**: Generate and issue a letterhead document to multiple selected employees in a single batch.
  - **Direct Email Delivery (`/api/document-studio/send-email`)**: Send issued or previewed documents directly to employee email addresses via `DocumentStudioEmailModal`.
  - **1-Click Placeholder Chip Inserter**: Insert dynamic employee/company placeholders into templates with a single click.
  - **Responsive `< lg` Switcher**: Toggle cleanly between `Edit Controls` and `Live A4 Preview` on mobile and tablet viewports (`< lg`).
  - **`localStorage` Draft Auto-Save**: Automatically persists in-progress studio edits in `localStorage` to prevent accidental loss.
  - **Issued History & Revision (`Rev v2+`) Re-Issue Trail**: Tracks previously issued documents and supports re-issuing updated revisions (`Rev v2+`) with a clear audit trail.
- **PDF & HTML E-Sign Stamper** (`src/lib/pdf-esign-stamper.ts`, `src/components/ESignModal.tsx`): Supports drawn canvas signatures, cursive typed signatures with selectable ink color, and transparent-background signature image uploads, stamping visual signature + signer metadata onto the Vault document.
- **Employee Vault**: Category-scoped Vault (`NDA`, `TDS_FORM_16`, `KYC`, `OFFER_LETTER`, `CONTRACT`, `LOAN_ADVANCE_DOC`, `OTHER`) with role download/view/e-sign controls.

---

## 8. Organization Settings, Tax IDs & Multi-Role Contacts (`/settings?tab=organization`)
- **Separate Statutory Tax IDs (`AttendancePolicy`, `src/lib/organization-store.ts`, `WorkspaceSettingsCenter.tsx`)**:
  - Dedicated uppercase fields for **GSTIN** (`companyGstin`, 15-char), **TAN** (`companyTan`, 10-char), and **CIN** (`companyCin`, 21-char), with format indicators and live combined preview.
  - Automatic two-way compatibility via `composeCompanyTaxId` and `parseLegacyTaxIds` keeps `AttendancePolicy.companyTaxId` synchronized (`GSTIN: ... • TAN: ... • CIN: ...`) for Payslips, Letterheads, and Document Studio.
- **Multiple Role-Based Contacts (`AttendancePolicy.companyContactsJson`, `OrganizationContact[]`)**:
  - Allows adding, editing, and removing multiple company phone numbers and email IDs tagged by role (`CEO`, `Founder`, `Director`, `HR`, `Accounts`, `Finance`, `Admin`, `Support`, `Sales`, `Reception`, or custom role text), contact person name, and primary flag.
  - Stored per organization, returned only to authenticated requests on `GET /api/organization`, and included in `PUT /api/organization` approval-request payloads (`approvalPatch`) for non-full-access roles.
- **Cross-Module Tax & Contact Sync**: Separate Organization Tax/Contact fields (`companyGstin`, derived `PAN`, `companyCin`, `companyTan`, and `companyContacts`) sync cleanly into **Invoice Generator**, **Raise Invoice**, and **Document Studio Letterhead** (`DocumentLetterheadSheet`).
- **Settings Sticky Save Bar, Unsaved-Changes Guard & Users Tab Filters (`WorkspaceSettingsCenter.tsx`)**:
  - Organization/Branding/Preferences forms surface a sticky bottom Save bar whenever dirty, paired with an unsaved-changes guard when switching tabs or navigating away.
  - The **Users** tab (`/settings?tab=users`) includes search and role/status filters for quick user management.

---

## 9. Own Profile, Onboarding & Navigation Updates
- **Own-profile for Admin/Manager/Accountant & Theme-Matched `/my-profile` UX**:
  - Admin, Manager, and Accountant roles get an account view of their own record in `/employees` and `/my-profile`; if no `Employee` row is linked to the login, a `CREATE_SELF_EMPLOYEE` action creates one for the signed-in user. Managers also get a **View team member** action to open reports' profiles read-only within their scope.
  - The `My Profile` sidebar icon, header quick actions, and `/my-profile` single-line controls seamlessly adapt to the active organization's portal theme (`AppShell.tsx`, `src/app/my-profile/page.tsx`) for consistent contrast and compact single-row action layout across themes.
- **Role-aware copy & loan filters**: headings/empty states adapt to the viewer's role (own-scope vs. org-wide); employee loan filter labels read "My ..." for own-scope users.
- **Workspace Setup Checklist** (`/dashboard`): guided checklist card showing outstanding setup steps (organization details, employees, policies, etc.) for admins of new workspaces.
- **Unified Dashboard Notifications, Dismissal & Role-Targeted Announcements (`/dashboard`, `GET/POST /api/dashboard`)**:
  - **Notifications & Update Requests Center**: Aggregates up to 40 chronologically sorted, role-scoped items across **Approvals** (pending & recent change/regularization decisions), **Documents / E-Sign** (pending e-signatures & newly issued Vault documents), **Loans / Payroll** (actionable loan stages & latest `PAID` salary slip), and **Announcements / Events** (deduplicated active announcements plus upcoming 7-day birthdays, work anniversaries, and holidays). Supports **per-item notification dismissal** (persisted per user in `localStorage` under `samanvay_dismissed_notifs_v1_<userId>`) with a **Restore removed (N)** button to bring back dismissed items.
  - **Role-Targeted Organization Announcements (`Announcement.targetRolesJson`)**: Admins and Managers can target **All Roles** (`[]`) or multi-select specific roles when publishing an announcement; `GET /api/dashboard` delivers announcements only to matching roles (while Admins see all active announcements for oversight).
- **Responsive Shell, Top Header Quick Actions, Collapsible Sidebar Flyout, Download Hub & Native Packaging (`AppShell.tsx`, `QuickCheckInModal.tsx`, `DownloadAppsPanel.tsx`, `public/manifest.json`, `src/app/layout.tsx`, `src/lib/client-platform.ts`)**:
  - **Top Header Bar Quick Actions (`Check In` + `Request` Dropdown)**: Replaces individual My Profile/Leave/Shift/Reimbursement/Asset header links with a **Check In** button (opening `QuickCheckInModal` for instant same-day check-in/out and regularization) and a role-aware **Request** hover+click dropdown menu (`Leave Request`, `Shift / Work Request`, `Reimbursement`, `Check-In Request`, `Asset Request`).
  - **Collapsible Desktop Sidebar & Hover Flyout (`CollapsedSidebarFlyout`)**: Persists collapsed/expanded state in `localStorage` under `samanvay_sidebar_collapsed`; hovering any collapsed icon opens a viewport-clamped `CollapsedSidebarFlyout` tooltip/submenu for direct navigation to nested sub-tabs.
  - **Mobile Bottom Navigation Bar (`MobileBottomNav`) & Slide-Over Drawer**: Fixed bottom nav bar (`Dashboard`, `Attendance`, `Payroll`, `My Profile`, and **Menu** drawer trigger) drives thumb-friendly phone navigation; the redundant top-right mobile header burger menu has been removed so `MobileBottomNav`'s Menu button is the single mobile drawer trigger.
  - **Download Hub (`/downloads` & `/settings?tab=apps`)**: Renamed in both the sidebar and Settings tab to **Download**, accessible to all authenticated roles at `/downloads` and `/settings?tab=apps`. Automatically detects the visitor's OS via `detectUserOS()` (`src/lib/client-platform.ts`) and highlights the matching platform card (**Windows**, **macOS**, **Linux**, **Android**, or **iOS**) with a **Recommended** badge; serves direct hosted installers (**Download**) when `NEXT_PUBLIC_DOWNLOAD_WINDOWS_URL` / `NEXT_PUBLIC_DOWNLOAD_MAC_URL` / `NEXT_PUBLIC_DOWNLOAD_LINUX_URL` / `NEXT_PUBLIC_DOWNLOAD_ANDROID_URL` / `NEXT_PUBLIC_DOWNLOAD_IOS_URL` are configured; displays clean end-user **Coming Soon** cards when unlinked; and provides **View Desktop App** (`/desktop-checkin`) on Desktop cards and the recommended banner to preview the standalone desktop companion. Developer build commands for Electron (`apps/desktop`) and Capacitor (`apps/mobile`) live in `docs/DESKTOP_AND_MOBILE_APPS.md` rather than in the end-user UI.
  - **Android / iOS PWA & Native Desktop/Mobile Packaging (`docs/DESKTOP_AND_MOBILE_APPS.md`)**: `public/manifest.json` (`display: "standalone"`, maskable `/brand/samanvay-icon.png` icons, `#0F1035` theme color) + `appleWebApp` (`capable: true`, `black-translucent`) and `viewportFit: "cover"` support PWA installation, while `apps/desktop` (Electron Check-In Companion) and `apps/mobile` (Capacitor 7 full portal) provide native packaging scaffolds backed by `src/lib/client-platform.ts` and native `clientType` (`"desktop"` | `"mobile"`) Bearer JWT login responses from `POST /api/auth/login`.
- **Idempotent HR seeding**: default HR policies/shifts in `src/lib/prisma.ts` are only created when missing. `scripts/dedupe-demo-data.ts` removes duplicates from existing demo DBs. `src/lib/policy-categories.ts` defines canonical policy categories (e.g. `Leave & Attendance`) and `normalizePolicyCategory` maps legacy names (e.g. `Leave & Attendance Policy`).
- **⌘K / Ctrl+K Command Palette**: global quick navigation backed by `GET /api/search` (authenticated, role-filtered results).
- **`SectionSubTabs` "More ▾" overflow**: tabs that don't fit collapse into a "More" dropdown.
- **Documents tab differentiation**: own-scope users (Employee and similar) opening the Documents management tab are redirected to their personal vault; managers/admins see the organization document studio.
- **Short org labels** (`src/lib/org-label.ts`): compact organization names for the switcher, header and cards.

---

## 10. Asset Register & Lifecycle Management (`/assets`)
- **Workspace & Components**: Powered by `AssetRegisterPanel.tsx`, `src/lib/asset-register.ts`, and `HRResourceRecord` (`category: "ASSET"`), with structured metadata serialized in `metaJson` (`AssetMetaData`) across tabs including **Assets Dashboard**, **Assets Register**, and **Asset Lifecycle & Repair Ledger** (`/assets?tab=history`).
- **Asset Condition Tracking & Health Dashboard**:
  - Tracks 6 standardized conditions: `Brand New` (`NEW`), `Working / Good` (`WORKING`), `Used / Fair` (`USED`), `Needs Repair` (`NEEDS_REPAIR`), `Not Working` (`NOT_WORKING`), and `Retired / Scrap` (`RETIRED`).
  - Supports condition filtering across the Assets Register and displays a **Condition Health** breakdown on the Assets Dashboard.
- **Clean `Purchased` vs `Assigned` Modes & Purchase Bill Vault**:
  - Separates `Purchased` mode (capturing `Purchase Date` (`purchaseDate`), `Asset Value`, `Vendor Name`, `Bill Number`, and **Purchase Bill upload** in `PDF`/`JPG`/`PNG` up to `4MB` stored as `billFileName`, `billMimeType`, `billFileDataUrl` with inline preview and one-click download) from `Assigned` mode (capturing `Assigned Employee` and `Assigned Date` (`assignedDate`)).
  - Preserves all saved purchase metadata (purchase date, value, vendor, bill number, and uploaded purchase bill) across `Purchased` ↔ `Assigned` mode transitions so procurement records are never lost when assigning or returning assets.
- **Automatic Per-Asset Lifecycle History, Repair Logging & Global Ledger (`/assets?tab=history`)**:
  - Automatically appends timestamped lifecycle events (`PURCHASED`, `ASSIGNED`, `RETURNED`, `REPAIR`, `CONDITION_CHANGE`) to each asset's history whenever it is purchased, assigned, returned/unassigned, repaired, or changes condition.
  - Per-asset **History & Repair** modal displays summary metrics (`Times Assigned`, `Times Repaired`, `Total Repair Cost`), chronological lifecycle timeline, and **`+ Log Repair / Service`** with repair cost, vendor/notes, condition update, and repair bill/voucher upload & inline preview.
  - Global **Asset Lifecycle & Repair Ledger** (`/assets?tab=history`) aggregates assignment, return, condition-change, and repair/service events across all organization assets with filtering and repair bill preview/download.

---

## 11. Onboarding, Offboarding & Lifecycle Document Checklists (`/onboarding`, `/offboarding`, `/documents`)
- **Offboarding Allocated Assets & Clearance (`/offboarding`)**:
  - Displays every company asset currently allocated to a departing employee—along with its allocation condition—directly on the **Offboarding Dashboard**, **6-Stage Exit Pipeline** cards, and inside the **Exit Clearance** modal.
  - Supports 1-click **Mark Returned** with return-condition inspection that syncs directly back to the Asset Register (`/assets`) and appends a timestamped `RETURNED` event to the Asset Lifecycle & Repair Ledger (`/assets?tab=history`).
- **Configurable Onboarding & Offboarding Document Checklists (`/onboarding?tab=documents`, `/offboarding?tab=documents`, `/api/lifecycle-docs`, `LifecycleDocumentsPanel.tsx`, `src/lib/lifecycle-docs.ts`)**:
  - **Admin / Manager Configuration**: Customize required and optional document checklists separately for `ONBOARDING` and `OFFBOARDING` (seeded with defaults such as *Aadhaar Card*, *PAN Card*, *Bank Passbook / Cancelled Cheque*, *Last 3–6 Months Salary Slips*, *Previous Relieving / Experience Letter*, etc., plus custom organization items).
  - **Review & Verification**: Admins and Managers track per-employee completion across `PENDING`, `UPLOADED`, `VERIFIED`, and `REUPLOAD_REQUIRED` states, inspect uploaded files, and approve or request re-uploads with reviewer notes.
  - **Employee Self-Service (`/documents`)**: Employees view their own interactive Onboarding checklist (and active Offboarding checklist when an exit is in progress) directly on `/documents` with one-click document upload and live verification status updates.
- **Company-Issued Letterhead Documents on Onboarding & Offboarding (`/onboarding?tab=documents`, `/offboarding?tab=documents`, `/api/lifecycle-docs`)**:
  - **Checklist Template Assignment**: Admins, Managers, and HR can assign Document Studio letterhead templates (e.g., Offer Letter `tpl_offer`, NDA `tpl_nda`, Relieving Letter `tpl_relieving`, or any custom organization template) inside Onboarding & Offboarding checklists via **`Configure Checklist`** → **`Company Letterhead (Document Studio)`**.
  - **Auto-Generation, Live A4 Preview & Studio Deep-Link**: Letterheads auto-populate from the employee's profile (gender pronouns, full name, joining date, position/designation, department, and salary), supporting 1-click **`View & Send`** A4 live preview (issuing directly into the `EmployeeDocument` vault with optional E-Sign via `POST /api/lifecycle-docs` `action: "ISSUE_LETTERHEAD"`) as well as **`Edit in Studio`** deep-linking (`/documents?tab=studio&templateId=...&employeeId=...`).
- **Onboarding Tasks Embedded Document Checklist (`/onboarding?tab=tasks`)**:
  - Embeds the full Company Letterhead + Employee Upload Document Checklist (`LifecycleDocumentsPanel`) directly inside the **Onboarding Tasks** tab, supporting `?employeeId=` deep-linking to immediately focus a specific new hire's checklist and tasks.
- **Convert Candidate to Active Employee Flow (`/onboarding`)**:
  - The **Convert Candidate to Active Employee** modal captures **`Employment Type`** (`Permanent`, `Full-Time`, `Contract`, `Consultant`, `Part-Time`, `Intern`, `Freelancer`), **`Work Type`** (`On-Site`, `Work From Home`, `Hybrid`, `Remote`, `Field`), **`Gender`**, and **`Work Email`**.
  - Upon conversion, automatically creates an initial Onboarding Task for the new employee and redirects straight to `/onboarding?tab=tasks&employeeId=...` so HR/Admins can immediately issue letterheads and track document uploads.
- **Lifecycle Document Reminders & Employee Dashboard Checklist (`POST /api/lifecycle-docs`, `DashboardLifecycleChecklist.tsx`)**:
  - **Send Reminder (Bulk & Per-Document)**: Admins, Managers, and HR can trigger bulk or per-document reminders for both `ONBOARDING` and `OFFBOARDING` via `POST /api/lifecycle-docs` (`action: "SEND_REMINDER"`).
  - **Employee Dashboard Checklist (`DashboardLifecycleChecklist`)**: Surfaces pending Onboarding/Offboarding document items and reminders directly on the employee's `/dashboard` with quick upload links, and automatically hides once 100% of required documents are uploaded/completed.

# Samanvay Modules & Business Workflows

## 1. Stock Management (`/stock`)
- **Tabs**: `Stock Inventory` (`inventory`), `Stock In/Out History` (`history`), `Vendors & Bills` (`vendors`).
- **Capabilities**:
  - Default categories (*Pantry Stock*, *Stationery Stock*, *Housekeeping Stock*, *Printing Stock*) plus custom stock labels.
  - Real-time low-stock and out-of-stock status alerts against `minThreshold`.
  - Quick `IN` / `OUT` ledger movements (`StockTransaction`) with party/employee attribution, invoice references, CSV export, and vendor payable tracking (`StockVendor` & `VendorBill`).

---

## 2. Invoices & Rent Billing (`/invoices`)
- **Tabs**: `Invoice Generator` (`generator`), `Raise Invoice` (`raise-invoice`), `Rent` (`rent`), `Invoice Templates` (`templates`), `Clients` (`clients`).
- **Capabilities**:
  - Multi-brand `InvoiceTemplate` builder supporting GSTIN, CIN, PAN, Bank/IFSC/UPI details, custom layout presets (`CLASSIC_CORPORATE`, `MODERN_STRIPE`), colors, prefixes, and terms.
  - Itemized GST tax computation (CGST/SGST vs IGST), TDS deduction, payment status (`DRAFT`, `SENT`, `PARTIAL`, `PAID`, `OVERDUE`), reminder timestamps, and printable/PDF client invoice view.

---

## 3. Employee Directory & HR Operations (`/employees`)
- **Tabs**: `Dashboard`, `Employees`, `Organization Chart`, `Requests`, `Work Schedules`, `Policies & Discipline`, `Configuration`.
- **Profile Sections**: 14 modular profile sections (`basicIdentity`, `contactAddress`, `personalDetails`, `emergencyContact`, `position`, `employmentDetails`, `reportingLocation`, `contactCompensation`, `salaryContract`, `salaryTaxDeduction`, `leavePolicy`, `accountInformation`, `bankAddress`, `rolePortalAccess`) with per-role section & field-level read/write permissions.
- **Compensation Structures**: Supports Salaried (Basic/HRA/Special Allowance + PF/PT) and Contract/Retainer roles (`isContractBased`).

---

## 4. Attendance, Leave Engine & Company Calendar (`/attendance`, `/holidays`)

### Attendance (`/attendance`)
- **Tabs**: `Dashboard`, `Attendances`, `My Attendances`, `My Leave requests`, `Compensatory Leave Requests`, `Leave Requests`, `Late Arrival & Early Departure`, `Monthly Attendance Summary`, `Time Policies`, `Configuration`.
- Supports per-day `PRESENT`, `LATE`, `HALF_DAY`, `ON_LEAVE`, `ABSENT`, `HOLIDAY`, `WEEKLY_OFF` statuses, work hours tracking, and leave types (`FREE`, `CL`, `SL`, `PL`, `UNPAID`, `COMP_OFF`).

### Sandwich vs Just-Taken Leave Rule
- **Company Default Policy** (`AttendancePolicy.leaveDeductMode`): Choose `JUST_TAKEN` (count only applied working leave days) or `SANDWICH` (count intervening Weekly Offs & Public Holidays when bridged by leaves on adjacent working days).
- Supports per-leave override (`POLICY` | `JUST_TAKEN` | `SANDWICH`), yearly Free Leave quotas (`freeLeaveConfigJson`), monthly caps (`freeLeavePerMonth`), and excess-leave auto-conversion to Unpaid Leave (`LOP`).

### Public Holidays, Custom Indian Festive Icons & Automatic Rollover (`/holidays?tab=public-holidays`)
- Rich Indian festival icon gallery & editor supporting built-in and custom SVG/title entries (including *Diwali*, *Dhanteras*, *Kali Chaudas*, *Gujarati New Year*, *Bhai Dooj*, *Labh Pancham*, *Padatar Divas*, *Holi / Dhuleti*, *Uttarayan*, *Maha Shivratri*, *Eid*, *Christmas*, *Republic Day*, *Independence Day*, etc.).
- Users can add/edit festive icons and custom titles (`HolidayCustomIcon` model).
- **Jan 1 Automatic Holiday Rollover** (`HolidayYearRollover`): On New Year (or first access in a new year), inspects prior year's declared festivals and automatically calculates & adds matching upcoming dates for fixed and lunisolar festivals without duplicating already declared dates.

### Company Calendar & Marked Days (`/holidays?tab=celebrations-calendar`)
- Unified monthly visual calendar + chronological list displaying:
  - Public Holidays (with custom festive icons)
  - Employee Birthdays
  - Employee Work Anniversaries
  - Manually **Marked Days** (`MarkedDay` model — e.g., *Company Founding Day*, *Annual Townhall*, custom milestones with icon & category picker; opens contextually in the view where the user triggers `+ Add Day`).

---

## 5. Monthly Payroll & Rent Payroll (`/payroll`)
- **Tabs**: `Dashboard`, `Loans & Salary Advances`, `Encashments & Reimbursements`, `Contracts`, `Rent`, `Configuration`.
- **Payroll Calculation** (`src/lib/payroll.ts`, `src/app/api/payroll/route.ts`):
  - Computes scheduled working days per employee, LOP & Sandwich days, prorated Basic/HRA/Allowances, Bonus, PF, PT, TDS, and scheduled Loan EMIs (`otherDeduction`).
  - Live comparison across `POLICY`, `JUST_TAKEN`, and `SANDWICH` modes.
  - Status lifecycle: `DRAFT` → `FINALIZED` → `PAID` (triggers Salary Slip availability in `/salary-slips` and auto-recovers scheduled `ACTIVE` Loan EMIs).
- **Rent Payroll**: Manages office/residential lease properties (`RentProperty`), monthly Rent + GST + Section 194-I TDS calculation (`RentPayrollRecord`), and lease documents (`RentDocument`).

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
- **Document & Letterhead Studio**: Create custom reusable company letterheads and issue Offers, NDAs, Experience/Appraisal letters, and Loan/Advance Sanction & NOC letters.
- **PDF & HTML E-Sign Stamper** (`src/lib/pdf-esign-stamper.ts`, `src/components/ESignModal.tsx`): Supports drawn canvas signatures, cursive typed signatures with selectable ink color, and transparent-background signature image uploads, stamping visual signature + signer metadata onto the Vault document.
- **Employee Vault**: Category-scoped Vault (`NDA`, `TDS_FORM_16`, `KYC`, `OFFER_LETTER`, `CONTRACT`, `LOAN_ADVANCE_DOC`, `OTHER`) with role download/view/e-sign controls.

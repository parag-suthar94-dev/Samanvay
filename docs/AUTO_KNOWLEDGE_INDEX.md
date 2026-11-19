# Samanvay — Live Codebase & Knowledge Index (Auto-Generated)

> **Auto-maintained by `scripts/update-knowledge-base.ts`** (triggered automatically via `.githooks/pre-commit` and `npm run github:sync`, or manually via `npm run kb:update`).
> Deterministic snapshot of the current repository structure — safe for AI assistants and developers to rely on before making edits.

---

## 1. Quick Commands (`package.json`)

| Command | Purpose |
|---|---|
| `npm run dev` | `next dev` |
| `npm run build` | `tsx scripts/cloud-build.ts` |
| `npm run start` | `next start` |
| `npm run lint` | `next lint` |
| `npm run postinstall` | `prisma generate` |
| `npm run db:push` | `prisma db push` |
| `npm run db:seed` | `tsx prisma/seed.ts` |
| `npm run db:snapshot:export` | `tsx scripts/db-snapshot.ts export` |
| `npm run db:snapshot:restore` | `tsx scripts/db-snapshot.ts restore` |
| `npm run db:use-postgres` | `tsx scripts/db-snapshot.ts use-postgres && prisma generate` |
| `npm run db:use-sqlite` | `tsx scripts/db-snapshot.ts use-sqlite && prisma generate` |
| `npm run kb:update` | `tsx scripts/update-knowledge-base.ts` |
| `npm run prepare` | `git config core.hooksPath .githooks 2>/dev/null || true` |
| `npm run github:sync` | `bash scripts/sync-to-github.sh` |

---

## 2. Prisma Data Models (29 Total in `prisma/schema.prisma`)

| Model | Field Count | Key Columns / Relations |
|---|---:|---|
| `User` | 15 | id, name, email, passwordHash, role, status, employeeId, employee, … (+7 more) |
| `RolePermission` | 13 | id, roleName, label, description, isSystem, isContractBased, moduleAccessJson, profileAccessJson, … (+5 more) |
| `StockCategory` | 8 | id, name, slug, color, isSystem, sortOrder, createdAt, items |
| `StockItem` | 16 | id, sku, name, categoryId, category, quantity, unit, minThreshold, … (+8 more) |
| `StockTransaction` | 11 | id, itemId, item, type, quantity, previousQty, newQty, reason, … (+3 more) |
| `AttendancePolicy` | 31 | id, brandName, companyName, companyTagline, companyAddress, companyLogo, companyEmail, companyPhone, … (+23 more) |
| `Holiday` | 8 | id, date, name, type, icon, notes, sourceYear, createdAt |
| `Employee` | 72 | id, photoUrl, empCode, firstName, lastName, name, email, phone, … (+64 more) |
| `ChangeApprovalRequest` | 19 | id, requesterId, requesterName, requesterEmail, requesterRole, employeeId, module, actionType, … (+11 more) |
| `Announcement` | 8 | id, title, message, priority, isActive, expiresAt, createdBy, createdAt |
| `EmployeeDocument` | 25 | id, employeeId, employee, category, title, description, financialYear, fileName, … (+17 more) |
| `OrganizationPolicy` | 14 | id, title, category, version, effectiveDate, summary, content, fileName, … (+6 more) |
| `HrRecord` | 14 | id, module, category, title, subtitle, status, employeeId, employee, … (+6 more) |
| `AttendanceRecord` | 16 | id, employeeId, employee, date, status, checkIn, checkOut, hoursWorked, … (+8 more) |
| `LeaveRecord` | 20 | id, employeeId, employee, leaveType, startDate, endDate, isHalfDay, daysCount, … (+12 more) |
| `PayrollRecord` | 31 | id, employeeId, employee, month, totalCalendarDays, scheduledWorkDays, presentDays, paidLeaveDays, … (+23 more) |
| `StockVendor` | 14 | id, companyName, vendorName, phone, email, gstin, address, category, … (+6 more) |
| `VendorBill` | 16 | id, vendorId, vendor, billNumber, billDate, dueDate, amount, taxAmount, … (+8 more) |
| `InvoiceClient` | 24 | id, clientCode, clientName, companyName, email, phone, logoUrl, billingAddress, … (+16 more) |
| `InvoiceTemplate` | 32 | id, name, description, isDefault, organizationId, companyName, companyTagline, companyLogo, … (+24 more) |
| `WorkspaceInvoice` | 62 | id, kind, invoiceNumber, status, issueDate, dueDate, currency, clientId, … (+54 more) |
| `EmployeeLoan` | 52 | id, loanNumber, kind, employeeId, employee, title, purposeNotes, principalAmount, … (+44 more) |
| `LoanEmiInstallment` | 22 | id, loanId, loan, installmentNo, month, dueDate, openingBalance, scheduledEmi, … (+14 more) |
| `RentProperty` | 30 | id, organizationId, itemType, title, ownerName, ownerPhone, ownerPan, addressLine, … (+22 more) |
| `RentDocument` | 17 | id, propertyId, property, organizationId, category, title, billingMonth, billAmount, … (+9 more) |
| `RentPayrollRecord` | 18 | id, propertyId, property, organizationId, month, propertyTitle, itemType, ownerName, … (+10 more) |
| `HolidayYearRollover` | 8 | id, targetYear, sourceYear, triggerMode, syncedCount, summaryJson, executedAt, updatedAt |
| `HolidayCustomIcon` | 13 | id, label, category, defaultType, defaultSubtitle, keywordsJson, themeKey, artMode, … (+5 more) |
| `MarkedDay` | 14 | id, organizationId, date, monthDay, originYear, title, category, personOrSubLabel, … (+6 more) |

---

## 3. App Router Pages (25 Routes)

| Route | File |
|---|---|
| `/accept-invite` | `src/app/accept-invite/page.tsx` |
| `/assets` | `src/app/assets/page.tsx` |
| `/attendance` | `src/app/attendance/page.tsx` |
| `/dashboard` | `src/app/dashboard/page.tsx` |
| `/demo-control` | `src/app/demo-control/page.tsx` |
| `/documents` | `src/app/documents/page.tsx` |
| `/employees` | `src/app/employees/page.tsx` |
| `/holidays` | `src/app/holidays/page.tsx` |
| `/invoices` | `src/app/invoices/page.tsx` |
| `/login` | `src/app/login/page.tsx` |
| `/my-profile` | `src/app/my-profile/page.tsx` |
| `/offboarding` | `src/app/offboarding/page.tsx` |
| `/onboarding` | `src/app/onboarding/page.tsx` |
| `/` | `src/app/page.tsx` |
| `/payroll` | `src/app/payroll/page.tsx` |
| `/policies` | `src/app/policies/page.tsx` |
| `/recruitment` | `src/app/recruitment/page.tsx` |
| `/repo-share` | `src/app/repo-share/page.tsx` |
| `/reports` | `src/app/reports/page.tsx` |
| `/reset-password` | `src/app/reset-password/page.tsx` |
| `/salary-slips` | `src/app/salary-slips/page.tsx` |
| `/settings` | `src/app/settings/page.tsx` |
| `/stock` | `src/app/stock/page.tsx` |
| `/tax-configuration` | `src/app/tax-configuration/page.tsx` |
| `/verify-email` | `src/app/verify-email/page.tsx` |

---

## 4. API Endpoints (72 Route Handlers)

| Endpoint | HTTP Methods | File |
|---|---|---|
| `/api/approvals` | GET, POST, PATCH | `src/app/api/approvals/route.ts` |
| `/api/attendance/celebrations` | GET, POST, PUT, DELETE | `src/app/api/attendance/celebrations/route.ts` |
| `/api/attendance/daily` | GET, POST, PATCH | `src/app/api/attendance/daily/route.ts` |
| `/api/attendance/employees/[id]` | PATCH, DELETE | `src/app/api/attendance/employees/[id]/route.ts` |
| `/api/attendance/employees/import` | GET, POST | `src/app/api/attendance/employees/import/route.ts` |
| `/api/attendance/employees` | GET, POST | `src/app/api/attendance/employees/route.ts` |
| `/api/attendance/export-leaves` | GET | `src/app/api/attendance/export-leaves/route.ts` |
| `/api/attendance/holiday-icons` | GET, POST, DELETE | `src/app/api/attendance/holiday-icons/route.ts` |
| `/api/attendance/holidays/rollover` | GET, POST | `src/app/api/attendance/holidays/rollover/route.ts` |
| `/api/attendance/holidays` | GET, POST, DELETE | `src/app/api/attendance/holidays/route.ts` |
| `/api/attendance/leaves/[id]` | PATCH, DELETE | `src/app/api/attendance/leaves/[id]/route.ts` |
| `/api/attendance/leaves` | GET, POST | `src/app/api/attendance/leaves/route.ts` |
| `/api/attendance/monthly` | GET | `src/app/api/attendance/monthly/route.ts` |
| `/api/attendance/settings` | GET, PUT | `src/app/api/attendance/settings/route.ts` |
| `/api/auth/forgot-password` | POST | `src/app/api/auth/forgot-password/route.ts` |
| `/api/auth/google/callback` | GET | `src/app/api/auth/google/callback/route.ts` |
| `/api/auth/google` | GET, POST | `src/app/api/auth/google/route.ts` |
| `/api/auth/invite/accept` | GET, POST | `src/app/api/auth/invite/accept/route.ts` |
| `/api/auth/login` | POST | `src/app/api/auth/login/route.ts` |
| `/api/auth/logout` | POST | `src/app/api/auth/logout/route.ts` |
| `/api/auth/me` | GET, POST, DELETE | `src/app/api/auth/me/route.ts` |
| `/api/auth/providers` | GET | `src/app/api/auth/providers/route.ts` |
| `/api/auth/resend-verification` | POST | `src/app/api/auth/resend-verification/route.ts` |
| `/api/auth/reset-password` | GET, POST | `src/app/api/auth/reset-password/route.ts` |
| `/api/auth/signup` | POST | `src/app/api/auth/signup/route.ts` |
| `/api/auth/verify-email` | GET, POST | `src/app/api/auth/verify-email/route.ts` |
| `/api/dashboard` | GET, POST, DELETE | `src/app/api/dashboard/route.ts` |
| `/api/demo-control/github/callback` | GET | `src/app/api/demo-control/github/callback/route.ts` |
| `/api/demo-control/github` | GET | `src/app/api/demo-control/github/route.ts` |
| `/api/demo-control/github/token` | POST, DELETE | `src/app/api/demo-control/github/token/route.ts` |
| `/api/demo-control/knowledge-base` | GET | `src/app/api/demo-control/knowledge-base/route.ts` |
| `/api/demo-control` | GET, POST | `src/app/api/demo-control/route.ts` |
| `/api/document-studio/import-file` | POST | `src/app/api/document-studio/import-file/route.ts` |
| `/api/document-studio` | GET, POST, PUT, DELETE | `src/app/api/document-studio/route.ts` |
| `/api/documents/[id]` | GET, POST, PATCH, DELETE | `src/app/api/documents/[id]/route.ts` |
| `/api/documents` | GET, POST | `src/app/api/documents/route.ts` |
| `/api/favicon` | GET | `src/app/api/favicon/route.ts` |
| `/api/health` | GET | `src/app/api/health/route.ts` |
| `/api/hr-records/[id]` | PATCH, DELETE | `src/app/api/hr-records/[id]/route.ts` |
| `/api/hr-records` | GET, POST | `src/app/api/hr-records/route.ts` |
| `/api/invoices/[id]` | GET, PATCH, DELETE | `src/app/api/invoices/[id]/route.ts` |
| `/api/invoices/[id]/send` | POST | `src/app/api/invoices/[id]/send/route.ts` |
| `/api/invoices/clients/[id]` | PATCH, DELETE | `src/app/api/invoices/clients/[id]/route.ts` |
| `/api/invoices/clients` | GET, POST | `src/app/api/invoices/clients/route.ts` |
| `/api/invoices/rent/[id]/documents` | POST | `src/app/api/invoices/rent/[id]/documents/route.ts` |
| `/api/invoices/rent/[id]` | GET, PUT, DELETE | `src/app/api/invoices/rent/[id]/route.ts` |
| `/api/invoices/rent/documents/[docId]` | GET, DELETE | `src/app/api/invoices/rent/documents/[docId]/route.ts` |
| `/api/invoices/rent/export-pdf` | POST | `src/app/api/invoices/rent/export-pdf/route.ts` |
| `/api/invoices/rent` | GET, POST | `src/app/api/invoices/rent/route.ts` |
| `/api/invoices` | GET, POST | `src/app/api/invoices/route.ts` |
| `/api/invoices/templates/[id]` | PATCH, DELETE | `src/app/api/invoices/templates/[id]/route.ts` |
| `/api/invoices/templates` | GET, POST | `src/app/api/invoices/templates/route.ts` |
| `/api/my-profile` | GET, PATCH | `src/app/api/my-profile/route.ts` |
| `/api/my-profile/security` | GET, POST | `src/app/api/my-profile/security/route.ts` |
| `/api/organization` | GET, POST, PUT, PATCH, DELETE | `src/app/api/organization/route.ts` |
| `/api/organization/switch` | POST | `src/app/api/organization/switch/route.ts` |
| `/api/payroll/loans/[id]` | GET, PATCH, DELETE | `src/app/api/payroll/loans/[id]/route.ts` |
| `/api/payroll/loans` | GET, POST | `src/app/api/payroll/loans/route.ts` |
| `/api/payroll/rent` | GET, POST | `src/app/api/payroll/rent/route.ts` |
| `/api/payroll` | GET, POST | `src/app/api/payroll/route.ts` |
| `/api/policies` | GET, POST, DELETE | `src/app/api/policies/route.ts` |
| `/api/repo-share/asset` | GET | `src/app/api/repo-share/asset/route.ts` |
| `/api/repo-share` | GET | `src/app/api/repo-share/route.ts` |
| `/api/roles` | GET, POST, PUT, DELETE | `src/app/api/roles/route.ts` |
| `/api/stock/categories` | GET, POST, DELETE | `src/app/api/stock/categories/route.ts` |
| `/api/stock/items/[id]` | PATCH, DELETE | `src/app/api/stock/items/[id]/route.ts` |
| `/api/stock/items` | GET, POST | `src/app/api/stock/items/route.ts` |
| `/api/stock/transactions` | GET, POST | `src/app/api/stock/transactions/route.ts` |
| `/api/stock/vendors/[id]/bills` | GET, POST, DELETE | `src/app/api/stock/vendors/[id]/bills/route.ts` |
| `/api/stock/vendors/[id]` | PATCH, DELETE | `src/app/api/stock/vendors/[id]/route.ts` |
| `/api/stock/vendors` | GET, POST | `src/app/api/stock/vendors/route.ts` |
| `/api/users` | GET, POST, PATCH, DELETE | `src/app/api/users/route.ts` |

---

## 5. Core Domain & Utility Libraries (42 Files in `src/lib/`)

| File | Lines | Key Exports |
|---|---:|---|
| `src/lib/auth-emails.ts` | 479 | `PublicBrandInfo`, `getPublicBrandInfo`, `sendSignupVerificationEmail`, `sendPasswordResetEmail`, `resolveAutoLinkAndRoleForSignup`, `finalizeUserLoginSession`, `setAuthSessionCookie`, `getGoogleOAuthConfig` |
| `src/lib/auth.ts` | 165 | `AUTH_COOKIE`, `OAUTH_STATE_COOKIE`, `SessionUser`, `signSessionToken`, `verifySessionToken`, `getSessionUser`, `computePasswordFingerprint`, `signEmailVerificationToken` |
| `src/lib/celebrations.ts` | 276 | `MarkedDayCategory`, `CalendarEventSource`, `MarkedDayRecord`, `UnifiedCalendarEvent`, `MARKED_DAY_CATEGORIES`, `MARKED_DAY_CATEGORY_META`, `normalizeMarkedDayCategory`, `defaultIconForMarkedCategory` |
| `src/lib/contract-rules.ts` | 186 | `isContractBasedEmployment`, `computeHourlyRate`, `resolveTdsValues`, `resolveEffectiveCompensation` |
| `src/lib/contract-sync.ts` | 245 | `syncEmployeeToContract`, `syncContractToEmployee` |
| `src/lib/csv-utils.ts` | 133 | `parseCsvLine`, `splitCsvRecords`, `parseCsvText`, `escapeCsvCell`, `serializeToCsv`, `downloadCsvFile` |
| `src/lib/datetime-format.ts` | 297 | `DateFormatPattern`, `TimeFormatPattern`, `DEFAULT_DATE_FORMAT`, `DEFAULT_TIME_FORMAT`, `DATE_FORMAT_OPTIONS`, `TIME_FORMAT_OPTIONS`, `normalizeDateFormat`, `normalizeTimeFormat` |
| `src/lib/demo-control.ts` | 451 | `DEMO_OWNER_COOKIE`, `DEMO_OWNER_OAUTH_STATE_COOKIE`, `DEFAULT_DEMO_PAUSED_MESSAGE`, `DemoControlState`, `DemoOwnerSession`, `getAllowedGithubOwners`, `getPrimaryGithubOwner`, `getGithubOAuthConfig` |
| `src/lib/demo-snapshot.ts` | 224 | `DEMO_SNAPSHOT_RELATIVE_PATH`, `SNAPSHOT_TIERS`, `ALL_SNAPSHOT_MODELS`, `DemoSnapshotPayload`, `buildDatabaseSnapshot`, `exportDatabaseSnapshotToFile`, `restoreDatabaseSnapshotIfEmpty` |
| `src/lib/document-file-importer.ts` | 1249 | `ImportedDocumentResult`, `sanitizeRichHtmlBlock`, `splitTopLevelHtmlBlocks`, `importDocumentToHtmlBlocks` |
| `src/lib/document-studio.ts` | 3516 | `HeaderMode`, `FooterMode`, `BannerImageFit`, `BannerImageSpan`, `BannerImageAlign`, `BANNER_FIT_OPTIONS`, `BANNER_SPAN_OPTIONS`, `getBannerImageLayout` |
| `src/lib/email-invite.ts` | 81 | `InviteEmailPayload`, `buildInviteEmailContent`, `trySendInviteEmail` |
| `src/lib/employee-portal-access.ts` | 524 | `EmployeePortalAccessInput`, `AppliedPortalAccessResult`, `RolePortalInfoPayload`, `applyEmployeePortalAccessUpdate`, `buildEmployeeRolePortalInfo` |
| `src/lib/free-leave-policy.ts` | 1138 | `FreeLeaveAccrualMode`, `FreeLeaveCreditTiming`, `FreeLeaveMidYearJoinRule`, `FreeLeaveProbationCondition`, `FreeLeaveCustomConfig`, `EmployeeFreeLeaveOverride`, `PolicyRowLike`, `FreeLeaveMonthlyLedgerItem` |
| `src/lib/holiday-calendar-resolver.ts` | 1152 | `HolidayRolloverSourceItem`, `HolidayRolloverPreviewItem`, `HolidayRolloverCreatePayload`, `HolidayRolloverPlan`, `resolveHolidayDateForYear`, `buildHolidayRolloverPreview` |
| `src/lib/holiday-icons-server.ts` | 78 | `serializeCustomHolidayIconRow`, `loadCustomHolidayIconsFromDb` |
| `src/lib/holiday-icons.ts` | 1522 | `HolidayIconCategory`, `HolidayThemeTokens`, `HolidayThemeKey`, `HolidayArtMode`, `HolidayIconOption`, `CustomHolidayIconRecord`, `HolidayQuickTemplate`, `HolidayTimingMeta` |
| `src/lib/holiday-rollover.ts` | 389 | `AutoRolloverResult`, `invalidateHolidayRolloverCache`, `getAutoSyncHolidayFlag`, `setAutoSyncHolidayFlag`, `ensureAutoYearlyHolidays`, `getYearRolloverPreview`, `executeManualHolidayRollover` |
| `src/lib/hr-seed.ts` | 816 | `ensureHrRecordsSeeded` |
| `src/lib/image-tools.ts` | 224 | `SignImageOptions`, `ProcessedSignImage`, `measureImageSize`, `detectSolidBackground`, `processSignImageDetailed`, `processSignImage` |
| `src/lib/initial-session.ts` | 235 | `getInitialSessionSnapshot` |
| `src/lib/invoice-studio.ts` | 486 | `InvoiceThemePreset`, `InvoiceLineItem`, `InvoiceBankDetails`, `InvoiceStyleConfig`, `InvoiceRecordData`, `DEFAULT_INVOICE_STYLE`, `THEME_PRESETS`, `parseStyleConfig` |
| `src/lib/letterhead-store.ts` | 603 | `LetterheadStoreError`, `loadOrganizationIdentity`, `loadLetterheadTemplates`, `resolveLetterheadByIdOrDefault`, `saveLetterheadTemplate`, `setDefaultLetterheadTemplate`, `duplicateLetterheadTemplate`, `deleteLetterheadTemplate` |
| `src/lib/loan-engine.ts` | 943 | `LoanKind`, `LoanInterestType`, `LoanEmiInputMode`, `LoanPenaltyMode`, `LoanStatus`, `InstallmentCollectionStatus`, `PAYOUT_MODES`, `LoanWorkflowHistoryEntry` |
| `src/lib/loan-letterhead.ts` | 971 | `buildSanctionLetterPreviewPayload`, `signAndSaveSanctionLetterToVault`, `issueLoanLetterToVault` |
| `src/lib/loan-workflow.ts` | 218 | `LoanRebalanceSource`, `persistRebalancedLoanTx`, `syncOverdueActiveLoans` |
| `src/lib/navigation.ts` | 435 | `NavSubItem`, `NavSection`, `SIDEBAR_NAVIGATION` |
| `src/lib/organization-store.ts` | 876 | `ACTIVE_ORG_COOKIE`, `OrganizationData`, `OrganizationStoreError`, `serializeOrganization`, `parseAllowedOrgIds`, `ensureOrganizationsLoaded`, `resolveAccessibleOrganizationsForUser`, `doesUserBelongToOrganizations` |
| `src/lib/payroll.ts` | 739 | `PolicyConfig`, `computeSpanLeaveDays`, `evaluateFreeLeaveConditions`, `detectMonthlyBridgeSandwichDays`, `calculateMonthlyEmployeePayroll`, `amountInWordsINR` |
| `src/lib/payslip-config.ts` | 925 | `LogoPosition`, `LogoSize`, `PayslipLogoSource`, `PayslipTaglineSource`, `SidebarTitleSource`, `FaviconSource`, `HeaderStyle`, `AccentTheme` |
| `src/lib/pdf-esign-stamper.ts` | 794 | `ESignSlotRect`, `ParsedESignMeta`, `serializeESignMeta`, `parseESignMeta`, `stampESignatureIntoPdfDataUrl` |
| `src/lib/pdf-export.ts` | 1441 | `ensurePdfFileName`, `triggerBlobDownload`, `encodeJpegPagesToA4Pdf`, `renderLetterheadElementToPdf`, `downloadLetterheadSheetAsPdf`, `downloadVaultDocumentAsPdf` |
| `src/lib/portal-theme.ts` | 490 | `SidebarThemeStyle`, `PortalCardRadius`, `PortalThemeConfig`, `PortalThemePreset`, `DEFAULT_PORTAL_THEME`, `normalizeHexColor`, `mixHexColors`, `isLightHexColor` |
| `src/lib/prisma.ts` | 521 | `prisma`, `ensureBootstrapped` |
| `src/lib/public-origin.ts` | 105 | `resolvePublicOrigin` |
| `src/lib/rbac.ts` | 1509 | `AccessLevel`, `RoleDataScope`, `ProfileSectionAccess`, `PolicyAccessLevel`, `ModuleAccessMap`, `maxAccessLevel`, `isReadOnlyAccess`, `isAllDataAccess` |
| `src/lib/rent-payroll.ts` | 398 | `RentItemType`, `RentTdsMode`, `PaidByParty`, `RentDocCategory`, `RentPayrollRowItem`, `RentPayrollSummary`, `round2`, `normalizePaidBy` |
| `src/lib/rent-pdf-merger.ts` | 343 | `RentPdfMergeSource`, `dataUrlToBuffer`, `mergeRentDocumentsToPdfBuffer` |
| `src/lib/rent-server.ts` | 133 | `resolveRentRouteContext`, `serializeRentDocumentMeta`, `isOrgScopedMatch` |
| `src/lib/repo-share.ts` | 142 | `DEFAULT_REPO_SHARE_SEED`, `REPO_SHARE_SNAPSHOT_RELATIVE_PATH`, `RepoShareFileEntry`, `RepoShareBundle`, `computeRepoShareKey`, `verifyRepoShareKey`, `loadRepoShareBundle`, `resolveAllowedScreenshotBuffer` |
| `src/lib/server-access.ts` | 189 | `ServerAccessContext`, `getAccessContext`, `resolveScopedEmployeeIds`, `createChangeApprovalRequest` |
| `src/lib/utils.ts` | 336 | `calculateHoursWorked`, `formatHours`, `slugify`, `getDatesBetween`, `parseWorkingDays`, `getDayOfWeek`, `isDeclaredPublicHoliday`, `buildDeclaredHolidaySet` |

---

## 6. UI Components (41 Files in `src/components/`)

| Component File | Lines | Primary Exports |
|---|---:|---|
| `src/components/A4ScaledPreview.tsx` | 160 | `A4_WIDTH_PX`, `A4_HEIGHT_PX`, `A4ScaledPreview` |
| `src/components/AppShell.tsx` | 2631 | `ApprovalNotificationItem`, `WorkspaceUser`, `OrganizationInfo`, `resolveClientEmployeeOrganization`, `WorkspaceSessionContextValue`, `SessionSnapshot`, `primeWorkspaceSessionFromApi`, `useWorkspaceSession` |
| `src/components/BannerImageOptions.tsx` | 228 | `BannerImageOptions` |
| `src/components/BrandTextColorEditor.tsx` | 898 | `normalizePercentages`, `computeTextColorSegments`, `StyledBrandText`, `BrandTextColorEditor` |
| `src/components/CelebrationsCalendarPanel.tsx` | 2266 | `CelebrationsCalendarPanel` |
| `src/components/DateTimeFormatSettingsCard.tsx` | 404 | `DateTimeFormatValue`, `DateTimeFormatSettingsCard` |
| `src/components/DividerStyleEditor.tsx` | 294 | `DividerStyleEditor` |
| `src/components/DocumentLetterheadSheet.tsx` | 1503 | `DocumentLetterheadSheet` |
| `src/components/DocumentStudioConfigPanel.tsx` | 4675 | `DocumentStudioConfigPanel` |
| `src/components/DocumentStudioPanel.tsx` | 1808 | `DocumentStudioPanel` |
| `src/components/DraggableSignAsset.tsx` | 321 | `DraggableSignAsset` |
| `src/components/Employee360ProfileModal.tsx` | 1112 | `RoleSummaryItem`, `ProfileModalEmployee`, `Employee360ProfileModal` |
| `src/components/EmployeeBulkImportExportModal.tsx` | 546 | `EmployeeBulkImportExportModal` |
| `src/components/EmployeeContractsPanel.tsx` | 1213 | `EmployeeContractsPanel` |
| `src/components/EmployeeRoleAccessOverview.tsx` | 248 | `EmployeeRoleAccessOverview` |
| `src/components/ESignModal.tsx` | 635 | `ESignModal` |
| `src/components/HeadingStyleEditor.tsx` | 333 | `HeadingStyleEditor` |
| `src/components/HolidayFestiveIcon.tsx` | 1946 | `notifyHolidayIconsUpdated`, `useHolidayIconCatalog`, `HolidaySvgArt`, `HolidayIconBadge`, `HolidayIconPicker`, `FestiveHolidayCard` |
| `src/components/HolidaySettingsPanel.tsx` | 2308 | `HolidaySettingsPanel` |
| `src/components/HrRecordsManager.tsx` | 1174 | `HrRecordItem`, `HrSubTabConfig`, `HrRecordsManager` |
| `src/components/ImportedHtmlEditor.tsx` | 288 | `ImportedHtmlEditor` |
| `src/components/InfoTooltip.tsx` | 74 | `InfoTooltip` |
| `src/components/InvoiceClientsPanel.tsx` | 912 | `InvoiceClientItem`, `InvoiceClientsPanel` |
| `src/components/InvoiceGeneratorPanel.tsx` | 1791 | `InvoiceGeneratorPanel` |
| `src/components/InvoiceRentPanel.tsx` | 2102 | `RentDocumentItem`, `RentPropertyItem`, `InvoiceRentPanel` |
| `src/components/InvoiceSendMailModal.tsx` | 300 | `InvoiceSendMailModal` |
| `src/components/InvoiceSheetPreview.tsx` | 812 | `InvoiceSheetPreview`, `downloadWorkspaceInvoiceAsPdf` |
| `src/components/InvoiceStyleCustomizer.tsx` | 355 | `InvoiceStyleCustomizer` |
| `src/components/InvoiceTemplatesPanel.tsx` | 1191 | `InvoiceTemplateItem`, `InvoiceTemplatesPanel` |
| `src/components/LeaveExportPanel.tsx` | 518 | `LeaveExportPanel` |
| `src/components/LoansAdvancesPanel.tsx` | 4209 | `LoanEmployeeLite`, `LoanInstallmentItem`, `LoanVaultDocSummary`, `EmployeeLoanItem`, `LoansAdvancesPanel` |
| `src/components/PayslipRenderer.tsx` | 1146 | `PayslipEmployeeData`, `PayslipPayrollData`, `PayslipOrgData`, `PayslipRenderer` |
| `src/components/ProfileAccountSecurityCard.tsx` | 755 | `ProfileAccountSecurityCard` |
| `src/components/RaiseInvoicePanel.tsx` | 1602 | `RaiseInvoicePanel` |
| `src/components/RentPayrollPanel.tsx` | 925 | `RentPayrollPanel` |
| `src/components/RichBodyFormatToolbar.tsx` | 557 | `RichBodyFormatToolbar` |
| `src/components/SectionSubTabs.tsx` | 155 | `useResolvedSubTab`, `SectionSubTabs` |
| `src/components/SignAssetLibrary.tsx` | 520 | `SignAssetLibrary` |
| `src/components/StockVendorsPanel.tsx` | 1343 | `VendorBillItem`, `StockVendorItem`, `StockVendorsPanel` |
| `src/components/WorkspaceRouteSkeleton.tsx` | 144 | `WorkspacePanelSkeleton`, `WorkspaceRouteSkeleton` |
| `src/components/WorkspaceSettingsCenter.tsx` | 4506 | `SettingsTabId`, `WorkspaceSettingsCenter` |

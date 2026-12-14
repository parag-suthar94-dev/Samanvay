"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  Ban,
  Banknote,
  Calendar,
  CheckCircle2,
  Clock3,
  Download,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Landmark,
  Layers,
  Loader2,
  Lock,
  PenTool,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import { useWorkspaceSession } from "@/components/AppShell";
import { canRequestOnRoute, canWriteAllOnRoute } from "@/lib/rbac";
import InfoTooltip from "@/components/InfoTooltip";
import ESignModal from "@/components/ESignModal";
import HrRecordsManager from "@/components/HrRecordsManager";
import {
  computeLoanAmortization,
  computeMissedEmiPenalty,
  formatINR,
  formatMonthLabel,
  normalizeLoanStage,
  normalizeMonthYYYYMM,
  parseWorkflowHistory,
  PAYOUT_MODES,
  type LoanEmiInputMode,
  type LoanInterestType,
  type LoanKind,
  type LoanPenaltyMode,
  type LoanStatus,
} from "@/lib/loan-engine";
import { downloadCsvFile, parseCsvText } from "@/lib/csv-utils";
import { downloadVaultDocumentAsPdf } from "@/lib/pdf-export";

export interface LoanEmployeeLite {
  id: string;
  empCode: string;
  name: string;
  department: string;
  designation: string;
  monthlySalary: number;
}

export interface LoanInstallmentItem {
  id: string;
  loanId: string;
  installmentNo: number;
  month: string;
  dueDate: string | null;
  openingBalance: number;
  scheduledEmi: number;
  principalComponent: number;
  interestComponent: number;
  penaltyAmount?: number;
  closingBalance: number;
  collectionStatus: "PENDING" | "COLLECTED" | "SKIPPED" | "PARTIAL";
  collectedAmount: number;
  collectedDate: string | null;
  paymentMethod: string | null;
  referenceNo: string | null;
  remarks: string | null;
  recordedByName: string | null;
  recordedAt: string | null;
}

export interface LoanVaultDocSummary {
  id: string;
  title: string;
  category: string;
  fileName: string;
  mimeType: string;
  requiresESign: boolean;
  eSignStatus: string;
  eSignLabel: string | null;
  eSignedAt: string | null;
  eSignedByName: string | null;
  eSignedByRole: string | null;
  canESign: boolean;
  createdAt: string;
}

export interface EmployeeLoanItem {
  id: string;
  loanNumber: string;
  kind: LoanKind;
  employeeId: string;
  employee: LoanEmployeeLite;
  title: string;
  purposeNotes: string | null;
  principalAmount: number;
  isInterestFree: boolean;
  interestRateAnnual: number;
  interestType: LoanInterestType;
  emiInputMode: LoanEmiInputMode;
  tenureMonths: number;
  monthlyEmiAmount: number;
  totalInterestAmount: number;
  totalPenaltyAmount?: number;
  totalPayableAmount: number;
  totalCollectedAmount: number;
  remainingBalance: number;
  requestDate: string;
  disbursementDate: string | null;
  emiStartMonth: string;
  disbursementMode: string | null;
  disbursementRef: string | null;
  status: LoanStatus;
  proposedByName?: string | null;
  proposedAt?: string | null;
  employeeDecisionAt?: string | null;
  employeeSignedAt?: string | null;
  disbursedByName?: string | null;
  disbursedAt?: string | null;
  penaltyMode?: LoanPenaltyMode | string;
  penaltyPercent?: number;
  penaltyFixedAmount?: number;
  createdByUserId?: string | null;
  workflowHistoryJson?: string;
  approvedByName: string | null;
  approvedAt: string | null;
  rejectionReason: string | null;
  sanctionLetterAutoIssue: boolean;
  sanctionLetterRequiresESign: boolean;
  sanctionDocumentId: string | null;
  sanctionDocument: LoanVaultDocSummary | null;
  closureLetterAutoIssue: boolean;
  closureLetterRequiresESign: boolean;
  closureDocumentId: string | null;
  closureDocument: LoanVaultDocSummary | null;
  closedAt: string | null;
  closureRemarks: string | null;
  createdByName: string | null;
  createdByRole: string | null;
  createdAt: string;
  installments: LoanInstallmentItem[];
}

interface SanctionPreviewPayload {
  title: string;
  description: string;
  fileName: string;
  mimeType: string;
  fileDataUrl: string;
  acceptanceLabel: string;
}

const LOAN_STATUS_STYLE: Record<string, string> = {
  REQUESTED: "bg-amber-50 text-amber-800 border-amber-200",
  PENDING: "bg-amber-50 text-amber-800 border-amber-200",
  PROPOSED: "bg-violet-50 text-violet-800 border-violet-200",
  AWAITING_ESIGN: "bg-sky-50 text-sky-800 border-sky-200",
  PENDING_DISBURSEMENT: "bg-indigo-50 text-indigo-800 border-indigo-200",
  APPROVED: "bg-indigo-50 text-indigo-800 border-indigo-200",
  ACTIVE: "bg-blue-50 text-blue-800 border-blue-200",
  COMPLETED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  CLOSED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  CLOSED_BY_REQUESTER: "bg-slate-100 text-slate-700 border-slate-300",
  REJECTED: "bg-rose-50 text-rose-800 border-rose-200",
};

const LOAN_STATUS_LABEL: Record<string, string> = {
  REQUESTED: "Requested",
  PENDING: "Requested",
  PROPOSED: "Proposed (Awaiting Decision)",
  AWAITING_ESIGN: "Approved (E-Sign Pending)",
  PENDING_DISBURSEMENT: "Ready for Disbursement",
  APPROVED: "Ready for Disbursement",
  ACTIVE: "Active (Disbursed)",
  COMPLETED: "Completed (NOC Issued)",
  CLOSED: "Completed (NOC Issued)",
  CLOSED_BY_REQUESTER: "Closed by Requester",
  REJECTED: "Rejected",
};

const EMPLOYEE_LOAN_FILTER_LABEL: Record<string, string> = {
  REQUESTED: "In review",
  PROPOSED: "Awaiting my decision",
  AWAITING_ESIGN: "Awaiting my e-sign",
  PENDING_DISBURSEMENT: "Approved \u2013 payout pending",
  ACTIVE: "Active",
  COMPLETED: "Completed",
  CLOSED_BY_REQUESTER: "Closed",
  REJECTED: "Declined",
};

const EMI_STATUS_STYLE: Record<string, string> = {
  PENDING: "bg-slate-100 text-slate-700 border-slate-200",
  COLLECTED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  SKIPPED: "bg-rose-50 text-rose-700 border-rose-200",
  PARTIAL: "bg-blue-50 text-blue-700 border-blue-200",
};

const LOAN_CSV_HEADERS = [
  "EmpCode",
  "EmployeeName",
  "Kind",
  "Title",
  "PrincipalAmount",
  "IsInterestFree",
  "InterestRateAnnual",
  "InterestType",
  "EmiInputMode",
  "TenureMonths",
  "MonthlyEmiAmount",
  "EmiStartMonth",
  "DisbursementDate",
  "DisbursementMode",
  "Status",
  "PurposeNotes",
];

function formatWeekdayAndDate(
  isoDate: string | null | undefined,
  formatDateFn: (val: string | null | undefined, fallback?: string) => string
): string {
  if (!isoDate) return formatDateFn(new Date().toISOString().slice(0, 10));
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return formatDateFn(isoDate);
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const day = d.toLocaleDateString("en-IN", {
    weekday: "short",
    timeZone: "UTC",
  });
  return `${day}, ${formatDateFn(isoDate)}`;
}

function formatPenaltySummaryText(loan: EmployeeLoanItem): string {
  if (loan.isInterestFree) {
    return "0% Interest-Free — No penalty on missed month (schedule shifts forward)";
  }
  const mode = String(loan.penaltyMode || "NONE").toUpperCase();
  const pct = Number(loan.penaltyPercent || 0);
  const fixed = Number(loan.penaltyFixedAmount || 0);
  const calc = computeMissedEmiPenalty({
    isInterestFree: false,
    baseAmount: loan.monthlyEmiAmount,
    penaltyMode: mode,
    penaltyPercent: pct,
    penaltyFixedAmount: fixed,
  });
  if (mode === "PERCENT") {
    return `${pct}% of EMI (${formatINR(calc.percentComponent)}) per unpaid month`;
  }
  if (mode === "FIXED") {
    return `Fixed ${formatINR(fixed)} per unpaid month`;
  }
  if (mode === "LOWER_OF_BOTH") {
    return `Lower of ${pct}% (${formatINR(calc.percentComponent)}) or ${formatINR(
      fixed
    )} = ${formatINR(calc.penaltyAmount)} / unpaid month`;
  }
  return "No extra missed-EMI penalty configured (monthly interest continues)";
}

function VaultDocCard({
  label,
  doc,
  isFullAccess,
  docLoadingId,
  onPreview,
  onDownloadPdf,
  onOpenESign,
  onRegenerate,
  canGenerateFresh,
  generateButtonLabel,
}: {
  label: string;
  doc: LoanVaultDocSummary | null;
  isFullAccess: boolean;
  docLoadingId: string | null;
  onPreview: (docId: string) => void;
  onDownloadPdf: (doc: LoanVaultDocSummary) => void;
  onOpenESign: (doc: LoanVaultDocSummary) => void;
  onRegenerate: (requiresESign: boolean) => void;
  canGenerateFresh: boolean;
  generateButtonLabel: string;
}) {
  const [regenESign, setRegenESign] = useState(false);

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <FileCheck2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span>{label}</span>
          </div>
          {doc ? (
            <div className="text-xs font-bold text-slate-900 mt-1 truncate">
              {doc.title}
            </div>
          ) : (
            <div className="text-xs text-slate-500 mt-1">
              Not yet generated in Employee Document Vault.
            </div>
          )}
        </div>

        {doc && (
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
              doc.eSignStatus === "SIGNED"
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : doc.requiresESign
                ? "bg-amber-50 text-amber-800 border-amber-200"
                : "bg-slate-100 text-slate-700 border-slate-200"
            }`}
          >
            {doc.eSignStatus === "SIGNED"
              ? "E-Signed"
              : doc.requiresESign
              ? "E-Sign Pending"
              : "In Vault (No E-Sign)"}
          </span>
        )}
      </div>

      {doc && doc.eSignStatus === "SIGNED" && doc.eSignedByName && (
        <div className="text-[11px] text-emerald-700 font-medium">
          Signed by <b>{doc.eSignedByName}</b>{" "}
          {doc.eSignedAt
            ? `on ${new Date(doc.eSignedAt).toLocaleDateString("en-IN", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              })}`
            : ""}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        {doc && (
          <>
            <button
              type="button"
              data-ro-keep="true"
              disabled={docLoadingId === doc.id}
              onClick={() => onPreview(doc.id)}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 flex items-center gap-1 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-indigo-600" />
              <span>Preview Letterhead</span>
            </button>

            <button
              type="button"
              data-ro-keep="true"
              disabled={docLoadingId === doc.id}
              onClick={() => onDownloadPdf(doc)}
              className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{docLoadingId === doc.id ? "PDF..." : "Download PDF"}</span>
            </button>

            {doc.canESign && (
              <button
                type="button"
                data-ro-keep="true"
                onClick={() => onOpenESign(doc)}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1 shadow-2xs cursor-pointer"
              >
                <PenTool className="w-3.5 h-3.5" />
                <span>Accept &amp; E-Sign</span>
              </button>
            )}
          </>
        )}

        {isFullAccess && (doc || canGenerateFresh) && (
          <div className="flex items-center gap-1.5 ml-auto">
            <label className="flex items-center gap-1 text-[10px] text-slate-600 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={regenESign}
                onChange={(e) => setRegenESign(e.target.checked)}
                className="rounded border-slate-300"
              />
              With E-Sign
            </label>
            <button
              type="button"
              onClick={() => onRegenerate(regenESign)}
              className="px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-[11px] font-semibold text-indigo-700 flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>{doc ? "Regenerate" : generateButtonLabel}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function LoansAdvancesPanel({
  onChanged,
}: {
  onChanged?: () => void;
}) {
  const {
    user,
    isFullAccess,
    currentRouteAccess,
    organizations: sessionOrgs,
    activeOrganizationId,
    formatDate,
  } = useWorkspaceSession();

  const isAdminOrManager =
    user?.role === "ADMIN" || user?.role === "MANAGER" || isFullAccess;
  const canRequest = isFullAccess || canRequestOnRoute(currentRouteAccess);
  const canManageLoans =
    isFullAccess || (isAdminOrManager && canWriteAllOnRoute(currentRouteAccess));

  const [subTab, setSubTab] = useState<
    "LOAN" | "SALARY_ADVANCE" | "FINE_DEDUCTION"
  >("LOAN");
  const [loans, setLoans] = useState<EmployeeLoanItem[]>([]);
  const [employees, setEmployees] = useState<LoanEmployeeLite[]>([]);
  const [selfEmployee, setSelfEmployee] = useState<LoanEmployeeLite | null>(
    null
  );
  const [letterheadTemplates, setLetterheadTemplates] = useState<
    Array<{
      id: string;
      name: string;
      description: string;
      isDefault: boolean;
      organizationId?: string | null;
      isActiveOrgDefault?: boolean;
    }>
  >([]);
  const formatLetterheadOptionLabel = (lt: {
    id: string;
    name: string;
    isDefault: boolean;
    organizationId?: string | null;
    isActiveOrgDefault?: boolean;
  }) => {
    const taggedOrg = lt.organizationId
      ? sessionOrgs.find((o) => o.id === lt.organizationId)
      : null;
    const scopeLabel = taggedOrg
      ? taggedOrg.brandName || taggedOrg.companyName
      : "Global";
    const isActDef =
      Boolean(lt.isActiveOrgDefault) ||
      (Boolean(activeOrganizationId) &&
        lt.organizationId === activeOrganizationId &&
        lt.isDefault);
    const suffix = isActDef
      ? " ★ Active Org Default"
      : lt.isDefault
      ? " ★ Org Default"
      : " • One-Time";
    return `${lt.name} [${scopeLabel}]${suffix}`;
  };
  const [drawerLetterheadId, setDrawerLetterheadId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  // Modal 1: Non-Admin/Manager Simplified Request Modal (ONLY 5 fields + Submit)
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [requestForm, setRequestForm] = useState({
    kind: "LOAN" as LoanKind,
    employeeId: "",
    title: "",
    principalAmount: "",
    purposeNotes: "",
  });

  // Modal 2: Admin/Manager Full Propose Modal ("NEW" | existing loan)
  const [proposeTarget, setProposeTarget] = useState<
    EmployeeLoanItem | "NEW" | null
  >(null);
  const [showPreviewScheduleInPropose, setShowPreviewScheduleInPropose] =
    useState(true);
  const [proposeForm, setProposeForm] = useState({
    kind: "LOAN" as LoanKind,
    employeeId: "",
    title: "",
    purposeNotes: "",
    principalAmount: "25000",
    isInterestFree: true,
    interestRateAnnual: "12",
    interestType: "REDUCING" as LoanInterestType,
    emiInputMode: "TENURE_MONTHS" as LoanEmiInputMode,
    tenureMonths: "5",
    monthlyEmiAmount: "5000",
    emiStartMonth: normalizeMonthYYYYMM(),
    disbursementMode: PAYOUT_MODES[0] as string,
    penaltyMode: "LOWER_OF_BOTH" as LoanPenaltyMode,
    penaltyPercent: "5",
    penaltyFixedAmount: "500",
    closureLetterRequiresESign: false,
    letterheadId: "",
  });

  // Modal 3: Applicant Read-Only Proposal Review (Approve / Deny)
  const [reviewProposalLoan, setReviewProposalLoan] =
    useState<EmployeeLoanItem | null>(null);
  const [denyReason, setDenyReason] = useState("");
  const [showDenyConfirm, setShowDenyConfirm] = useState(false);

  // Modal 4: Sanction Letter Review & E-Sign Modal
  const [sanctionReview, setSanctionReview] = useState<{
    loan: EmployeeLoanItem;
    preview: SanctionPreviewPayload;
  } | null>(null);

  // Modal 5: Admin/Manager Locked Disbursement Modal
  const [disburseModalLoan, setDisburseModalLoan] =
    useState<EmployeeLoanItem | null>(null);
  const [disburseForm, setDisburseForm] = useState({
    disbursementDate: new Date().toISOString().slice(0, 10),
    disbursementRef: "",
  });

  // Live Schedule / EMI Ledger Drawer State (Visible to ALL roles)
  const [selectedLoanId, setSelectedLoanId] = useState<string | null>(null);
  const [emiActionRowId, setEmiActionRowId] = useState<string | null>(null);
  const [emiActionType, setEmiActionType] = useState<"COLLECT" | "SKIP">(
    "COLLECT"
  );
  const [emiEntry, setEmiEntry] = useState({
    collectedAmount: "",
    collectedDate: new Date().toISOString().slice(0, 10),
    paymentMethod: "Salary Deduction",
    referenceNo: "",
    remarks: "",
    penaltyMode: "NONE" as LoanPenaltyMode,
    penaltyPercent: "0",
    penaltyFixedAmount: "0",
    closureLetterRequiresESign: false,
  });

  // Document Preview & E-Sign Modal State
  const [previewDoc, setPreviewDoc] = useState<{
    id: string;
    title: string;
    fileName: string;
    mimeType: string;
    fileDataUrl: string;
    eSignStatus?: string;
    eSignedByName?: string | null;
    eSignedByRole?: string | null;
    eSignedAt?: string | null;
    eSignLabel?: string | null;
    eSignatureDataUrl?: string | null;
    canESign?: boolean;
  } | null>(null);
  const [docLoadingId, setDocLoadingId] = useState<string | null>(null);
  const [eSignTarget, setESignTarget] = useState<{
    id: string;
    title: string;
    label?: string | null;
    loanIdForSanctionSign?: string;
  } | null>(null);

  const loadLoans = useCallback(async () => {
    setLoading(true);
    try {
      const qs = activeOrganizationId
        ? `?organizationId=${encodeURIComponent(activeOrganizationId)}`
        : "";
      const res = await fetch(`/api/payroll/loans${qs}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setLoans(data.loans || []);
        setEmployees(data.employees || []);
        setSelfEmployee(data.selfEmployee || null);
        setLetterheadTemplates(data.letterheadTemplates || []);
      }
    } finally {
      setLoading(false);
    }
  }, [activeOrganizationId]);

  useEffect(() => {
    loadLoans();
  }, [loadLoans]);

  useEffect(() => {
    setDrawerLetterheadId("");
  }, [selectedLoanId]);

  const selectedLoan = useMemo(
    () => loans.find((l) => l.id === selectedLoanId) || null,
    [loans, selectedLoanId]
  );

  const liveAmortPreview = useMemo(
    () =>
      computeLoanAmortization({
        principalAmount: Number(proposeForm.principalAmount || 0),
        isInterestFree: proposeForm.isInterestFree,
        interestRateAnnual: Number(proposeForm.interestRateAnnual || 0),
        interestType: proposeForm.interestType,
        emiInputMode: proposeForm.emiInputMode,
        tenureMonths: Number(proposeForm.tenureMonths || 1),
        monthlyEmiAmount: Number(proposeForm.monthlyEmiAmount || 0),
        emiStartMonth: proposeForm.emiStartMonth,
      }),
    [proposeForm]
  );

  const livePenaltyPreview = useMemo(
    () =>
      computeMissedEmiPenalty({
        isInterestFree: proposeForm.isInterestFree,
        baseAmount: liveAmortPreview.monthlyEmiAmount,
        penaltyMode: proposeForm.penaltyMode,
        penaltyPercent: Number(proposeForm.penaltyPercent || 0),
        penaltyFixedAmount: Number(proposeForm.penaltyFixedAmount || 0),
      }),
    [proposeForm, liveAmortPreview.monthlyEmiAmount]
  );

  const tabLoans = useMemo(() => {
    if (subTab === "FINE_DEDUCTION") return [];
    const q = search.trim().toLowerCase();
    return loans.filter((l) => {
      if (l.kind !== subTab) return false;
      const st = normalizeLoanStage(l.status);
      if (statusFilter !== "ALL" && st !== statusFilter) return false;
      if (!q) return true;
      return (
        l.loanNumber.toLowerCase().includes(q) ||
        l.title.toLowerCase().includes(q) ||
        l.employee.name.toLowerCase().includes(q) ||
        l.employee.empCode.toLowerCase().includes(q) ||
        l.employee.department.toLowerCase().includes(q)
      );
    });
  }, [loans, subTab, search, statusFilter]);

  const kpiStats = useMemo(() => {
    const scope = loans.filter((l) =>
      subTab === "FINE_DEDUCTION" ? true : l.kind === subTab
    );
    const activeScope = scope.filter((l) => {
      const st = normalizeLoanStage(l.status);
      return (
        st === "ACTIVE" || st === "COMPLETED" || st === "PENDING_DISBURSEMENT"
      );
    });
    const pendingStages = new Set([
      "REQUESTED",
      "PROPOSED",
      "AWAITING_ESIGN",
      "PENDING_DISBURSEMENT",
    ]);
    return {
      totalSanctioned: activeScope.reduce((s, l) => s + l.principalAmount, 0),
      totalCollected: activeScope.reduce(
        (s, l) => s + l.totalCollectedAmount,
        0
      ),
      activeOutstanding: activeScope.reduce(
        (s, l) => s + l.remainingBalance,
        0
      ),
      pendingCount: scope.filter((l) =>
        pendingStages.has(normalizeLoanStage(l.status))
      ).length,
      completedCount: scope.filter(
        (l) => normalizeLoanStage(l.status) === "COMPLETED"
      ).length,
    };
  }, [loans, subTab]);

  function openNewFacilityModal(kind: LoanKind) {
    setNotice(null);
    if (!isAdminOrManager) {
      setRequestForm({
        kind,
        employeeId: selfEmployee?.id || employees[0]?.id || "",
        title: "",
        principalAmount: kind === "SALARY_ADVANCE" ? "15000" : "25000",
        purposeNotes: "",
      });
      setShowRequestModal(true);
      return;
    }

    setProposeTarget("NEW");
    setProposeForm({
      kind,
      employeeId: employees[0]?.id || "",
      title: "",
      purposeNotes: "",
      principalAmount: kind === "SALARY_ADVANCE" ? "15000" : "50000",
      isInterestFree: true,
      interestRateAnnual: "12",
      interestType: "REDUCING",
      emiInputMode: "TENURE_MONTHS",
      tenureMonths: kind === "SALARY_ADVANCE" ? "3" : "6",
      monthlyEmiAmount: "5000",
      emiStartMonth: normalizeMonthYYYYMM(),
      disbursementMode: PAYOUT_MODES[0],
      penaltyMode: "LOWER_OF_BOTH",
      penaltyPercent: "5",
      penaltyFixedAmount: "500",
      closureLetterRequiresESign: false,
      letterheadId: "",
    });
    setShowPreviewScheduleInPropose(true);
  }

  function openProposeModalForLoan(loan: EmployeeLoanItem) {
    setNotice(null);
    setProposeTarget(loan);
    setProposeForm({
      kind: loan.kind,
      employeeId: loan.employeeId,
      title: loan.title,
      purposeNotes: loan.purposeNotes || "",
      principalAmount: String(loan.principalAmount),
      isInterestFree: loan.isInterestFree,
      interestRateAnnual: loan.interestRateAnnual
        ? String(loan.interestRateAnnual)
        : "12",
      interestType: (loan.interestType || "REDUCING") as LoanInterestType,
      emiInputMode: (loan.emiInputMode || "TENURE_MONTHS") as LoanEmiInputMode,
      tenureMonths: String(loan.tenureMonths || 3),
      monthlyEmiAmount: String(loan.monthlyEmiAmount || 5000),
      emiStartMonth: loan.emiStartMonth || normalizeMonthYYYYMM(),
      disbursementMode:
        loan.disbursementMode === PAYOUT_MODES[1]
          ? PAYOUT_MODES[1]
          : PAYOUT_MODES[0],
      penaltyMode: ((loan.penaltyMode as LoanPenaltyMode) ||
        (loan.isInterestFree ? "NONE" : "LOWER_OF_BOTH")) as LoanPenaltyMode,
      penaltyPercent: String(loan.penaltyPercent ?? 5),
      penaltyFixedAmount: String(loan.penaltyFixedAmount ?? 500),
      closureLetterRequiresESign: Boolean(loan.closureLetterRequiresESign),
      letterheadId: "",
    });
    setShowPreviewScheduleInPropose(true);
  }

  async function handleRequestSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/payroll/loans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: requestForm.kind,
          employeeId: requestForm.employeeId || selfEmployee?.id || undefined,
          title: requestForm.title,
          principalAmount: Number(requestForm.principalAmount),
          purposeNotes: requestForm.purposeNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error || "Failed to submit loan request.",
        });
        return;
      }
      setShowRequestModal(false);
      await loadLoans();
      onChanged?.();
      setNotice({
        type: "success",
        text: `Request ${data.loan?.loanNumber || ""} submitted (Status: REQUESTED) to Admin / Manager for proposal.`,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleProposeSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!proposeTarget) return;
    setSaving(true);
    setNotice(null);
    try {
      const payload = {
        action: "PROPOSE",
        kind: proposeForm.kind,
        employeeId: proposeForm.employeeId,
        title: proposeForm.title,
        purposeNotes: proposeForm.purposeNotes,
        principalAmount: Number(proposeForm.principalAmount),
        isInterestFree: proposeForm.isInterestFree,
        interestRateAnnual: proposeForm.isInterestFree
          ? 0
          : Number(proposeForm.interestRateAnnual || 0),
        interestType: proposeForm.interestType,
        emiInputMode: proposeForm.emiInputMode,
        tenureMonths: Number(proposeForm.tenureMonths || 1),
        monthlyEmiAmount: Number(proposeForm.monthlyEmiAmount || 0),
        emiStartMonth: proposeForm.emiStartMonth,
        disbursementMode: proposeForm.disbursementMode,
        penaltyMode: proposeForm.isInterestFree
          ? "NONE"
          : proposeForm.penaltyMode,
        penaltyPercent: proposeForm.isInterestFree
          ? 0
          : Number(proposeForm.penaltyPercent || 0),
        penaltyFixedAmount: proposeForm.isInterestFree
          ? 0
          : Number(proposeForm.penaltyFixedAmount || 0),
        closureLetterRequiresESign: proposeForm.closureLetterRequiresESign,
        letterheadId: proposeForm.letterheadId || undefined,
      };

      const isNew = proposeTarget === "NEW";
      const res = await fetch(
        isNew
          ? "/api/payroll/loans"
          : `/api/payroll/loans/${proposeTarget.id}`,
        {
          method: isNew ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error || "Failed to propose loan terms.",
        });
        return;
      }
      setProposeTarget(null);
      await loadLoans();
      onChanged?.();
      setNotice({
        type: "success",
        text: `Proposed ${data.loan?.loanNumber || "terms"} to ${
          data.loan?.employee?.name || "applicant"
        } (Status: PROPOSED — awaiting applicant Approve or Deny).`,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleApplicantDeny(loan: EmployeeLoanItem) {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/payroll/loans/${loan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REQUESTER_DENY",
          reason: denyReason.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error || "Failed to close proposal.",
        });
        return;
      }
      setReviewProposalLoan(null);
      setShowDenyConfirm(false);
      setDenyReason("");
      await loadLoans();
      onChanged?.();
      setNotice({
        type: "success",
        text: `${loan.loanNumber} denied and marked as CLOSED BY REQUESTER in history.`,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleApplicantApproveToSanctionLetter(loan: EmployeeLoanItem) {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/payroll/loans/${loan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REQUESTER_APPROVE",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error || "Failed to load sanction letter.",
        });
        return;
      }
      setReviewProposalLoan(null);
      await loadLoans();
      onChanged?.();
      if (data.loan && data.sanctionPreview) {
        setSanctionReview({
          loan: data.loan,
          preview: data.sanctionPreview,
        });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDisburseSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!disburseModalLoan) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/payroll/loans/${disburseModalLoan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DISBURSE",
          disbursementDate: disburseForm.disbursementDate,
          disbursementRef: disburseForm.disbursementRef,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error || "Disbursement failed.",
        });
        return;
      }
      const num = disburseModalLoan.loanNumber;
      setDisburseModalLoan(null);
      await loadLoans();
      onChanged?.();
      setNotice({
        type: "success",
        text: `${num} disbursed cleanly! Status is now ACTIVE and live repayment schedule is running.`,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleAdminReject(loan: EmployeeLoanItem) {
    const rejectionReason =
      prompt(`Reason for rejecting ${loan.loanNumber} (${loan.title}):`) ||
      "Declined by management";
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/payroll/loans/${loan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REJECT",
          rejectionReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "error", text: data.error || "Action failed." });
        return;
      }
      await loadLoans();
      onChanged?.();
      setNotice({
        type: "success",
        text: `${loan.loanNumber} marked as REJECTED.`,
      });
    } finally {
      setSaving(false);
    }
  }

  function startEmiRowAction(
    ins: LoanInstallmentItem,
    action: "COLLECT" | "SKIP",
    loan: EmployeeLoanItem
  ) {
    setEmiActionRowId(ins.id);
    setEmiActionType(action);
    setEmiEntry({
      collectedAmount:
        action === "SKIP"
          ? "0"
          : String(
              ins.collectionStatus === "COLLECTED" ||
                ins.collectionStatus === "PARTIAL"
                ? ins.collectedAmount
                : ins.scheduledEmi
            ),
      collectedDate:
        ins.collectedDate || new Date().toISOString().slice(0, 10),
      paymentMethod:
        ins.paymentMethod ||
        (action === "SKIP" ? "Not Paid This Month" : "Salary Deduction"),
      referenceNo: ins.referenceNo || "",
      remarks:
        action === "SKIP"
          ? loan.isInterestFree
            ? "Not paid this month — shifted without interest"
            : "Not paid this month — interest & penalty adjusted"
          : ins.remarks ||
            `EMI #${ins.installmentNo} (${formatMonthLabel(ins.month)})`,
      penaltyMode: ((loan.penaltyMode as LoanPenaltyMode) ||
        (loan.isInterestFree ? "NONE" : "LOWER_OF_BOTH")) as LoanPenaltyMode,
      penaltyPercent: String(loan.penaltyPercent ?? 0),
      penaltyFixedAmount: String(loan.penaltyFixedAmount ?? 0),
      closureLetterRequiresESign: loan.closureLetterRequiresESign,
    });
  }

  async function submitEmiRowAction(
    loan: EmployeeLoanItem,
    ins: LoanInstallmentItem,
    overrideStatus?: "PENDING"
  ) {
    setSaving(true);
    setNotice(null);
    try {
      const enteredAmt = Number(emiEntry.collectedAmount || 0);
      const collectionStatus = overrideStatus
        ? "PENDING"
        : emiActionType === "SKIP"
        ? "SKIPPED"
        : enteredAmt + 0.01 < ins.scheduledEmi && enteredAmt > 0
        ? "PARTIAL"
        : "COLLECTED";

      const res = await fetch(`/api/payroll/loans/${loan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RECORD_EMI",
          installmentId: ins.id,
          month: ins.month,
          collectionStatus,
          collectedAmount:
            collectionStatus === "SKIPPED" || collectionStatus === "PENDING"
              ? 0
              : enteredAmt,
          collectedDate: emiEntry.collectedDate,
          paymentMethod: emiEntry.paymentMethod,
          referenceNo: emiEntry.referenceNo,
          remarks: emiEntry.remarks,
          ...(collectionStatus === "SKIPPED" && !loan.isInterestFree
            ? {
                penaltyMode: emiEntry.penaltyMode,
                penaltyPercent: Number(emiEntry.penaltyPercent || 0),
                penaltyFixedAmount: Number(emiEntry.penaltyFixedAmount || 0),
              }
            : {}),
          closureLetterRequiresESign: emiEntry.closureLetterRequiresESign,
          letterheadId: drawerLetterheadId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error || "Failed to record EMI.",
        });
        return;
      }
      setEmiActionRowId(null);
      await loadLoans();
      onChanged?.();
      setNotice({
        type: "success",
        text: data.autoClosedAndIssuedNoc
          ? `Final EMI collected! ${loan.loanNumber} is now COMPLETED and the Closure & No-Dues Certificate (NOC) has been generated & saved to ${loan.employee.name}'s Document Vault!`
          : collectionStatus === "SKIPPED"
          ? loan.isInterestFree
            ? `Marked ${formatMonthLabel(
                ins.month
              )} as NOT PAID — schedule automatically shifted forward without interest or penalty.`
            : `Marked ${formatMonthLabel(
                ins.month
              )} as NOT PAID — schedule automatically adjusted with bank interest & penalty.`
          : collectionStatus === "PENDING"
          ? `Reset ${formatMonthLabel(ins.month)} back to Pending.`
          : `Recorded EMI collection (${formatINR(
              enteredAmt
            )}) for ${formatMonthLabel(ins.month)}.`,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleForecloseLoan(loan: EmployeeLoanItem) {
    if (
      !confirm(
        `Settle remaining balance (${formatINR(
          loan.remainingBalance
        )}) and mark ${loan.loanNumber} COMPLETED with an automatic Closure & No-Dues Certificate (NOC) in ${loan.employee.name}'s Vault?`
      )
    ) {
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/payroll/loans/${loan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CLOSE_LOAN",
          recordFinalPayment: true,
          closureLetterRequiresESign: loan.closureLetterRequiresESign,
          letterheadId: drawerLetterheadId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "error", text: data.error || "Failed to close loan." });
        return;
      }
      await loadLoans();
      onChanged?.();
      setNotice({
        type: "success",
        text: `${loan.loanNumber} COMPLETED & Closure NOC saved to ${loan.employee.name}'s Document Vault!`,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleIssueLetter(
    loan: EmployeeLoanItem,
    docType: "SANCTION" | "CLOSURE",
    requiresESign: boolean
  ) {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/payroll/loans/${loan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ISSUE_LETTER",
          docType,
          requiresESign,
          letterheadId: drawerLetterheadId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error || "Failed to generate vault letterhead.",
        });
        return;
      }
      await loadLoans();
      setNotice({
        type: "success",
        text: `${
          docType === "CLOSURE" ? "Closure & No-Dues NOC" : "Sanction Letter"
        } generated on Organization Letterhead & saved to ${
          loan.employee.name
        }'s Vault${requiresESign ? " with E-Sign enabled" : ""}.`,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handlePreviewVaultDoc(docId: string) {
    setDocLoadingId(docId);
    try {
      const res = await fetch(`/api/documents/${docId}?mode=view`);
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error || "Unable to open document preview.",
        });
        return;
      }
      setPreviewDoc({
        id: data.id,
        title: data.title,
        fileName: data.fileName,
        mimeType: data.mimeType,
        fileDataUrl: data.fileDataUrl,
        eSignStatus: data.eSignStatus,
        eSignedByName: data.eSignedByName,
        eSignedByRole: data.eSignedByRole,
        eSignedAt: data.eSignedAt,
        eSignLabel: data.eSignLabel,
        eSignatureDataUrl: data.eSignatureDataUrl,
        canESign: data.canESign,
      });
    } finally {
      setDocLoadingId(null);
    }
  }

  async function handleDownloadVaultPdf(doc: LoanVaultDocSummary) {
    setDocLoadingId(doc.id);
    try {
      const res = await fetch(`/api/documents/${doc.id}?mode=download`);
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error || "Download failed.",
        });
        return;
      }
      await downloadVaultDocumentAsPdf({
        title: data.title,
        fileName: data.fileName,
        mimeType: data.mimeType,
        fileDataUrl: data.fileDataUrl,
        eSignStatus: data.eSignStatus,
        eSignLabel: data.eSignLabel,
        eSignedByName: data.eSignedByName,
        eSignedByRole: data.eSignedByRole,
        eSignedAt: data.eSignedAt,
        eSignatureDataUrl: data.eSignatureDataUrl,
      });
    } finally {
      setDocLoadingId(null);
    }
  }

  async function handleDeleteLoan(loan: EmployeeLoanItem) {
    if (!confirm(`Delete ${loan.loanNumber} (${loan.title})?`)) return;
    const res = await fetch(`/api/payroll/loans/${loan.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      if (selectedLoanId === loan.id) setSelectedLoanId(null);
      await loadLoans();
      onChanged?.();
    }
  }

  function handleDownloadSampleCsv() {
    const sampleEmp = employees[0];
    const empCode = sampleEmp?.empCode || "EMP001";
    const empName = sampleEmp?.name || "Sample Employee";
    const curMonth = normalizeMonthYYYYMM();
    const today = new Date().toISOString().slice(0, 10);
    downloadCsvFile("sample-loans-advances.csv", LOAN_CSV_HEADERS, [
      [
        empCode,
        empName,
        "LOAN",
        "Medical Emergency Loan",
        50000,
        "false",
        12,
        "REDUCING",
        "TENURE_MONTHS",
        6,
        "",
        curMonth,
        today,
        PAYOUT_MODES[0],
        "ACTIVE",
        "Auto-sanction letterhead with reducing balance schedule",
      ],
      [
        empCode,
        empName,
        "SALARY_ADVANCE",
        "Mid-Month Festival Advance",
        15000,
        "true",
        0,
        "FLAT",
        "EMI_AMOUNT",
        "",
        5000,
        curMonth,
        today,
        PAYOUT_MODES[1],
        "ACTIVE",
        "Interest-free salary advance recovered @ 5000/month",
      ],
    ]);
  }

  function handleExportCsv() {
    downloadCsvFile(
      `loans-advances-${subTab.toLowerCase()}.csv`,
      [
        "LoanNumber",
        ...LOAN_CSV_HEADERS,
        "TotalInterest",
        "TotalPenalty",
        "TotalPayable",
        "TotalCollected",
        "RemainingBalance",
      ],
      tabLoans.map((l) => [
        l.loanNumber,
        l.employee.empCode,
        l.employee.name,
        l.kind,
        l.title,
        l.principalAmount,
        l.isInterestFree ? "true" : "false",
        l.interestRateAnnual,
        l.interestType,
        l.emiInputMode,
        l.tenureMonths,
        l.monthlyEmiAmount,
        l.emiStartMonth,
        l.disbursementDate || "",
        l.disbursementMode || "",
        l.status,
        l.purposeNotes || "",
        l.totalInterestAmount,
        l.totalPenaltyAmount || 0,
        l.totalPayableAmount,
        l.totalCollectedAmount,
        l.remainingBalance,
      ])
    );
  }

  async function handleImportCsv(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const text = await file.text();
    const parsed = parseCsvText(text);
    if (parsed.rows.length === 0) {
      setNotice({
        type: "error",
        text: "No data rows found in the uploaded CSV file.",
      });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/payroll/loans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: parsed.rows }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "error", text: data.error || "CSV import failed." });
        return;
      }
      await loadLoans();
      onChanged?.();
      setNotice({
        type: "success",
        text: `Imported ${data.createdCount} loan/advance record(s).`,
      });
    } finally {
      setSaving(false);
    }
  }

  const hasPortal = typeof document !== "undefined";

  return (
    <div className="space-y-5">
      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2 bg-white p-1.5 rounded-2xl border border-slate-200/80 shadow-2xs">
          {[
            { id: "LOAN" as const, label: "Loans & EMI Ledger" },
            { id: "SALARY_ADVANCE" as const, label: "Salary Advances" },
            { id: "FINE_DEDUCTION" as const, label: "Fines & Recovery" },
          ].map((tab) => {
            const count =
              tab.id === "FINE_DEDUCTION"
                ? null
                : loans.filter((l) => l.kind === tab.id).length;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-ro-keep="true"
                onClick={() => setSubTab(tab.id)}
                className={`h-8 px-3.5 rounded-xl text-xs font-semibold transition inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <span>{tab.label}</span>
                {count !== null && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {subTab === "FINE_DEDUCTION" ? (
        <HrRecordsManager
          moduleName="PAYROLL"
          category="FINE_DEDUCTION"
          heading="Asset Damage Fines & Recoveries"
          description="Record lost ID card fees, asset damage recoveries or disciplinary fines"
          employeeDescription="Fines or recoveries recorded against you and their status"
          addButtonLabel="Record Fine / Recovery"
          titleLabel="Fine / Recovery Reason"
          subtitleLabel="Incident / Asset Reference"
          amountLabel="Deduction Amount (₹)"
          amountPrefix="₹"
          dateLabel="Effective Date"
          statusOptions={["ACTIVE", "DEDUCTED", "CLOSED"]}
          defaultStatus="ACTIVE"
          enableApproveReject={false}
          allowRequest={false}
          onChanged={onChanged}
        />
      ) : (
        <>
          {notice && (
            <div
              className={`rounded-2xl border px-4 py-3 text-xs sm:text-sm flex items-center justify-between gap-3 ${
                notice.type === "error"
                  ? "bg-rose-50 border-rose-200 text-rose-900"
                  : "bg-emerald-50 border-emerald-200 text-emerald-900"
              }`}
            >
              <div className="flex items-center gap-2 font-medium">
                {notice.type === "error" ? (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                )}
                <span>{notice.text}</span>
              </div>
              <button
                type="button"
                data-ro-keep="true"
                onClick={() => setNotice(null)}
                className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs">
              <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                <span>Total Sanctioned</span>
                <InfoTooltip content="Total principal sanctioned across approved, active & completed facilities." />
              </div>
              <div className="text-xl font-bold text-slate-900 mt-1">
                {formatINR(kpiStats.totalSanctioned)}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs">
              <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                <span>EMI Collected</span>
                <InfoTooltip content="Sum of manually and auto-recovered monthly EMIs." />
              </div>
              <div className="text-xl font-bold text-emerald-700 mt-1">
                {formatINR(kpiStats.totalCollected)}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs">
              <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                <span>Outstanding Balance</span>
                <InfoTooltip content="Remaining repayable balance across active and pending-disbursement loans." />
              </div>
              <div className="text-xl font-bold text-indigo-700 mt-1">
                {formatINR(kpiStats.activeOutstanding)}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs">
              <div className="text-[11px] font-semibold text-slate-500">
                Pending Action
              </div>
              <div className="text-xl font-bold text-amber-600 mt-1">
                {kpiStats.pendingCount}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs">
              <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                <span>Completed (NOC)</span>
                <InfoTooltip content="Completed loans/advances with Loan Closure & No-Dues Certificates in Vault." />
              </div>
              <div className="text-xl font-bold text-emerald-600 mt-1">
                {kpiStats.completedCount}
              </div>
            </div>
          </div>

          {/* Main Card */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Landmark className="w-4.5 h-4.5 text-indigo-600" />
                  <h2 className="text-base font-bold text-slate-900">
                    {subTab === "SALARY_ADVANCE"
                      ? "Employee Salary Advances & Recovery Ledger"
                      : "Employee Loans, Sanction Workflow & Live Repayment Ledger"}
                  </h2>
                  <InfoTooltip content="End-to-end Request → Propose → Approve & E-Sign Sanction Letter (Vault) → Disbursement → Live Repayment Schedule (auto-adjusting unpaid months & penalties) → Completed Closure NOC (Vault)." />
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Multi-stage request approval, e-signed sanction letters, live bank-style repayment schedule adjustment across all roles, and automatic Closure NOC
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {canManageLoans && (
                  <>
                    <button
                      type="button"
                      data-ro-keep="true"
                      onClick={handleDownloadSampleCsv}
                      className="h-9 px-3 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-xs font-semibold text-indigo-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                      <span>Sample CSV</span>
                    </button>
                    <input
                      ref={csvInputRef}
                      type="file"
                      accept=".csv"
                      onChange={handleImportCsv}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => csvInputRef.current?.click()}
                      className="h-9 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 shrink-0" />
                      <span>Import CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      className="h-9 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>Export CSV</span>
                    </button>
                  </>
                )}

                {canRequest && (
                  <button
                    type="button"
                    data-ro-keep="true"
                    data-testid="request-or-propose-btn"
                    onClick={() => openNewFacilityModal(subTab)}
                    className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-2xs cursor-pointer"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>
                      {isAdminOrManager
                        ? subTab === "SALARY_ADVANCE"
                          ? "Propose Salary Advance"
                          : "Propose Employee Loan"
                        : subTab === "SALARY_ADVANCE"
                        ? "Request Salary Advance"
                        : "Request Employee Loan"}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Filter Bar */}
            <div className="px-5 py-3 bg-slate-50/60 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search loan ref, employee, department or purpose..."
                  className="w-full h-8 pl-9 pr-3 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  "ALL",
                  "REQUESTED",
                  "PROPOSED",
                  "AWAITING_ESIGN",
                  "PENDING_DISBURSEMENT",
                  "ACTIVE",
                  "COMPLETED",
                  "CLOSED_BY_REQUESTER",
                  "REJECTED",
                ].map((st) => (
                  <button
                    key={st}
                    type="button"
                    data-ro-keep="true"
                    onClick={() => setStatusFilter(st)}
                    className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold transition inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer ${
                      statusFilter === st
                        ? "bg-slate-900 text-white"
                        : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {st === "ALL"
                      ? "All"
                      : (!canManageLoans && EMPLOYEE_LOAN_FILTER_LABEL[st]) ||
                        LOAN_STATUS_LABEL[st] ||
                        st}
                  </button>
                ))}
              </div>
            </div>

            {/* List */}
            {loading ? (
              <div className="p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                <span>Loading loan accounts &amp; live repayment schedules...</span>
              </div>
            ) : tabLoans.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Banknote className="w-8 h-8 text-slate-300 mx-auto" />
                <div className="text-sm font-semibold text-slate-700">
                  No {subTab === "SALARY_ADVANCE" ? "Salary Advances" : "Loans"}{" "}
                  found
                </div>
                <p className="text-xs text-slate-500">
                  {canRequest
                    ? "Submit or propose a facility to start the approval, sanction e-sign & repayment workflow."
                    : "Records matching your filter will appear here."}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {tabLoans.map((loan) => {
                  const stage = normalizeLoanStage(loan.status);
                  const isApplicant = Boolean(
                    (selfEmployee && loan.employeeId === selfEmployee.id) ||
                      (user?.id && loan.createdByUserId === user.id)
                  );
                  const pct =
                    loan.totalPayableAmount > 0
                      ? Math.min(
                          100,
                          Math.round(
                            (loan.totalCollectedAmount /
                              loan.totalPayableAmount) *
                              100
                          )
                        )
                      : 0;
                  const paidMonths = loan.installments.filter(
                    (i) =>
                      i.collectionStatus === "COLLECTED" ||
                      i.collectionStatus === "PARTIAL"
                  ).length;
                  const skippedMonths = loan.installments.filter(
                    (i) => i.collectionStatus === "SKIPPED"
                  ).length;

                  return (
                    <div
                      key={loan.id}
                      data-testid={`loan-card-${loan.loanNumber}`}
                      className="p-5 hover:bg-slate-50/70 transition flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                            {loan.loanNumber}
                          </span>
                          <span
                            data-testid={`loan-status-badge-${loan.id}`}
                            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                              LOAN_STATUS_STYLE[stage] ||
                              LOAN_STATUS_STYLE.REQUESTED
                            }`}
                          >
                            {LOAN_STATUS_LABEL[stage] || stage}
                          </span>
                          {stage !== "REQUESTED" && (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                              {loan.isInterestFree
                                ? "Interest-Free (0%)"
                                : `${loan.interestRateAnnual}% p.a. (${loan.interestType})`}
                            </span>
                          )}
                          {loan.disbursementMode && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                              Payout: {loan.disbursementMode}
                            </span>
                          )}
                          {loan.sanctionDocument && (
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                loan.sanctionDocument.eSignStatus === "SIGNED"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : "bg-amber-50 text-amber-800 border-amber-200"
                              }`}
                            >
                              {loan.sanctionDocument.eSignStatus === "SIGNED"
                                ? "✓ Sanction E-Signed (Vault)"
                                : "Sanction Letter Pending"}
                            </span>
                          )}
                          {loan.closureDocument && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-teal-50 text-teal-800 border-teal-200">
                              ✓ Closure NOC Issued (Vault)
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-baseline gap-2">
                          <h3 className="text-sm sm:text-base font-bold text-slate-900">
                            {loan.title}
                          </h3>
                          <span className="text-xs text-slate-500">
                            — <b>{loan.employee.name}</b> ({loan.employee.empCode}{" "}
                            • {loan.employee.department})
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                          <span>
                            Request Date:{" "}
                            <b>{formatWeekdayAndDate(loan.requestDate, formatDate)}</b>
                          </span>
                          <span>
                            Asking / Principal:{" "}
                            <b>{formatINR(loan.principalAmount)}</b>
                          </span>
                          {stage !== "REQUESTED" && (
                            <>
                              <span>
                                Total Payable:{" "}
                                <b>{formatINR(loan.totalPayableAmount)}</b>
                              </span>
                              <span>
                                EMI:{" "}
                                <b className="text-indigo-700">
                                  {formatINR(loan.monthlyEmiAmount)}/mo
                                </b>{" "}
                                ({loan.tenureMonths} mos • Starts{" "}
                                {formatMonthLabel(loan.emiStartMonth)})
                              </span>
                            </>
                          )}
                          {(loan.totalPenaltyAmount || 0) > 0 && (
                            <span className="text-rose-700 font-semibold">
                              Penalty: {formatINR(loan.totalPenaltyAmount || 0)}
                            </span>
                          )}
                          {loan.disbursementDate && (
                            <span>
                              Disbursed:{" "}
                              <b>{formatDate(loan.disbursementDate)}</b>
                              {loan.disbursementRef
                                ? ` (UTR: ${loan.disbursementRef})`
                                : ""}
                            </span>
                          )}
                        </div>

                        {stage === "CLOSED_BY_REQUESTER" && loan.rejectionReason && (
                          <div className="text-xs font-medium text-slate-600">
                            History note: <b>{loan.rejectionReason}</b>
                          </div>
                        )}

                        {/* Repayment Progress Bar for active/completed */}
                        {(stage === "ACTIVE" || stage === "COMPLETED") && (
                          <div className="pt-1 max-w-xl">
                            <div className="flex items-center justify-between text-[11px] mb-1">
                              <span className="text-slate-600">
                                Paid{" "}
                                <b className="text-emerald-700">
                                  {formatINR(loan.totalCollectedAmount)}
                                </b>{" "}
                                • Balance{" "}
                                <b className="text-slate-900">
                                  {formatINR(loan.remainingBalance)}
                                </b>
                              </span>
                              <span className="font-semibold text-slate-700">
                                {paidMonths}/{loan.installments.length} EMIs paid
                                {skippedMonths > 0
                                  ? ` (${skippedMonths} skipped)`
                                  : ""}{" "}
                                • {pct}%
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                              <div
                                className="h-full bg-emerald-500 transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Stage-Driven Row Actions */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {/* Stage 1/2: Admin / Manager can configure & Propose */}
                        {canManageLoans &&
                          (stage === "REQUESTED" || stage === "PROPOSED") && (
                            <>
                              <button
                                type="button"
                                data-testid={`review-propose-${loan.id}`}
                                disabled={saving}
                                onClick={() => openProposeModalForLoan(loan)}
                                className="h-8 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              >
                                <Send className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {stage === "PROPOSED"
                                    ? "Edit & Re-Propose"
                                    : "Review & Propose"}
                                </span>
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleAdminReject(loan)}
                                className="h-8 px-3 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>Reject</span>
                              </button>
                            </>
                          )}

                        {/* Stage 2/3: Applicant (or full-access test borrower) can review PROPOSED terms -> Approve / Deny */}
                        {(isApplicant || canManageLoans) &&
                          stage === "PROPOSED" && (
                            <button
                              type="button"
                              data-ro-keep="true"
                              data-testid={`review-proposal-${loan.id}`}
                              disabled={saving}
                              onClick={() => {
                                setShowDenyConfirm(false);
                                setDenyReason("");
                                setReviewProposalLoan(loan);
                              }}
                              className="h-8 px-3 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer shadow-2xs"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Review Proposal (Approve / Deny)</span>
                            </button>
                          )}

                        {/* Stage 3b: Applicant approved but has not finished e-signing Sanction Letter */}
                        {(isApplicant || canManageLoans) &&
                          stage === "AWAITING_ESIGN" && (
                            <button
                              type="button"
                              data-ro-keep="true"
                              data-testid={`continue-esign-${loan.id}`}
                              disabled={saving}
                              onClick={() =>
                                handleApplicantApproveToSanctionLetter(loan)
                              }
                              className="h-8 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer shadow-2xs"
                            >
                              <PenTool className="w-3.5 h-3.5 shrink-0" />
                              <span>Open Sanction Letter &amp; E-Sign</span>
                            </button>
                          )}

                        {/* Stage 4: Admin / Manager Disbursement button after E-Sign */}
                        {canManageLoans && stage === "PENDING_DISBURSEMENT" && (
                          <button
                            type="button"
                            data-testid={`open-disburse-${loan.id}`}
                            disabled={saving}
                            onClick={() => {
                              setDisburseForm({
                                disbursementDate: new Date()
                                  .toISOString()
                                  .slice(0, 10),
                                disbursementRef: loan.disbursementRef || "",
                              });
                              setDisburseModalLoan(loan);
                            }}
                            className="h-8 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shadow-xs"
                          >
                            <Banknote className="w-3.5 h-3.5 shrink-0" />
                            <span>Disbursement</span>
                          </button>
                        )}

                        <button
                          type="button"
                          data-ro-keep="true"
                          data-testid={`open-schedule-${loan.id}`}
                          onClick={() => {
                            setEmiActionRowId(null);
                            setSelectedLoanId(loan.id);
                          }}
                          className="h-8 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Calendar className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {canManageLoans
                              ? "Live Schedule, EMI & Docs"
                              : "Live Repayment Schedule & Docs"}
                          </span>
                        </button>

                        {canManageLoans && (
                          <button
                            type="button"
                            onClick={() => handleDeleteLoan(loan)}
                            title="Delete Loan Record"
                            className="h-8 w-8 rounded-xl border border-slate-200 hover:bg-rose-50 hover:border-rose-200 text-slate-400 hover:text-rose-600 inline-flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* MODAL 1: SIMPLIFIED REQUEST MODAL FOR NON-ADMIN/MANAGER ROLES */}
      {hasPortal &&
        showRequestModal &&
        createPortal(
          <div
            data-ro-keep="true"
            data-testid="requester-loan-modal"
            className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              role="dialog"
              aria-modal="true"
              className="opspulse-modal-pop bg-white rounded-3xl border border-slate-200 max-w-xl w-full shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            >
              <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Request{" "}
                    {requestForm.kind === "SALARY_ADVANCE"
                      ? "Salary Advance"
                      : "Employee Loan"}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Submit your loan details for Admin / Manager review &amp;
                    repayment term proposal.
                  </p>
                </div>
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={() => setShowRequestModal(false)}
                  className="p-1.5 rounded-xl hover:bg-slate-200 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form
                onSubmit={handleRequestSubmit}
                data-ro-keep="true"
                className="p-6 space-y-4 overflow-y-auto"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Facility Type
                  </label>
                  <select
                    data-ro-keep="true"
                    data-testid="loan-req-kind"
                    value={requestForm.kind}
                    onChange={(e) =>
                      setRequestForm((p) => ({
                        ...p,
                        kind: e.target.value as LoanKind,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="LOAN">Employee Loan</option>
                    <option value="SALARY_ADVANCE">Salary Advance</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Applicant Employee
                  </label>
                  {selfEmployee ? (
                    <input
                      readOnly
                      data-ro-keep="true"
                      data-testid="loan-req-applicant"
                      value={`${selfEmployee.name} (${selfEmployee.empCode} • ${selfEmployee.department})`}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-slate-50 text-slate-700"
                    />
                  ) : employees.length > 0 ? (
                    <select
                      required
                      data-ro-keep="true"
                      data-testid="loan-req-applicant"
                      value={requestForm.employeeId}
                      onChange={(e) =>
                        setRequestForm((p) => ({
                          ...p,
                          employeeId: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                    >
                      <option value="">-- Select Employee --</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.name} ({emp.empCode} • {emp.department})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      readOnly
                      data-ro-keep="true"
                      data-testid="loan-req-applicant"
                      value={user?.name || "My Profile"}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-slate-50 text-slate-700"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Loan Title / Purpose *
                  </label>
                  <input
                    required
                    data-ro-keep="true"
                    data-testid="loan-req-title"
                    value={requestForm.title}
                    onChange={(e) =>
                      setRequestForm((p) => ({ ...p, title: e.target.value }))
                    }
                    placeholder="e.g. Medical Emergency Loan, Two-Wheeler Loan"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Principal Amount (₹) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    required
                    data-ro-keep="true"
                    data-testid="loan-req-principal"
                    value={requestForm.principalAmount}
                    onChange={(e) =>
                      setRequestForm((p) => ({
                        ...p,
                        principalAmount: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Remarks
                  </label>
                  <textarea
                    rows={5}
                    data-ro-keep="true"
                    data-testid="loan-req-remarks"
                    value={requestForm.purposeNotes}
                    onChange={(e) =>
                      setRequestForm((p) => ({
                        ...p,
                        purposeNotes: e.target.value,
                      }))
                    }
                    placeholder="Provide complete details, background, and preferred repayment context (supports 2 or more paragraphs)..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm resize-y"
                  />
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() => setShowRequestModal(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    data-ro-keep="true"
                    data-testid="loan-req-submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    {saving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>Submit</span>
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* MODAL 2: ADMIN / MANAGER FULL PROPOSE MODAL */}
      {hasPortal &&
        proposeTarget &&
        isAdminOrManager &&
        createPortal(
          <div
            data-testid="admin-propose-modal"
            className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              role="dialog"
              aria-modal="true"
              className="opspulse-modal-pop bg-white rounded-3xl border border-slate-200 max-w-4xl w-full shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            >
              <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">
                      {proposeTarget === "NEW"
                        ? `Propose New ${
                            proposeForm.kind === "SALARY_ADVANCE"
                              ? "Salary Advance"
                              : "Employee Loan"
                          }`
                        : `Review & Propose Terms — ${proposeTarget.loanNumber}`}
                    </h3>
                    <span
                      data-testid="loan-propose-stage-badge"
                      className="px-2.5 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10px] font-bold uppercase"
                    >
                      Auto Status:{" "}
                      {proposeTarget === "NEW"
                        ? "PROPOSED"
                        : `${normalizeLoanStage(proposeTarget.status)} → PROPOSED`}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    All terms, Interest/EMI schedule, Missed-EMI penalty &amp; Preferred Payout Mode are editable except Request Date.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setProposeTarget(null)}
                  className="p-1.5 rounded-xl hover:bg-slate-200 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form
                onSubmit={handleProposeSubmit}
                className="p-6 space-y-5 overflow-y-auto"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Facility Type
                    </label>
                    <select
                      data-testid="loan-propose-kind"
                      value={proposeForm.kind}
                      onChange={(e) =>
                        setProposeForm((p) => ({
                          ...p,
                          kind: e.target.value as LoanKind,
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                    >
                      <option value="LOAN">Employee Loan (EMI Schedule)</option>
                      <option value="SALARY_ADVANCE">Salary Advance</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Applicant Employee *
                    </label>
                    <select
                      required
                      data-testid="loan-propose-applicant"
                      value={proposeForm.employeeId}
                      onChange={(e) =>
                        setProposeForm((p) => ({
                          ...p,
                          employeeId: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                    >
                      <option value="">-- Select Employee --</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.name} ({emp.empCode} • {emp.department})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                      <Lock className="w-3 h-3 text-slate-400" />
                      <span>Request Date (Auto &amp; Locked)</span>
                    </label>
                    <input
                      readOnly
                      data-testid="loan-propose-request-date"
                      value={formatWeekdayAndDate(
                        proposeTarget === "NEW"
                          ? new Date().toISOString().slice(0, 10)
                          : proposeTarget.requestDate,
                        formatDate
                      )}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-slate-100 text-slate-600 font-medium cursor-not-allowed"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Loan Title / Purpose *
                    </label>
                    <input
                      required
                      data-testid="loan-propose-title"
                      value={proposeForm.title}
                      onChange={(e) =>
                        setProposeForm((p) => ({ ...p, title: e.target.value }))
                      }
                      placeholder="e.g. Medical Emergency Loan"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Principal Amount (₹) *
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="any"
                      required
                      data-testid="loan-propose-principal"
                      value={proposeForm.principalAmount}
                      onChange={(e) =>
                        setProposeForm((p) => ({
                          ...p,
                          principalAmount: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Remarks / Detailed Purpose &amp; Terms Note
                  </label>
                  <textarea
                    rows={4}
                    data-testid="loan-propose-remarks"
                    value={proposeForm.purposeNotes}
                    onChange={(e) =>
                      setProposeForm((p) => ({
                        ...p,
                        purposeNotes: e.target.value,
                      }))
                    }
                    placeholder="Detailed request notes & sanction remarks..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm resize-y"
                  />
                </div>

                {/* Interest & EMI Schedule Configuration */}
                <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                      <span>Interest &amp; EMI Schedule Configuration</span>
                      <InfoTooltip content="Set 0% Interest-Free or % p.a., and configure EMI tenure / amount. Live schedule previews below." />
                    </div>

                    <div className="inline-flex rounded-xl border border-indigo-200 bg-white p-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          setProposeForm((p) => ({
                            ...p,
                            isInterestFree: true,
                          }))
                        }
                        className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                          proposeForm.isInterestFree
                            ? "bg-indigo-600 text-white"
                            : "text-slate-600"
                        }`}
                      >
                        Interest-Free (0%)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setProposeForm((p) => ({
                            ...p,
                            isInterestFree: false,
                          }))
                        }
                        className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                          !proposeForm.isInterestFree
                            ? "bg-indigo-600 text-white"
                            : "text-slate-600"
                        }`}
                      >
                        Interest % p.a.
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {!proposeForm.isInterestFree && (
                      <>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Interest Rate (% Annual)
                          </label>
                          <input
                            type="number"
                            min="0.1"
                            max="60"
                            step="0.1"
                            data-testid="loan-propose-rate"
                            value={proposeForm.interestRateAnnual}
                            onChange={(e) =>
                              setProposeForm((p) => ({
                                ...p,
                                interestRateAnnual: e.target.value,
                              }))
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Interest Method
                          </label>
                          <select
                            data-testid="loan-propose-interest-type"
                            value={proposeForm.interestType}
                            onChange={(e) =>
                              setProposeForm((p) => ({
                                ...p,
                                interestType: e.target.value as LoanInterestType,
                              }))
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                          >
                            <option value="REDUCING">
                              Reducing Balance (Bank Std)
                            </option>
                            <option value="FLAT">Flat Interest Rate</option>
                          </select>
                        </div>
                      </>
                    )}

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        EMI Calculation By
                      </label>
                      <select
                        value={proposeForm.emiInputMode}
                        onChange={(e) =>
                          setProposeForm((p) => ({
                            ...p,
                            emiInputMode: e.target.value as LoanEmiInputMode,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                      >
                        <option value="TENURE_MONTHS">EMI Month Count</option>
                        <option value="EMI_AMOUNT">
                          Monthly EMI Amount (₹)
                        </option>
                      </select>
                    </div>

                    {proposeForm.emiInputMode === "TENURE_MONTHS" ? (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          EMI Month Count *
                        </label>
                        <input
                          type="number"
                          min="1"
                          max="240"
                          data-testid="loan-propose-tenure"
                          value={proposeForm.tenureMonths}
                          onChange={(e) =>
                            setProposeForm((p) => ({
                              ...p,
                              tenureMonths: e.target.value,
                            }))
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold"
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Monthly EMI Amount (₹) *
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="any"
                          value={proposeForm.monthlyEmiAmount}
                          onChange={(e) =>
                            setProposeForm((p) => ({
                              ...p,
                              monthlyEmiAmount: e.target.value,
                            }))
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        EMI Start Month *
                      </label>
                      <input
                        type="month"
                        value={proposeForm.emiStartMonth}
                        onChange={(e) =>
                          setProposeForm((p) => ({
                            ...p,
                            emiStartMonth: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                      />
                    </div>
                  </div>

                  {/* Missed-EMI Penalty Configuration (for Interest-Bearing Loans) */}
                  {!proposeForm.isInterestFree && (
                    <div className="rounded-xl border border-amber-200/90 bg-amber-50/60 p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-900">
                          Missed / Unpaid EMI Penalty Rules (Bank-Style)
                        </span>
                        <span className="text-[11px] font-semibold text-amber-800">
                          Applied per unpaid month:{" "}
                          <b>{formatINR(livePenaltyPreview.penaltyAmount)}</b>
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Penalty Rule
                          </label>
                          <select
                            data-testid="loan-propose-penalty-mode"
                            value={proposeForm.penaltyMode}
                            onChange={(e) =>
                              setProposeForm((p) => ({
                                ...p,
                                penaltyMode: e.target.value as LoanPenaltyMode,
                              }))
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                          >
                            <option value="LOWER_OF_BOTH">
                              Whichever is Lower (% or ₹ Amount)
                            </option>
                            <option value="PERCENT">By Percentage (%)</option>
                            <option value="FIXED">By Fixed Amount (₹)</option>
                            <option value="NONE">
                              No Penalty (Interest Accrual Only)
                            </option>
                          </select>
                        </div>

                        {(proposeForm.penaltyMode === "PERCENT" ||
                          proposeForm.penaltyMode === "LOWER_OF_BOTH") && (
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                              Penalty Percentage (% of EMI)
                            </label>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.1"
                              data-testid="loan-propose-penalty-percent"
                              value={proposeForm.penaltyPercent}
                              onChange={(e) =>
                                setProposeForm((p) => ({
                                  ...p,
                                  penaltyPercent: e.target.value,
                                }))
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                            />
                          </div>
                        )}

                        {(proposeForm.penaltyMode === "FIXED" ||
                          proposeForm.penaltyMode === "LOWER_OF_BOTH") && (
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                              Fixed Penalty Amount (₹)
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              data-testid="loan-propose-penalty-fixed"
                              value={proposeForm.penaltyFixedAmount}
                              onChange={(e) =>
                                setProposeForm((p) => ({
                                  ...p,
                                  penaltyFixedAmount: e.target.value,
                                }))
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                            />
                          </div>
                        )}
                      </div>

                      {proposeForm.penaltyMode === "LOWER_OF_BOTH" && (
                        <div className="text-[11px] text-amber-900">
                          {proposeForm.penaltyPercent || 0}% of EMI (
                          <b>{formatINR(livePenaltyPreview.percentComponent)}</b>
                          ) vs Fixed Amount (
                          <b>{formatINR(livePenaltyPreview.fixedComponent)}</b>)
                          → Lower value{" "}
                          <b>{formatINR(livePenaltyPreview.penaltyAmount)}</b>{" "}
                          will apply if a month is unpaid.
                        </div>
                      )}
                    </div>
                  )}

                  {/* Live Computed Summary */}
                  <div className="bg-white rounded-xl border border-indigo-200/80 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex flex-wrap items-center gap-4">
                      <span>
                        Monthly EMI:{" "}
                        <b className="text-indigo-700 text-sm">
                          {formatINR(liveAmortPreview.monthlyEmiAmount)}
                        </b>
                      </span>
                      <span>
                        Tenure: <b>{liveAmortPreview.tenureMonths} months</b>
                      </span>
                      <span>
                        Total Interest:{" "}
                        <b>{formatINR(liveAmortPreview.totalInterestAmount)}</b>
                      </span>
                      <span>
                        Total Repayable:{" "}
                        <b className="text-slate-900">
                          {formatINR(liveAmortPreview.totalPayableAmount)}
                        </b>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setShowPreviewScheduleInPropose((v) => !v)
                      }
                      className="text-indigo-600 font-semibold hover:underline cursor-pointer"
                    >
                      {showPreviewScheduleInPropose
                        ? "Hide Schedule Preview"
                        : "Preview Schedule Table"}
                    </button>
                  </div>

                  {liveAmortPreview.warning && (
                    <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      {liveAmortPreview.warning}
                    </div>
                  )}

                  {showPreviewScheduleInPropose && (
                    <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 bg-white">
                      <table className="w-full text-[11px]">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <tr>
                            <th className="px-2.5 py-1.5 text-left">#</th>
                            <th className="px-2.5 py-1.5 text-left">Month</th>
                            <th className="px-2.5 py-1.5 text-right">
                              Opening Bal.
                            </th>
                            <th className="px-2.5 py-1.5 text-right">
                              Principal
                            </th>
                            <th className="px-2.5 py-1.5 text-right">
                              Interest
                            </th>
                            <th className="px-2.5 py-1.5 text-right">EMI</th>
                            <th className="px-2.5 py-1.5 text-right">
                              Closing Bal.
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {liveAmortPreview.installments.map((ins) => (
                            <tr key={ins.installmentNo}>
                              <td className="px-2.5 py-1 font-semibold">
                                #{ins.installmentNo}
                              </td>
                              <td className="px-2.5 py-1">
                                {formatMonthLabel(ins.month)}
                              </td>
                              <td className="px-2.5 py-1 text-right">
                                {formatINR(ins.openingBalance)}
                              </td>
                              <td className="px-2.5 py-1 text-right">
                                {formatINR(ins.principalComponent)}
                              </td>
                              <td className="px-2.5 py-1 text-right">
                                {formatINR(ins.interestComponent)}
                              </td>
                              <td className="px-2.5 py-1 text-right font-bold">
                                {formatINR(ins.scheduledEmi)}
                              </td>
                              <td className="px-2.5 py-1 text-right">
                                {formatINR(ins.closingBalance)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Preferred Payout Mode & Vault Letter Options */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Preferred Payout Mode *
                    </label>
                    <select
                      data-testid="loan-propose-payout-mode"
                      value={proposeForm.disbursementMode}
                      onChange={(e) =>
                        setProposeForm((p) => ({
                          ...p,
                          disbursementMode: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white font-medium"
                    >
                      {PAYOUT_MODES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  {letterheadTemplates.length > 0 && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                        <Layers className="w-3.5 h-3.5 text-indigo-600" />
                        <span>Sanction Letterhead Template</span>
                      </label>
                      <select
                        value={proposeForm.letterheadId}
                        onChange={(e) =>
                          setProposeForm((p) => ({
                            ...p,
                            letterheadId: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium"
                      >
                        <option value="">Organization Default Letterhead</option>
                        {letterheadTemplates.map((lt) => (
                          <option key={lt.id} value={lt.id}>
                            {formatLetterheadOptionLabel(lt)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer rounded-xl border border-emerald-200/80 bg-emerald-50/40 px-3.5 py-2.5">
                  <input
                    type="checkbox"
                    checked={proposeForm.closureLetterRequiresESign}
                    onChange={(e) =>
                      setProposeForm((p) => ({
                        ...p,
                        closureLetterRequiresESign: e.target.checked,
                      }))
                    }
                    className="rounded border-slate-300"
                  />
                  <span>
                    Require applicant E-Sign on Loan Closure &amp; No-Dues
                    Certificate (NOC) upon completion (otherwise auto-saved
                    without E-Sign)
                  </span>
                </label>

                <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setProposeTarget(null)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    data-testid="loan-propose-submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    {saving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>Propose</span>
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* MODAL 3: APPLICANT READ-ONLY PROPOSAL REVIEW (APPROVE OR DENY) */}
      {hasPortal &&
        reviewProposalLoan &&
        createPortal(
          <div
            data-ro-keep="true"
            data-testid="proposal-review-modal"
            className="fixed inset-0 z-[100] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              role="dialog"
              aria-modal="true"
              className="opspulse-modal-pop bg-white rounded-3xl border border-slate-200 max-w-4xl w-full shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            >
              <div className="px-6 py-4 bg-violet-50/80 border-b border-violet-200/80 flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-violet-100 text-violet-800">
                      {reviewProposalLoan.loanNumber}
                    </span>
                    <h3 className="text-base font-bold text-slate-900">
                      Proposed Loan / Advance Terms (Read-Only Review)
                    </h3>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Proposed by{" "}
                    <b>{reviewProposalLoan.proposedByName || "Management"}</b>.
                    Review your original request &amp; proposed Interest / EMI /
                    Payout schedule, then Approve (to Sanction Letter &amp; E-Sign)
                    or Deny.
                  </p>
                </div>
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={() => setReviewProposalLoan(null)}
                  className="p-1.5 rounded-xl hover:bg-violet-100 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-5">
                {/* All Request & Proposed Fields — 100% Non-Editable */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Facility Type
                    </div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">
                      {reviewProposalLoan.kind === "SALARY_ADVANCE"
                        ? "Salary Advance"
                        : "Employee Loan"}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Applicant Employee
                    </div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">
                      {reviewProposalLoan.employee.name} (
                      {reviewProposalLoan.employee.empCode})
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Request Date
                    </div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">
                      {formatWeekdayAndDate(
                        reviewProposalLoan.requestDate,
                        formatDate
                      )}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 sm:col-span-2">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Loan Title / Purpose
                    </div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">
                      {reviewProposalLoan.title}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Proposed Principal
                    </div>
                    <div className="text-sm font-bold text-indigo-700 mt-0.5">
                      {formatINR(reviewProposalLoan.principalAmount)}
                    </div>
                  </div>
                </div>

                {reviewProposalLoan.purposeNotes && (
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Remarks &amp; Application Details
                    </div>
                    <div className="text-xs text-slate-800 whitespace-pre-line leading-relaxed">
                      {reviewProposalLoan.purposeNotes}
                    </div>
                  </div>
                )}

                <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
                  <div className="text-xs font-bold text-indigo-950">
                    Proposed Interest, EMI Schedule &amp; Payout Configuration
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <div className="text-slate-500">Interest Rate</div>
                      <div className="font-bold text-slate-900">
                        {reviewProposalLoan.isInterestFree
                          ? "Interest-Free (0%)"
                          : `${reviewProposalLoan.interestRateAnnual}% p.a. (${reviewProposalLoan.interestType})`}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Monthly EMI</div>
                      <div className="font-bold text-indigo-700">
                        {formatINR(reviewProposalLoan.monthlyEmiAmount)} / mo
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Tenure &amp; Start</div>
                      <div className="font-bold text-slate-900">
                        {reviewProposalLoan.tenureMonths} mos •{" "}
                        {formatMonthLabel(reviewProposalLoan.emiStartMonth)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Total Payable</div>
                      <div className="font-bold text-slate-900">
                        {formatINR(reviewProposalLoan.totalPayableAmount)}
                      </div>
                    </div>
                    <div className="col-span-2">
                      <div className="text-slate-500">Preferred Payout Mode</div>
                      <div className="font-bold text-slate-900">
                        {reviewProposalLoan.disbursementMode || PAYOUT_MODES[0]}
                      </div>
                    </div>
                    <div className="col-span-2">
                      <div className="text-slate-500">Missed-EMI Norm</div>
                      <div className="font-semibold text-slate-800">
                        {formatPenaltySummaryText(reviewProposalLoan)}
                      </div>
                    </div>
                  </div>

                  {/* Read-only Proposed Repayment Table */}
                  <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 bg-white">
                    <table className="w-full text-[11px]">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="px-2.5 py-1.5 text-left">#</th>
                          <th className="px-2.5 py-1.5 text-left">Month</th>
                          <th className="px-2.5 py-1.5 text-right">
                            Opening Bal.
                          </th>
                          <th className="px-2.5 py-1.5 text-right">Principal</th>
                          <th className="px-2.5 py-1.5 text-right">Interest</th>
                          <th className="px-2.5 py-1.5 text-right">EMI</th>
                          <th className="px-2.5 py-1.5 text-right">
                            Closing Bal.
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {reviewProposalLoan.installments.map((ins) => (
                          <tr key={ins.id || ins.installmentNo}>
                            <td className="px-2.5 py-1 font-semibold">
                              #{ins.installmentNo}
                            </td>
                            <td className="px-2.5 py-1">
                              {formatMonthLabel(ins.month)}
                            </td>
                            <td className="px-2.5 py-1 text-right">
                              {formatINR(ins.openingBalance)}
                            </td>
                            <td className="px-2.5 py-1 text-right">
                              {formatINR(ins.principalComponent)}
                            </td>
                            <td className="px-2.5 py-1 text-right">
                              {formatINR(ins.interestComponent)}
                            </td>
                            <td className="px-2.5 py-1 text-right font-bold">
                              {formatINR(ins.scheduledEmi)}
                            </td>
                            <td className="px-2.5 py-1 text-right">
                              {formatINR(ins.closingBalance)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {showDenyConfirm && (
                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
                    <label className="block text-xs font-bold text-rose-900">
                      Optional Note for Closing Proposal
                    </label>
                    <input
                      data-ro-keep="true"
                      data-testid="loan-proposal-deny-reason"
                      value={denyReason}
                      onChange={(e) => setDenyReason(e.target.value)}
                      placeholder="Reason for denying these proposed terms..."
                      className="w-full px-3 py-2 rounded-xl border border-rose-200 bg-white text-xs"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() => setReviewProposalLoan(null)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    data-ro-keep="true"
                    data-testid="loan-proposal-deny-btn"
                    disabled={saving}
                    onClick={() => {
                      if (!showDenyConfirm) {
                        setShowDenyConfirm(true);
                      } else {
                        void handleApplicantDeny(reviewProposalLoan);
                      }
                    }}
                    className="px-4 py-2 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>{showDenyConfirm ? "Confirm Deny & Close" : "Deny"}</span>
                  </button>
                  <button
                    type="button"
                    data-ro-keep="true"
                    data-testid="loan-proposal-approve-btn"
                    disabled={saving}
                    onClick={() =>
                      handleApplicantApproveToSanctionLetter(reviewProposalLoan)
                    }
                    className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    {saving ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    <span>Approve</span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* MODAL 4: SANCTION LETTER PREVIEW & E-SIGN MODAL */}
      {hasPortal &&
        sanctionReview &&
        createPortal(
          <div
            data-ro-keep="true"
            data-testid="sanction-esign-review-modal"
            className="fixed inset-0 z-[105] bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              role="dialog"
              aria-modal="true"
              className="opspulse-modal-pop bg-white rounded-3xl border border-slate-200 max-w-5xl w-full h-[90vh] flex flex-col overflow-hidden shadow-2xl"
            >
              <div className="px-6 py-4 bg-emerald-50/80 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">
                    EMPLOYEE LOAN / SALARY ADVANCE SANCTION LETTER
                  </div>
                  <h3 className="text-base font-bold text-slate-900">
                    {sanctionReview.preview.title}
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-ro-keep="true"
                    data-testid="loan-sanction-esign-btn"
                    onClick={() =>
                      setESignTarget({
                        id: sanctionReview.loan.id,
                        title: sanctionReview.preview.title,
                        label: sanctionReview.preview.acceptanceLabel,
                        loanIdForSanctionSign: sanctionReview.loan.id,
                      })
                    }
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <PenTool className="w-4 h-4" />
                    <span>E-Sign &amp; Save to Vault</span>
                  </button>
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() => setSanctionReview(null)}
                    className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 bg-slate-100 p-4 overflow-hidden">
                <iframe
                  title={sanctionReview.preview.title}
                  src={sanctionReview.preview.fileDataUrl}
                  className="w-full h-full rounded-xl bg-white border border-slate-200"
                />
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* MODAL 5: ADMIN / MANAGER LOCKED DISBURSEMENT MODAL */}
      {hasPortal &&
        disburseModalLoan &&
        isAdminOrManager &&
        createPortal(
          <div
            data-testid="disburse-modal"
            className="fixed inset-0 z-[100] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              role="dialog"
              aria-modal="true"
              className="opspulse-modal-pop bg-white rounded-3xl border border-slate-200 max-w-2xl w-full shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            >
              <div className="px-6 py-4 bg-emerald-50/70 border-b border-emerald-200 flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-indigo-100 text-indigo-800">
                      {disburseModalLoan.loanNumber}
                    </span>
                    <h3 className="text-base font-bold text-slate-900">
                      Disbursement Confirmation
                    </h3>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Sanction Letter e-signed &amp; saved in Vault. All loan terms are locked — record Disbursement Date &amp; UTR.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDisburseModalLoan(null)}
                  className="p-1.5 rounded-xl hover:bg-emerald-100 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form
                onSubmit={handleDisburseSubmit}
                className="p-6 space-y-5 overflow-y-auto"
              >
                {/* All details strictly non-editable */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Borrower &amp; Facility</div>
                    <div className="font-bold text-slate-900 mt-0.5">
                      {disburseModalLoan.employee.name} (
                      {disburseModalLoan.employee.empCode}) •{" "}
                      {disburseModalLoan.kind === "SALARY_ADVANCE"
                        ? "Salary Advance"
                        : "Employee Loan"}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Request Date</div>
                    <div className="font-bold text-slate-900 mt-0.5">
                      {formatWeekdayAndDate(
                        disburseModalLoan.requestDate,
                        formatDate
                      )}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Sanctioned Principal</div>
                    <div className="font-bold text-slate-900 mt-0.5">
                      {formatINR(disburseModalLoan.principalAmount)} (Total
                      Payable: {formatINR(disburseModalLoan.totalPayableAmount)})
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">
                      EMI Schedule &amp; Interest
                    </div>
                    <div className="font-bold text-slate-900 mt-0.5">
                      {formatINR(disburseModalLoan.monthlyEmiAmount)}/mo ×{" "}
                      {disburseModalLoan.tenureMonths} mos •{" "}
                      {disburseModalLoan.isInterestFree
                        ? "0% Interest-Free"
                        : `${disburseModalLoan.interestRateAnnual}% p.a.`}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 sm:col-span-2">
                    <div className="text-slate-500">Approved Payout Mode</div>
                    <div className="font-bold text-slate-900 mt-0.5">
                      {disburseModalLoan.disbursementMode || PAYOUT_MODES[0]}
                    </div>
                  </div>
                </div>

                {/* Only Disbursement Date & Ref/UTR editable */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      Disbursement Date *
                    </label>
                    <input
                      type="date"
                      required
                      data-testid="loan-disburse-date"
                      value={disburseForm.disbursementDate}
                      onChange={(e) =>
                        setDisburseForm((p) => ({
                          ...p,
                          disbursementDate: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      Disbursement Ref / UTR
                    </label>
                    <input
                      data-testid="loan-disburse-ref"
                      value={disburseForm.disbursementRef}
                      onChange={(e) =>
                        setDisburseForm((p) => ({
                          ...p,
                          disbursementRef: e.target.value,
                        }))
                      }
                      placeholder="IMPS / RTGS / UPI / Cash Voucher Ref"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setDisburseModalLoan(null)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    data-testid="loan-disburse-submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    {saving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Banknote className="w-4 h-4" />
                    )}
                    <span>Disbursement</span>
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* LIVE REPAYMENT SCHEDULE, BANK-STYLE EMI LEDGER & VAULT LETTERS DRAWER (VISIBLE TO ALL ROLES) */}
      {hasPortal &&
        selectedLoan &&
        createPortal(
          <div
            data-ro-keep="true"
            data-testid="loan-schedule-drawer"
            className="fixed inset-0 z-[100] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          >
            <div
              role="dialog"
              aria-modal="true"
              className="opspulse-modal-pop bg-white rounded-3xl border border-slate-200 max-w-6xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
            >
              <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-indigo-100 text-indigo-800">
                      {selectedLoan.loanNumber}
                    </span>
                    <h3 className="text-base font-bold text-slate-900">
                      {selectedLoan.title}
                    </h3>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                        LOAN_STATUS_STYLE[
                          normalizeLoanStage(selectedLoan.status)
                        ] || ""
                      }`}
                    >
                      {LOAN_STATUS_LABEL[
                        normalizeLoanStage(selectedLoan.status)
                      ] || selectedLoan.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Borrower: <b>{selectedLoan.employee.name}</b> (
                    {selectedLoan.employee.empCode} •{" "}
                    {selectedLoan.employee.designation},{" "}
                    {selectedLoan.employee.department}) • Request Date:{" "}
                    <b>
                      {formatWeekdayAndDate(
                        selectedLoan.requestDate,
                        formatDate
                      )}
                    </b>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canManageLoans &&
                    normalizeLoanStage(selectedLoan.status) === "ACTIVE" &&
                    selectedLoan.remainingBalance > 0.01 && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleForecloseLoan(selectedLoan)}
                        className="px-3.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Settle &amp; Complete (Issue NOC)</span>
                      </button>
                    )}
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() => setSelectedLoanId(null)}
                    className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-6 overflow-y-auto space-y-5">
                {/* Facility Metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
                    <div className="text-[11px] text-slate-500">Principal</div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">
                      {formatINR(selectedLoan.principalAmount)}
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
                    <div className="text-[11px] text-slate-500">Interest</div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">
                      {selectedLoan.isInterestFree
                        ? "0% (Free)"
                        : `${selectedLoan.interestRateAnnual}% (${formatINR(
                            selectedLoan.totalInterestAmount
                          )})`}
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
                    <div className="text-[11px] text-slate-500">
                      Penalty Accrued
                    </div>
                    <div className="text-sm font-bold text-amber-800 mt-0.5">
                      {formatINR(selectedLoan.totalPenaltyAmount || 0)}
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
                    <div className="text-[11px] text-slate-500">
                      Total Payable
                    </div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">
                      {formatINR(selectedLoan.totalPayableAmount)}
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-emerald-50/80 border border-emerald-200">
                    <div className="text-[11px] text-emerald-700">
                      Total Paid
                    </div>
                    <div className="text-sm font-bold text-emerald-800 mt-0.5">
                      {formatINR(selectedLoan.totalCollectedAmount)}
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-indigo-50/80 border border-indigo-200">
                    <div className="text-[11px] text-indigo-700">
                      Remaining Balance
                    </div>
                    <div className="text-sm font-bold text-indigo-900 mt-0.5">
                      {formatINR(selectedLoan.remainingBalance)}
                    </div>
                  </div>
                </div>

                {/* Remarks & Penalty Rule Summary */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1">
                    <div className="text-[11px] font-bold uppercase text-slate-500">
                      Application Remarks &amp; Purpose
                    </div>
                    <div className="text-slate-700 whitespace-pre-line">
                      {selectedLoan.purposeNotes || "No remarks added."}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1">
                    <div className="text-[11px] font-bold uppercase text-slate-500">
                      Payout &amp; Missed-EMI Rule
                    </div>
                    <div className="text-slate-800 font-medium">
                      Payout Mode:{" "}
                      <b>{selectedLoan.disbursementMode || "Pending Proposal"}</b>
                      {selectedLoan.disbursementRef
                        ? ` • Ref: ${selectedLoan.disbursementRef}`
                        : ""}
                    </div>
                    <div className="text-slate-600">
                      {formatPenaltySummaryText(selectedLoan)}
                    </div>
                  </div>
                </div>

                {/* Vault Documents Strip */}
                <div className="space-y-3">
                  {canManageLoans && letterheadTemplates.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                        <Layers className="w-3.5 h-3.5 text-indigo-600" />
                        <span>
                          Letterhead for Issuing / Regenerating Letters:
                        </span>
                      </div>
                      <select
                        value={drawerLetterheadId}
                        onChange={(e) => setDrawerLetterheadId(e.target.value)}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium min-w-[230px]"
                      >
                        <option value="">Organization Default Letterhead</option>
                        {letterheadTemplates.map((lt) => (
                          <option key={lt.id} value={lt.id}>
                            {formatLetterheadOptionLabel(lt)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <VaultDocCard
                      label="Sanction & Repayment Schedule Letter (Vault)"
                      doc={selectedLoan.sanctionDocument}
                      isFullAccess={canManageLoans}
                      docLoadingId={docLoadingId}
                      onPreview={handlePreviewVaultDoc}
                      onDownloadPdf={handleDownloadVaultPdf}
                      onOpenESign={(doc) =>
                        setESignTarget({
                          id: doc.id,
                          title: doc.title,
                          label: doc.eSignLabel,
                        })
                      }
                      onRegenerate={(reqSign) =>
                        handleIssueLetter(selectedLoan, "SANCTION", reqSign)
                      }
                      canGenerateFresh={["ACTIVE", "COMPLETED"].includes(
                        normalizeLoanStage(selectedLoan.status)
                      )}
                      generateButtonLabel="Issue Sanction Letter"
                    />

                    <VaultDocCard
                      label="Loan Closure & No-Dues Certificate (NOC)"
                      doc={selectedLoan.closureDocument}
                      isFullAccess={canManageLoans}
                      docLoadingId={docLoadingId}
                      onPreview={handlePreviewVaultDoc}
                      onDownloadPdf={handleDownloadVaultPdf}
                      onOpenESign={(doc) =>
                        setESignTarget({
                          id: doc.id,
                          title: doc.title,
                          label: doc.eSignLabel,
                        })
                      }
                      onRegenerate={(reqSign) =>
                        handleIssueLetter(selectedLoan, "CLOSURE", reqSign)
                      }
                      canGenerateFresh={
                        normalizeLoanStage(selectedLoan.status) === "COMPLETED"
                      }
                      generateButtonLabel="Issue Closure NOC"
                    />
                  </div>
                </div>

                {/* Live Month-by-Month Repayment Schedule Table */}
                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <Clock3 className="w-4 h-4 text-indigo-600" />
                      <span>
                        Live Month-by-Month Repayment Schedule &amp; EMI Ledger
                      </span>
                      <InfoTooltip content="Visible to all roles. Any month skipped / unpaid automatically adjusts future months: 0% Interest-Free shifts without extra cost; Interest-Bearing accrues monthly interest + configured penalty." />
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Disbursed:{" "}
                      <b>
                        {selectedLoan.disbursementDate
                          ? formatDate(selectedLoan.disbursementDate)
                          : "Pending"}
                      </b>{" "}
                      • Start:{" "}
                      <b>{formatMonthLabel(selectedLoan.emiStartMonth)}</b>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50/70 border-b border-slate-200 text-[11px] text-slate-600 uppercase">
                        <tr>
                          <th className="px-3 py-2.5 text-left">#</th>
                          <th className="px-3 py-2.5 text-left">Month</th>
                          <th className="px-3 py-2.5 text-right">
                            Opening Bal.
                          </th>
                          <th className="px-3 py-2.5 text-right">
                            Scheduled EMI
                          </th>
                          <th className="px-3 py-2.5 text-right">Penalty</th>
                          <th className="px-3 py-2.5 text-left">Status</th>
                          <th className="px-3 py-2.5 text-right">Paid Amt</th>
                          <th className="px-3 py-2.5 text-right">
                            Closing Bal.
                          </th>
                          <th className="px-3 py-2.5 text-left">
                            Date / Mode / Note
                          </th>
                          {canManageLoans && (
                            <th className="px-3 py-2.5 text-right">
                              Manual Entry
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedLoan.installments.map((ins) => {
                          const isEditing = emiActionRowId === ins.id;
                          const canRecordOnRow =
                            canManageLoans &&
                            (normalizeLoanStage(selectedLoan.status) ===
                              "ACTIVE" ||
                              normalizeLoanStage(selectedLoan.status) ===
                                "COMPLETED");
                          return (
                            <React.Fragment key={ins.id}>
                              <tr className="hover:bg-slate-50/70">
                                <td className="px-3 py-2.5 font-semibold text-slate-700">
                                  #{ins.installmentNo}
                                </td>
                                <td className="px-3 py-2.5">
                                  <div className="font-semibold text-slate-900">
                                    {formatMonthLabel(ins.month)}
                                  </div>
                                  <div className="text-[10px] text-slate-400">
                                    Due {ins.dueDate || `${ins.month}-05`}
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 text-right text-slate-600">
                                  {formatINR(ins.openingBalance)}
                                </td>
                                <td className="px-3 py-2.5 text-right font-semibold text-slate-900">
                                  <div>{formatINR(ins.scheduledEmi)}</div>
                                  {!selectedLoan.isInterestFree && (
                                    <div className="text-[10px] text-slate-400 font-normal">
                                      P:{formatINR(ins.principalComponent)} I:
                                      {formatINR(ins.interestComponent)}
                                    </div>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-right font-semibold text-amber-800">
                                  {formatINR(ins.penaltyAmount || 0)}
                                </td>
                                <td className="px-3 py-2.5">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                      EMI_STATUS_STYLE[ins.collectionStatus] ||
                                      ""
                                    }`}
                                  >
                                    {ins.collectionStatus === "SKIPPED"
                                      ? "NOT PAID"
                                      : ins.collectionStatus}
                                  </span>
                                </td>
                                <td className="px-3 py-2.5 text-right font-bold text-slate-900">
                                  {ins.collectionStatus === "PENDING"
                                    ? "—"
                                    : formatINR(ins.collectedAmount)}
                                </td>
                                <td className="px-3 py-2.5 text-right font-medium text-slate-700">
                                  {formatINR(ins.closingBalance)}
                                </td>
                                <td className="px-3 py-2.5 max-w-[200px]">
                                  {ins.collectedDate && (
                                    <div className="text-[11px] text-slate-700 font-medium truncate">
                                      {ins.collectedDate}
                                      {ins.paymentMethod
                                        ? ` • ${ins.paymentMethod}`
                                        : ""}
                                    </div>
                                  )}
                                  {ins.remarks && (
                                    <div
                                      className="text-[10px] text-slate-500 truncate"
                                      title={ins.remarks}
                                    >
                                      {ins.remarks}
                                    </div>
                                  )}
                                  {!ins.collectedDate && !ins.remarks && (
                                    <span className="text-[11px] text-slate-400">
                                      Scheduled
                                    </span>
                                  )}
                                </td>
                                {canManageLoans && (
                                  <td className="px-3 py-2.5 text-right">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        data-testid={`collect-emi-${ins.id}`}
                                        disabled={saving || !canRecordOnRow}
                                        onClick={() =>
                                          startEmiRowAction(
                                            ins,
                                            "COLLECT",
                                            selectedLoan
                                          )
                                        }
                                        className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[10px] font-semibold cursor-pointer"
                                      >
                                        Collect EMI
                                      </button>
                                      <button
                                        type="button"
                                        data-testid={`skip-emi-${ins.id}`}
                                        disabled={saving || !canRecordOnRow}
                                        onClick={() =>
                                          startEmiRowAction(
                                            ins,
                                            "SKIP",
                                            selectedLoan
                                          )
                                        }
                                        className="px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 text-[10px] font-semibold flex items-center gap-0.5 cursor-pointer"
                                      >
                                        <Ban className="w-3 h-3" />
                                        <span>Not Paid This Month</span>
                                      </button>
                                      {ins.collectionStatus !== "PENDING" &&
                                        canRecordOnRow && (
                                          <button
                                            type="button"
                                            disabled={saving}
                                            title="Reset Month to Pending"
                                            onClick={() =>
                                              submitEmiRowAction(
                                                selectedLoan,
                                                ins,
                                                "PENDING"
                                              )
                                            }
                                            className="p-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-500 cursor-pointer"
                                          >
                                            <RotateCcw className="w-3 h-3" />
                                          </button>
                                        )}
                                    </div>
                                  </td>
                                )}
                              </tr>

                              {canManageLoans && isEditing && (
                                <tr className="bg-indigo-50/60">
                                  <td colSpan={10} className="p-3.5">
                                    <div className="flex flex-wrap items-end gap-3">
                                      {emiActionType === "COLLECT" ? (
                                        <div>
                                          <label className="block text-[10px] font-bold text-slate-600 mb-1">
                                            Collected Amount (₹)
                                          </label>
                                          <input
                                            type="number"
                                            min="0"
                                            step="any"
                                            value={emiEntry.collectedAmount}
                                            onChange={(e) =>
                                              setEmiEntry((p) => ({
                                                ...p,
                                                collectedAmount: e.target.value,
                                              }))
                                            }
                                            className="w-32 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold"
                                          />
                                        </div>
                                      ) : !selectedLoan.isInterestFree ? (
                                        <>
                                          <div>
                                            <label className="block text-[10px] font-bold text-slate-600 mb-1">
                                              Penalty Rule
                                            </label>
                                            <select
                                              data-testid="emi-penalty-mode"
                                              value={emiEntry.penaltyMode}
                                              onChange={(e) =>
                                                setEmiEntry((p) => ({
                                                  ...p,
                                                  penaltyMode: e.target
                                                    .value as LoanPenaltyMode,
                                                }))
                                              }
                                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                                            >
                                              <option value="LOWER_OF_BOTH">
                                                Lower of % or ₹
                                              </option>
                                              <option value="PERCENT">
                                                By % Only
                                              </option>
                                              <option value="FIXED">
                                                By ₹ Amount Only
                                              </option>
                                              <option value="NONE">
                                                No Penalty (₹0)
                                              </option>
                                            </select>
                                          </div>
                                          {(emiEntry.penaltyMode ===
                                            "PERCENT" ||
                                            emiEntry.penaltyMode ===
                                              "LOWER_OF_BOTH") && (
                                            <div>
                                              <label className="block text-[10px] font-bold text-slate-600 mb-1">
                                                Penalty (%)
                                              </label>
                                              <input
                                                type="number"
                                                min="0"
                                                max="100"
                                                step="0.1"
                                                data-testid="emi-penalty-percent"
                                                value={emiEntry.penaltyPercent}
                                                onChange={(e) =>
                                                  setEmiEntry((p) => ({
                                                    ...p,
                                                    penaltyPercent:
                                                      e.target.value,
                                                  }))
                                                }
                                                className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold"
                                              />
                                            </div>
                                          )}
                                          {(emiEntry.penaltyMode === "FIXED" ||
                                            emiEntry.penaltyMode ===
                                              "LOWER_OF_BOTH") && (
                                            <div>
                                              <label className="block text-[10px] font-bold text-slate-600 mb-1">
                                                Penalty (₹)
                                              </label>
                                              <input
                                                type="number"
                                                min="0"
                                                step="any"
                                                data-testid="emi-penalty-fixed"
                                                value={
                                                  emiEntry.penaltyFixedAmount
                                                }
                                                onChange={(e) =>
                                                  setEmiEntry((p) => ({
                                                    ...p,
                                                    penaltyFixedAmount:
                                                      e.target.value,
                                                  }))
                                                }
                                                className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold"
                                              />
                                            </div>
                                          )}
                                          <div className="pb-1.5 text-[11px] font-bold text-amber-800">
                                            Penalty:{" "}
                                            {formatINR(
                                              computeMissedEmiPenalty({
                                                isInterestFree: false,
                                                baseAmount: ins.scheduledEmi,
                                                penaltyMode:
                                                  emiEntry.penaltyMode,
                                                penaltyPercent: Number(
                                                  emiEntry.penaltyPercent || 0
                                                ),
                                                penaltyFixedAmount: Number(
                                                  emiEntry.penaltyFixedAmount ||
                                                    0
                                                ),
                                              }).penaltyAmount
                                            )}
                                          </div>
                                        </>
                                      ) : (
                                        <div className="pb-1.5 text-[11px] font-semibold text-emerald-700">
                                          0% Interest-Free — No penalty (schedule shifts cleanly)
                                        </div>
                                      )}

                                      <div>
                                        <label className="block text-[10px] font-bold text-slate-600 mb-1">
                                          {emiActionType === "SKIP"
                                            ? "Recorded Date"
                                            : "Collection Date"}
                                        </label>
                                        <input
                                          type="date"
                                          value={emiEntry.collectedDate}
                                          onChange={(e) =>
                                            setEmiEntry((p) => ({
                                              ...p,
                                              collectedDate: e.target.value,
                                            }))
                                          }
                                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                                        />
                                      </div>

                                      {emiActionType === "COLLECT" && (
                                        <>
                                          <div>
                                            <label className="block text-[10px] font-bold text-slate-600 mb-1">
                                              Payment Mode
                                            </label>
                                            <select
                                              value={emiEntry.paymentMethod}
                                              onChange={(e) =>
                                                setEmiEntry((p) => ({
                                                  ...p,
                                                  paymentMethod: e.target.value,
                                                }))
                                              }
                                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                                            >
                                              <option value="Salary Deduction">
                                                Salary Deduction
                                              </option>
                                              <option value="Bank (Via IMPS, RTGS or UPI)">
                                                Bank (Via IMPS, RTGS or UPI)
                                              </option>
                                              <option value="Cash">Cash</option>
                                              <option value="Cheque">
                                                Cheque
                                              </option>
                                            </select>
                                          </div>
                                          <div>
                                            <label className="block text-[10px] font-bold text-slate-600 mb-1">
                                              Reference No.
                                            </label>
                                            <input
                                              value={emiEntry.referenceNo}
                                              onChange={(e) =>
                                                setEmiEntry((p) => ({
                                                  ...p,
                                                  referenceNo: e.target.value,
                                                }))
                                              }
                                              placeholder="UTR / Payslip Ref"
                                              className="w-32 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                                            />
                                          </div>
                                        </>
                                      )}

                                      <div className="flex-1 min-w-[160px]">
                                        <label className="block text-[10px] font-bold text-slate-600 mb-1">
                                          {emiActionType === "SKIP"
                                            ? "Reason Not Paid"
                                            : "Remarks"}
                                        </label>
                                        <input
                                          value={emiEntry.remarks}
                                          onChange={(e) =>
                                            setEmiEntry((p) => ({
                                              ...p,
                                              remarks: e.target.value,
                                            }))
                                          }
                                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                                        />
                                      </div>

                                      {emiActionType === "COLLECT" && (
                                        <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700 pb-1.5 cursor-pointer">
                                          <input
                                            type="checkbox"
                                            data-testid="closure-noc-esign-toggle"
                                            checked={
                                              emiEntry.closureLetterRequiresESign
                                            }
                                            onChange={(e) =>
                                              setEmiEntry((p) => ({
                                                ...p,
                                                closureLetterRequiresESign:
                                                  e.target.checked,
                                              }))
                                            }
                                            className="rounded border-slate-300"
                                          />
                                          <span>E-Sign on Closure NOC</span>
                                        </label>
                                      )}

                                      <div className="flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          data-testid="save-emi-action-btn"
                                          disabled={saving}
                                          onClick={() =>
                                            submitEmiRowAction(
                                              selectedLoan,
                                              ins
                                            )
                                          }
                                          className={`px-3 py-1.5 rounded-lg text-white text-xs font-semibold cursor-pointer ${
                                            emiActionType === "SKIP"
                                              ? "bg-rose-600 hover:bg-rose-700"
                                              : "bg-indigo-600 hover:bg-indigo-700"
                                          }`}
                                        >
                                          {saving
                                            ? "Saving..."
                                            : emiActionType === "SKIP"
                                            ? "Mark Not Paid & Adjust"
                                            : "Save Collection"}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setEmiActionRowId(null)
                                          }
                                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Workflow History Timeline */}
                {parseWorkflowHistory(selectedLoan.workflowHistoryJson).length >
                  0 && (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-2.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      Workflow History &amp; Audit Trail
                    </div>
                    <div className="space-y-2">
                      {parseWorkflowHistory(
                        selectedLoan.workflowHistoryJson
                      ).map((entry, idx) => (
                        <div
                          key={`${entry.at}-${idx}`}
                          className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white rounded-xl border border-slate-200/80 px-3 py-2"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                                LOAN_STATUS_STYLE[entry.stage] ||
                                "bg-slate-100 text-slate-700 border-slate-200"
                              }`}
                            >
                              {LOAN_STATUS_LABEL[entry.stage] || entry.stage}
                            </span>
                            <span className="font-semibold text-slate-800">
                              {entry.action}
                            </span>
                            {entry.note && (
                              <span className="text-slate-500">
                                — {entry.note}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-400">
                            {entry.actorName} ({entry.actorRole}) •{" "}
                            {new Date(entry.at).toLocaleDateString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* VAULT LETTERHEAD PREVIEW MODAL */}
      {hasPortal &&
        previewDoc &&
        createPortal(
          <div
            data-ro-keep="true"
            className="fixed inset-0 z-[108] bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div className="opspulse-modal-pop bg-white rounded-2xl border border-slate-200 max-w-4xl w-full h-[85vh] flex flex-col overflow-hidden shadow-2xl">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    {previewDoc.title}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {previewDoc.eSignStatus === "SIGNED"
                      ? `E-Signed by ${previewDoc.eSignedByName || "Recipient"}`
                      : "Saved in Employee Document Vault"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {previewDoc.canESign && (
                    <button
                      type="button"
                      data-ro-keep="true"
                      onClick={() =>
                        setESignTarget({
                          id: previewDoc.id,
                          title: previewDoc.title,
                          label: previewDoc.eSignLabel,
                        })
                      }
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <PenTool className="w-3.5 h-3.5" />
                      <span>Accept &amp; E-Sign</span>
                    </button>
                  )}
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() =>
                      handleDownloadVaultPdf({
                        id: previewDoc.id,
                        title: previewDoc.title,
                        category: "LOAN_ADVANCE_DOC",
                        fileName: previewDoc.fileName,
                        mimeType: previewDoc.mimeType,
                        requiresESign: Boolean(previewDoc.canESign),
                        eSignStatus: previewDoc.eSignStatus || "NONE",
                        eSignLabel: previewDoc.eSignLabel || null,
                        eSignedAt: previewDoc.eSignedAt || null,
                        eSignedByName: previewDoc.eSignedByName || null,
                        eSignedByRole: previewDoc.eSignedByRole || null,
                        canESign: Boolean(previewDoc.canESign),
                        createdAt: "",
                      })
                    }
                    className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download PDF</span>
                  </button>
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() => setPreviewDoc(null)}
                    className="p-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 bg-slate-100 p-4 overflow-hidden">
                <iframe
                  title={previewDoc.title}
                  src={previewDoc.fileDataUrl}
                  className="w-full h-full rounded-xl bg-white border border-slate-200"
                />
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* RECIPIENT E-SIGN MODAL */}
      {eSignTarget && (
        <ESignModal
          open={Boolean(eSignTarget)}
          docId={eSignTarget.id}
          docTitle={eSignTarget.title}
          acceptanceLabel={eSignTarget.label}
          defaultSignerName={user?.name || ""}
          onClose={() => setESignTarget(null)}
          onSubmitSignature={
            eSignTarget.loanIdForSanctionSign
              ? async ({ signatureDataUrl, signerName }) => {
                  const res = await fetch(
                    `/api/payroll/loans/${eSignTarget.loanIdForSanctionSign}`,
                    {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        action: "REQUESTER_SIGN_SANCTION",
                        signatureDataUrl,
                        signerName,
                      }),
                    }
                  );
                  const data = await res.json();
                  if (!res.ok) {
                    throw new Error(
                      data.error || "Failed to e-sign sanction letter."
                    );
                  }
                  return {
                    eSignedByName:
                      data.signedDocument?.eSignedByName || signerName,
                    eSignedByRole:
                      data.signedDocument?.eSignedByRole || user?.role || "",
                    eSignedAt:
                      data.signedDocument?.eSignedAt || new Date().toISOString(),
                    fileDataUrl: "",
                  };
                }
              : undefined
          }
          onSigned={async (result) => {
            const signedId = eSignTarget.id;
            const wasSanctionSign = Boolean(eSignTarget.loanIdForSanctionSign);
            setESignTarget(null);
            if (wasSanctionSign) {
              setSanctionReview(null);
            }
            if (previewDoc && previewDoc.id === signedId) {
              setPreviewDoc((p) =>
                p
                  ? {
                      ...p,
                      fileDataUrl: result.fileDataUrl,
                      eSignStatus: "SIGNED",
                      eSignedByName: result.eSignedByName,
                      eSignedByRole: result.eSignedByRole,
                      eSignedAt: result.eSignedAt,
                      canESign: false,
                    }
                  : null
              );
            }
            await loadLoans();
            onChanged?.();
            setNotice({
              type: "success",
              text: wasSanctionSign
                ? "Sanction Letter approved & e-signed! Saved to Document Vault and forwarded to Admin / Manager for Disbursement."
                : `E-Signature applied cleanly to "${eSignTarget.title}" and updated in your Document Vault!`,
            });
          }}
        />
      )}
    </div>
  );
}

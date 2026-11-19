"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import AppShell, { useWorkspaceSession } from "@/components/AppShell";
import SectionSubTabs from "@/components/SectionSubTabs";
import { WorkspacePanelSkeleton } from "@/components/WorkspaceRouteSkeleton";

const DocumentStudioPanel = dynamic(
  () => import("@/components/DocumentStudioPanel"),
  { loading: () => <WorkspacePanelSkeleton /> }
);
const DocumentStudioConfigPanel = dynamic(
  () => import("@/components/DocumentStudioConfigPanel"),
  { loading: () => <WorkspacePanelSkeleton /> }
);
const ESignModal = dynamic(() => import("@/components/ESignModal"));
import { downloadVaultDocumentAsPdf } from "@/lib/pdf-export";
import {
  DEFAULT_DOCUMENT_TEMPLATES,
  DEFAULT_LETTERHEAD_CONFIG,
  type DocumentTemplate,
  type LetterheadConfig,
  type LetterheadTemplateItem,
  type OrganizationIdentity,
  type RecipientProfile,
} from "@/lib/document-studio";
import {
  canRequestOnRoute,
  canSeeAllOnModule,
  canWriteAllOnModule,
  canWriteOnRoute,
  DOCUMENT_CATEGORIES,
  getSubItemAccess,
  isFullAccessRole,
  type DocumentAccessConfig,
  type DocumentCategoryKey,
} from "@/lib/rbac";
import {
  CheckCircle2,
  Download,
  Eye,
  FileBadge,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FolderLock,
  Lock,
  Plus,
  PenTool,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  X,
} from "lucide-react";

interface EmployeeLite {
  id: string;
  empCode: string;
  name: string;
  department: string;
  designation: string;
}

interface DocumentRecord {
  id: string;
  employeeId: string;
  employee?: EmployeeLite;
  category: DocumentCategoryKey;
  title: string;
  description: string | null;
  financialYear: string | null;
  fileName: string;
  mimeType: string;
  fileSize: number;
  allowDownload: boolean | null;
  canDownload: boolean;
  uploadedByName: string | null;
  uploadedByRole: string | null;
  status: string;
  requiresESign?: boolean;
  eSignStatus?: string;
  eSignLabel?: string | null;
  eSignAllowedRoles?: string[];
  eSignedAt?: string | null;
  eSignedByName?: string | null;
  eSignedByEmail?: string | null;
  eSignedByRole?: string | null;
  canESign?: boolean;
  createdAt: string;
}

interface RoleItem {
  roleName: string;
  label: string;
  description: string;
  isSystem: boolean;
  userCount: number;
  documentAccess: DocumentAccessConfig;
}

const FINANCIAL_YEARS = ["FY 2026-27", "FY 2025-26", "FY 2024-25", "FY 2023-24"];

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "PDF / Doc";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getCategoryMeta(key: string) {
  return (
    DOCUMENT_CATEGORIES.find((c) => c.key === key) || {
      key: "OTHER_DOC" as DocumentCategoryKey,
      label: key,
      description: "",
    }
  );
}

function DocumentsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab") || "my-docs";
  const {
    user: sessionUser,
    isFullAccess: sessionFullAccess,
    moduleAccess,
    currentRouteAccess,
    activeOrganizationId,
    formatDate,
    formatDateTime,
  } = useWorkspaceSession();
  const isReadOnly = !canWriteOnRoute(currentRouteAccess);
  const canSubmitOwnDocRequest = canRequestOnRoute(currentRouteAccess);

  const [loading, setLoading] = useState(true);
  const [isFullAccess, setIsFullAccess] = useState(false);
  const [canSeeAllDocs, setCanSeeAllDocs] = useState(false);
  const [canWriteAllDocs, setCanWriteAllDocs] = useState(false);
  const [selfEmployeeId, setSelfEmployeeId] = useState<string | null>(null);
  const [documentAccess, setDocumentAccess] =
    useState<DocumentAccessConfig | null>(null);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [employees, setEmployees] = useState<EmployeeLite[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: "success" | "pending" | "error";
    text: string;
  } | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [selectedFy, setSelectedFy] = useState<string>("ALL");
  const [selectedEmpFilter, setSelectedEmpFilter] = useState<string>("ALL");

  // Upload Modal State
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadModeTds, setUploadModeTds] = useState(false);
  const [upEmployeeId, setUpEmployeeId] = useState("");
  const [upCategory, setUpCategory] =
    useState<DocumentCategoryKey>("NDA_AGREEMENT");
  const [upTitle, setUpTitle] = useState("");
  const [upDescription, setUpDescription] = useState("");
  const [upFy, setUpFy] = useState("FY 2025-26");
  const [upAllowDownload, setUpAllowDownload] = useState<
    "DEFAULT" | "ALLOW" | "LOCK"
  >("DEFAULT");
  const [upFile, setUpFile] = useState<{
    name: string;
    mimeType: string;
    size: number;
    dataUrl: string;
  } | null>(null);
  const [submittingUpload, setSubmittingUpload] = useState(false);

  // Preview Modal State
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{
    id: string;
    title: string;
    category: string;
    fileName: string;
    mimeType: string;
    canDownload: boolean;
    requiresESign?: boolean;
    eSignStatus?: string;
    eSignLabel?: string | null;
    eSignedAt?: string | null;
    eSignedByName?: string | null;
    eSignedByRole?: string | null;
    eSignatureDataUrl?: string | null;
    canESign?: boolean;
    fileDataUrl: string;
  } | null>(null);
  const [eSignTarget, setESignTarget] = useState<{
    id: string;
    title: string;
    label?: string | null;
  } | null>(null);

  // Access Control Tab State (Admin & Manager)
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [selectedRoleName, setSelectedRoleName] = useState<string>("EMPLOYEE");
  const [draftDocAccess, setDraftDocAccess] =
    useState<DocumentAccessConfig | null>(null);
  const [savingAccess, setSavingAccess] = useState(false);

  // Document Studio & Letterhead Configuration State
  const [studioLoading, setStudioLoading] = useState(false);
  const [studioOrg, setStudioOrg] = useState<OrganizationIdentity>({
    brandName: "OpsPulse",
    companyName: "OpsPulse Enterprises Pvt. Ltd.",
    companyTagline: "",
    companyAddress: "",
    companyLogo: null,
    companyEmail: "",
    companyPhone: "",
    companyWebsite: "",
    companyTaxId: "",
  });
  const [letterheadConfig, setLetterheadConfig] = useState<LetterheadConfig>(
    DEFAULT_LETTERHEAD_CONFIG
  );
  const [letterheadTemplates, setLetterheadTemplates] = useState<
    LetterheadTemplateItem[]
  >([]);
  const [defaultLetterheadId, setDefaultLetterheadId] = useState<string>("");
  const [studioOneTimeLhId, setStudioOneTimeLhId] = useState<string>("");
  const [studioTemplates, setStudioTemplates] = useState<DocumentTemplate[]>(
    DEFAULT_DOCUMENT_TEMPLATES
  );
  const [hasDeletedBuiltIns, setHasDeletedBuiltIns] = useState(false);
  const [studioRecipients, setStudioRecipients] = useState<RecipientProfile[]>(
    []
  );
  const [studioRoles, setStudioRoles] = useState<
    Array<{ roleName: string; label: string }>
  >([]);

  const effectiveFull = isFullAccess || sessionFullAccess;
  const canViewVaultTab =
    effectiveFull ||
    canSeeAllDocs ||
    canSeeAllOnModule(moduleAccess, "documents", "vault", sessionUser?.role) ||
    getSubItemAccess(moduleAccess, "documents", "vault", sessionUser?.role) !==
      "NONE";
  const canManageVault =
    effectiveFull ||
    canWriteAllDocs ||
    canWriteAllOnModule(moduleAccess, "documents", "vault", sessionUser?.role);
  const activeTab =
    !effectiveFull && rawTab === "access"
      ? "my-docs"
      : !canViewVaultTab && rawTab === "vault"
      ? "my-docs"
      : rawTab;

  const fetchDocuments = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
      }
      setErrorMsg(null);
      try {
        const res = await fetch("/api/documents");
        const data = await res.json();
        if (!res.ok) {
          setErrorMsg(data.error || "Unable to load documents.");
          return;
        }
        setIsFullAccess(Boolean(data.isFullAccess));
        setCanSeeAllDocs(Boolean(data.canSeeAll));
        setCanWriteAllDocs(Boolean(data.canWriteAll));
        setSelfEmployeeId(data.selfEmployeeId || null);
        setDocumentAccess(data.documentAccess || null);
        setDocuments(data.documents || []);
        setEmployees(data.employees || []);
        if (!upEmployeeId) {
          if (data.selfEmployeeId) {
            setUpEmployeeId(data.selfEmployeeId);
          } else if (data.employees?.[0]?.id) {
            setUpEmployeeId(data.employees[0].id);
          }
        }
      } catch {
        setErrorMsg("Network error loading documents.");
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [upEmployeeId]
  );

  const fetchRoles = useCallback(async () => {
    try {
      const res = await fetch("/api/roles");
      if (!res.ok) return;
      const data = await res.json();
      const list: RoleItem[] = data.roles || [];
      setRoles(list);
      const editableRoles = list.filter((r) => !isFullAccessRole(r.roleName));
      const target =
        editableRoles.find((r) => r.roleName === selectedRoleName) ||
        editableRoles[0];
      if (target) {
        setSelectedRoleName(target.roleName);
        setDraftDocAccess(structuredClone(target.documentAccess));
      }
    } catch {}
  }, [selectedRoleName]);

  const fetchStudioBundle = useCallback(
    async (silent = false) => {
      if (!silent) {
        setStudioLoading(true);
      }
      try {
        const qs = activeOrganizationId
          ? `?organizationId=${encodeURIComponent(activeOrganizationId)}`
          : "";
        const res = await fetch(`/api/document-studio${qs}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.organization) setStudioOrg(data.organization);
        if (data.letterheadConfig) setLetterheadConfig(data.letterheadConfig);
        if (Array.isArray(data.letterheadTemplates)) {
          setLetterheadTemplates(data.letterheadTemplates);
        }
        if (typeof data.defaultLetterheadId === "string") {
          setDefaultLetterheadId(data.defaultLetterheadId);
        }
        if (Array.isArray(data.templates)) setStudioTemplates(data.templates);
        setHasDeletedBuiltIns(Boolean(data.hasDeletedBuiltIns));
        if (Array.isArray(data.recipients)) setStudioRecipients(data.recipients);
        if (Array.isArray(data.roles)) setStudioRoles(data.roles);
      } catch {
      } finally {
        if (!silent) {
          setStudioLoading(false);
        }
      }
    },
    [activeOrganizationId]
  );

  useEffect(() => {
    fetchDocuments();
    const onOrgRefresh = () => {
      fetchDocuments(true);
    };
    window.addEventListener("opspulse:session-refresh", onOrgRefresh);
    return () => {
      window.removeEventListener("opspulse:session-refresh", onOrgRefresh);
    };
  }, [fetchDocuments]);

  useEffect(() => {
    if (effectiveFull && activeTab === "access") {
      fetchRoles();
    }
    if (activeTab === "document-studio" || activeTab === "configuration") {
      fetchStudioBundle();
    }
  }, [effectiveFull, activeTab, fetchRoles, fetchStudioBundle]);

  useEffect(() => {
    if (activeTab !== "document-studio" && activeTab !== "configuration") {
      return;
    }
    const handleRefresh = () => {
      fetchStudioBundle(true);
    };
    window.addEventListener("focus", handleRefresh);
    window.addEventListener("opspulse:session-refresh", handleRefresh);
    return () => {
      window.removeEventListener("focus", handleRefresh);
      window.removeEventListener("opspulse:session-refresh", handleRefresh);
    };
  }, [activeTab, fetchStudioBundle]);

  const openUploadModal = (tdsOnly: boolean) => {
    setUploadModeTds(tdsOnly);
    setUpCategory(tdsOnly ? "TDS_CERTIFICATE" : "NDA_AGREEMENT");
    setUpTitle(tdsOnly ? "Form 16 — TDS Certificate" : "");
    setUpDescription("");
    setUpFy("FY 2025-26");
    setUpAllowDownload("DEFAULT");
    setUpFile(null);
    if (selfEmployeeId && !tdsOnly && !effectiveFull) {
      setUpEmployeeId(selfEmployeeId);
    } else if (!upEmployeeId && employees[0]?.id) {
      setUpEmployeeId(employees[0].id);
    }
    setUploadOpen(true);
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setBanner({
        type: "error",
        text: "File size exceeds 8 MB limit. Please choose a smaller PDF or image.",
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setUpFile({
        name: file.name,
        mimeType: file.type || "application/pdf",
        size: file.size,
        dataUrl: String(reader.result || ""),
      });
      if (!upTitle) {
        setUpTitle(file.name.replace(/\.[^/.]+$/, ""));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!upFile || !upTitle.trim()) {
      setBanner({
        type: "error",
        text: "Please enter a document title and attach a file.",
      });
      return;
    }
    setSubmittingUpload(true);
    setBanner(null);
    try {
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: effectiveFull ? upEmployeeId : selfEmployeeId,
          category: upCategory,
          title: upTitle.trim(),
          description: upDescription.trim() || null,
          financialYear:
            upCategory === "TDS_CERTIFICATE" || upCategory === "TAX_DECLARATION"
              ? upFy
              : null,
          fileName: upFile.name,
          mimeType: upFile.mimeType,
          fileSize: upFile.size,
          fileDataUrl: upFile.dataUrl,
          allowDownload:
            upAllowDownload === "ALLOW"
              ? true
              : upAllowDownload === "LOCK"
              ? false
              : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data.error || "Failed to upload document.",
        });
        return;
      }

      setUploadOpen(false);
      if (res.status === 202 || data.pendingApproval) {
        setBanner({
          type: "pending",
          text:
            data.message ||
            "Submitted for Admin/Manager approval. Your document will appear once approved.",
        });
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      } else {
        setBanner({
          type: "success",
          text: "Document uploaded and published to vault.",
        });
        fetchDocuments();
      }
    } catch {
      setBanner({ type: "error", text: "Network error uploading document." });
    } finally {
      setSubmittingUpload(false);
    }
  };

  const handleViewDocument = async (id: string) => {
    setPreviewLoading(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/documents/${id}?mode=view`);
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data.error || "You do not have permission to view this document.",
        });
        return;
      }
      setPreviewDoc(data);
    } catch {
      setBanner({ type: "error", text: "Failed to load document preview." });
    } finally {
      setPreviewLoading(false);
    }
  };

  const [downloadingDocId, setDownloadingDocId] = useState<string | null>(null);

  const handleDownloadDocument = async (doc: {
    id: string;
    fileName: string;
    title?: string;
  }) => {
    setBanner(null);
    setDownloadingDocId(doc.id);
    try {
      const res = await fetch(`/api/documents/${doc.id}?mode=download`);
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text:
            data.error ||
            "Download is restricted for this document under your role access policy.",
        });
        return;
      }
      await downloadVaultDocumentAsPdf({
        title: data.title || doc.title,
        fileName: data.fileName || doc.fileName,
        mimeType: data.mimeType || "application/pdf",
        fileDataUrl: data.fileDataUrl,
        eSignStatus: data.eSignStatus,
        eSignLabel: data.eSignLabel,
        eSignedByName: data.eSignedByName,
        eSignedByRole: data.eSignedByRole,
        eSignedAt: data.eSignedAt,
        eSignatureDataUrl: data.eSignatureDataUrl,
      });
    } catch {
      setBanner({ type: "error", text: "Failed to download PDF document." });
    } finally {
      setDownloadingDocId(null);
    }
  };

  const handleUpdateDownloadLock = async (
    docId: string,
    val: "DEFAULT" | "ALLOW" | "LOCK"
  ) => {
    try {
      const allowDownload =
        val === "ALLOW" ? true : val === "LOCK" ? false : null;
      const res = await fetch(`/api/documents/${docId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allowDownload }),
      });
      if (res.ok) {
        fetchDocuments();
      }
    } catch {}
  };

  const handleDeleteDocument = async (docId: string, title: string) => {
    if (!window.confirm(`Delete "${title}" permanently from the vault?`)) return;
    try {
      const res = await fetch(`/api/documents/${docId}`, { method: "DELETE" });
      if (res.ok) {
        setBanner({ type: "success", text: `Deleted "${title}".` });
        fetchDocuments();
      }
    } catch {}
  };

  const handleRoleSelect = (rName: string) => {
    setSelectedRoleName(rName);
    const found = roles.find((r) => r.roleName === rName);
    if (found) {
      setDraftDocAccess(structuredClone(found.documentAccess));
    }
  };

  const handleSaveRoleDocAccess = async () => {
    if (!draftDocAccess || !selectedRoleName) return;
    setSavingAccess(true);
    setBanner(null);
    try {
      const res = await fetch("/api/roles", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roleName: selectedRoleName,
          documentAccess: draftDocAccess,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data.error || "Failed to save document access configuration.",
        });
        return;
      }
      setBanner({
        type: "success",
        text: `Updated Document View & Download permissions for ${selectedRoleName}.`,
      });
      fetchRoles();
      window.dispatchEvent(new Event("opspulse:session-refresh"));
    } catch {
      setBanner({ type: "error", text: "Network error saving permissions." });
    } finally {
      setSavingAccess(false);
    }
  };

  // Filtered lists per tab
  const myDocsList = useMemo(() => {
    return documents.filter((d) => {
      if (effectiveFull && selfEmployeeId && d.employeeId !== selfEmployeeId) {
        return false;
      }
      if (selectedCategory !== "ALL" && d.category !== selectedCategory) {
        return false;
      }
      if (
        searchQuery.trim() &&
        !`${d.title} ${d.fileName} ${d.description || ""}`
          .toLowerCase()
          .includes(searchQuery.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [documents, effectiveFull, selfEmployeeId, selectedCategory, searchQuery]);

  const tdsDocsList = useMemo(() => {
    return documents.filter((d) => {
      if (d.category !== "TDS_CERTIFICATE") return false;
      if (selectedFy !== "ALL" && d.financialYear !== selectedFy) return false;
      if (
        effectiveFull &&
        selectedEmpFilter !== "ALL" &&
        d.employeeId !== selectedEmpFilter
      ) {
        return false;
      }
      if (
        searchQuery.trim() &&
        !`${d.title} ${d.employee?.name || ""} ${d.employee?.empCode || ""} ${
          d.financialYear || ""
        }`
          .toLowerCase()
          .includes(searchQuery.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [documents, selectedFy, effectiveFull, selectedEmpFilter, searchQuery]);

  const vaultDocsList = useMemo(() => {
    return documents.filter((d) => {
      if (selectedCategory !== "ALL" && d.category !== selectedCategory) {
        return false;
      }
      if (selectedEmpFilter !== "ALL" && d.employeeId !== selectedEmpFilter) {
        return false;
      }
      if (
        searchQuery.trim() &&
        !`${d.title} ${d.fileName} ${d.employee?.name || ""} ${
          d.employee?.empCode || ""
        }`
          .toLowerCase()
          .includes(searchQuery.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [documents, selectedCategory, selectedEmpFilter, searchQuery]);

  const allowedUploadCategories = useMemo(() => {
    if (effectiveFull) return DOCUMENT_CATEGORIES;
    return DOCUMENT_CATEGORIES.filter((c) => c.key !== "TDS_CERTIFICATE");
  }, [effectiveFull]);

  const canUploadOwn =
    canSubmitOwnDocRequest &&
    (effectiveFull || Boolean(documentAccess?.canUploadOwn && selfEmployeeId));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <FolderLock className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Documents, NDA & TDS Certificates
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              {effectiveFull
                ? "Manage employee NDAs, KYC records, Form 16 TDS certificates, and granular role view/download locks."
                : "View and upload your own signed NDAs, KYC documents, and Form 16 TDS certificates based on your role permissions."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchDocuments()}
            className="px-3 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-medium flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>

          {canManageVault && !isReadOnly && (
            <button
              type="button"
              onClick={() => openUploadModal(true)}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-2xs"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Issue TDS Certificate
            </button>
          )}

          {canUploadOwn && (
            <button
              type="button"
              onClick={() => openUploadModal(false)}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 shadow-2xs"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Document / NDA
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <SectionSubTabs sectionId="documents" activeTab={activeTab} />

      {/* Notification Banner */}
      {banner && (
        <div
          className={`no-print rounded-2xl border px-4 py-3 text-xs sm:text-sm flex items-center justify-between gap-3 ${
            banner.type === "pending"
              ? "bg-amber-50 border-amber-200 text-amber-900"
              : banner.type === "error"
              ? "bg-rose-50 border-rose-200 text-rose-800"
              : "bg-emerald-50 border-emerald-200 text-emerald-900"
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-slate-500 hover:text-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {errorMsg ? (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-rose-800 text-sm font-medium">
          {errorMsg}
        </div>
      ) : loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          Loading secure document vault...
        </div>
      ) : activeTab === "document-studio" ? (
        studioLoading && studioRecipients.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
            Loading Smart Document & Letterhead Studio...
          </div>
        ) : (
          <DocumentStudioPanel
            isReadOnly={isReadOnly}
            organization={studioOrg}
            letterhead={letterheadConfig}
            letterheadTemplates={letterheadTemplates}
            defaultLetterheadId={defaultLetterheadId}
            initialSelectedLetterheadId={studioOneTimeLhId}
            onConsumedInitialLetterheadId={() => setStudioOneTimeLhId("")}
            templates={studioTemplates}
            recipients={studioRecipients}
            roles={studioRoles}
            onSavedToVault={fetchDocuments}
            onRefreshProfiles={fetchStudioBundle}
          />
        )
      ) : activeTab === "configuration" ? (
        studioLoading && studioRecipients.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
            Loading Letterhead & Template Configuration...
          </div>
        ) : (
          <DocumentStudioConfigPanel
            isReadOnly={isReadOnly}
            organization={studioOrg}
            initialLetterhead={letterheadConfig}
            letterheadTemplates={letterheadTemplates}
            defaultLetterheadId={defaultLetterheadId}
            templates={studioTemplates}
            hasDeletedBuiltIns={hasDeletedBuiltIns}
            roles={studioRoles}
            onUseInStudio={(lhId) => {
              setStudioOneTimeLhId(lhId);
              router.push("/documents?tab=document-studio");
            }}
            onUpdated={(next) => {
              if (next.letterheadConfig) {
                setLetterheadConfig(next.letterheadConfig);
              }
              if (next.letterheadTemplates) {
                setLetterheadTemplates(next.letterheadTemplates);
              }
              if (next.defaultLetterheadId !== undefined) {
                setDefaultLetterheadId(next.defaultLetterheadId);
              }
              if (next.templates) {
                setStudioTemplates(next.templates);
              }
              if (next.hasDeletedBuiltIns !== undefined) {
                setHasDeletedBuiltIns(next.hasDeletedBuiltIns);
              }
            }}
          />
        )
      ) : activeTab === "access" && effectiveFull ? (
        /* =====================================================================
           TAB 4: DOCUMENT VIEW & DOWNLOAD ACCESS MATRIX (ADMIN & MANAGER ONLY)
           ===================================================================== */
        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-2xs space-y-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-indigo-600" />
                Role-Based Document View & Download Access Control
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Control who can see documents, who can download them, and exactly which document categories are viewable vs downloadable per role. Admin and Manager always retain full access.
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <label className="text-xs font-semibold text-slate-600">
                Configure Role:
              </label>
              <select
                value={selectedRoleName}
                onChange={(e) => handleRoleSelect(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-900 bg-white"
              >
                {roles
                  .filter((r) => !isFullAccessRole(r.roleName))
                  .map((r) => (
                    <option key={r.roleName} value={r.roleName}>
                      {r.label} ({r.roleName})
                    </option>
                  ))}
              </select>
              <button
                type="button"
                disabled={savingAccess || !draftDocAccess}
                onClick={handleSaveRoleDocAccess}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold shadow-2xs"
              >
                {savingAccess ? "Saving..." : "Save Access Rules"}
              </button>
            </div>
          </div>

          {draftDocAccess && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftDocAccess.canViewModule}
                    onChange={(e) =>
                      setDraftDocAccess({
                        ...draftDocAccess,
                        canViewModule: e.target.checked,
                      })
                    }
                    className="mt-0.5 rounded border-slate-300 text-indigo-600"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Allow Access to Documents & NDA Module
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      When unchecked, this role cannot see or open the Documents & NDA module at all.
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftDocAccess.canUploadOwn}
                    disabled={!draftDocAccess.canViewModule}
                    onChange={(e) =>
                      setDraftDocAccess({
                        ...draftDocAccess,
                        canUploadOwn: e.target.checked,
                      })
                    }
                    className="mt-0.5 rounded border-slate-300 text-indigo-600"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Allow Uploading Own Documents & Signed NDA
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Uploads by non-Admin/non-Manager roles create an Approval Request and publish after Admin/Manager approval.
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-3 p-4 rounded-xl border border-emerald-200 bg-emerald-50/60 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftDocAccess.canESign !== false}
                    disabled={!draftDocAccess.canViewModule}
                    onChange={(e) =>
                      setDraftDocAccess({
                        ...draftDocAccess,
                        canESign: e.target.checked,
                      })
                    }
                    className="mt-0.5 rounded border-emerald-300 text-emerald-600"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Allow Electronic Signature (Recipient E-Sign)
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Allows users in this role to electronically sign documents issued with &ldquo;Accepted &amp; Signed By Recipient&rdquo; E-Sign enabled.
                    </div>
                  </div>
                </label>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4 font-semibold">
                        Document Category
                      </th>
                      <th className="py-3 px-4 font-semibold text-center">
                        Can See (View Online)
                      </th>
                      <th className="py-3 px-4 font-semibold text-center">
                        Can Download File
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {DOCUMENT_CATEGORIES.map((cat) => {
                      const perm = draftDocAccess.categories[cat.key] || {
                        view: false,
                        download: false,
                      };
                      return (
                        <tr key={cat.key} className="hover:bg-slate-50/60">
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-slate-900">
                              {cat.label}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {cat.description}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <input
                              type="checkbox"
                              disabled={!draftDocAccess.canViewModule}
                              checked={perm.view}
                              onChange={(e) => {
                                const nextView = e.target.checked;
                                setDraftDocAccess({
                                  ...draftDocAccess,
                                  categories: {
                                    ...draftDocAccess.categories,
                                    [cat.key]: {
                                      view: nextView,
                                      download: nextView ? perm.download : false,
                                    },
                                  },
                                });
                              }}
                              className="w-4 h-4 rounded border-slate-300 text-indigo-600"
                            />
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <input
                              type="checkbox"
                              disabled={
                                !draftDocAccess.canViewModule || !perm.view
                              }
                              checked={perm.view && perm.download}
                              onChange={(e) => {
                                setDraftDocAccess({
                                  ...draftDocAccess,
                                  categories: {
                                    ...draftDocAccess.categories,
                                    [cat.key]: {
                                      view: perm.view,
                                      download: e.target.checked,
                                    },
                                  },
                                });
                              }}
                              className="w-4 h-4 rounded border-slate-300 text-emerald-600"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : activeTab === "tds-certificates" ? (
        /* =====================================================================
           TAB 2: TDS CERTIFICATES (FORM 16 / FORM 16A)
           ===================================================================== */
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Form 16 / TDS..."
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs w-52"
                />
              </div>

              <select
                value={selectedFy}
                onChange={(e) => setSelectedFy(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white"
              >
                <option value="ALL">All Financial Years</option>
                {FINANCIAL_YEARS.map((fy) => (
                  <option key={fy} value={fy}>
                    {fy}
                  </option>
                ))}
              </select>

              {effectiveFull && (
                <select
                  value={selectedEmpFilter}
                  onChange={(e) => setSelectedEmpFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white"
                >
                  <option value="ALL">All Employees</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.empCode} — {emp.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {canManageVault && !isReadOnly && (
              <button
                type="button"
                onClick={() => openUploadModal(true)}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Upload Employee TDS Certificate
              </button>
            )}
          </div>

          {tdsDocsList.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
              <FileBadge className="w-9 h-9 text-slate-300 mx-auto" />
              <div className="text-sm font-semibold text-slate-800">
                No TDS Certificates Found
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {effectiveFull
                  ? "Click 'Issue TDS Certificate' to upload Form 16 / Form 16A PDFs for employees."
                  : "Once HR/Admin issues your Form 16 TDS Certificate, it will appear here based on your view/download permissions."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {tdsDocsList.map((doc) => (
                <div
                  key={doc.id}
                  className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {doc.financialYear || "TDS Certificate"}
                      </span>
                      {doc.canDownload ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                          <Unlock className="w-3 h-3" /> Downloadable
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full">
                          <Lock className="w-3 h-3" /> View Only
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm font-bold text-slate-900">
                      {doc.title}
                    </h3>

                    {doc.employee && (
                      <div className="text-xs font-medium text-indigo-700">
                        {doc.employee.name} ({doc.employee.empCode})
                      </div>
                    )}

                    {doc.description && (
                      <p className="text-xs text-slate-500 line-clamp-2">
                        {doc.description}
                      </p>
                    )}

                    <div className="text-[11px] text-slate-400">
                      {doc.fileName} • {formatBytes(doc.fileSize)} •{" "}
                      {formatDate(doc.createdAt)}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        data-ro-keep="true"
                        onClick={() => handleViewDocument(doc.id)}
                        className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View
                      </button>

                      {doc.canDownload ? (
                        <button
                          type="button"
                          data-ro-keep="true"
                          disabled={downloadingDocId === doc.id}
                          onClick={() => handleDownloadDocument(doc)}
                          className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {downloadingDocId === doc.id ? "PDF..." : "Download PDF"}
                        </button>
                      ) : (
                        <span className="px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-400 text-[11px] font-semibold flex items-center gap-1">
                          <Lock className="w-3 h-3" />
                          Download Locked
                        </span>
                      )}
                    </div>

                    {canManageVault && !isReadOnly && (
                      <button
                        type="button"
                        onClick={() => handleDeleteDocument(doc.id, doc.title)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                        title="Delete TDS Certificate"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : activeTab === "vault" && effectiveFull ? (
        /* =====================================================================
           TAB 3: EMPLOYEE VAULT (ADMIN & MANAGER ALL-EMPLOYEE VIEW)
           ===================================================================== */
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search employee or document..."
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs w-56"
                />
              </div>

              <select
                value={selectedEmpFilter}
                onChange={(e) => setSelectedEmpFilter(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white"
              >
                <option value="ALL">All Employees</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.empCode} — {emp.name}
                  </option>
                ))}
              </select>

              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white"
              >
                <option value="ALL">All Categories</option>
                {DOCUMENT_CATEGORIES.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="text-xs text-slate-500 font-medium">
              Showing {vaultDocsList.length} document(s)
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4 font-semibold">Employee</th>
                    <th className="py-3 px-4 font-semibold">Document</th>
                    <th className="py-3 px-4 font-semibold">Category</th>
                    <th className="py-3 px-4 font-semibold">
                      Per-Doc Download Rule
                    </th>
                    <th className="py-3 px-4 font-semibold text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {vaultDocsList.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-10 text-center text-slate-400"
                      >
                        No documents match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    vaultDocsList.map((doc) => (
                      <tr key={doc.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">
                            {doc.employee?.name || "Employee"}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {doc.employee?.empCode} •{" "}
                            {doc.employee?.department}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 flex flex-wrap items-center gap-1.5">
                            <span>{doc.title}</span>
                            {doc.eSignStatus === "SIGNED" ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                ✓ E-Signed
                                {doc.eSignedByName
                                  ? ` by ${doc.eSignedByName}`
                                  : ""}
                              </span>
                            ) : doc.requiresESign ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                Awaiting Recipient E-Sign
                              </span>
                            ) : null}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {doc.fileName} ({formatBytes(doc.fileSize)})
                            {doc.financialYear ? ` • ${doc.financialYear}` : ""}
                            {doc.eSignedAt
                              ? ` • Signed ${formatDate(doc.eSignedAt)}`
                              : ""}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700">
                            {getCategoryMeta(doc.category).label}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <select
                            disabled={isReadOnly}
                            value={
                              doc.allowDownload === true
                                ? "ALLOW"
                                : doc.allowDownload === false
                                ? "LOCK"
                                : "DEFAULT"
                            }
                            onChange={(e) =>
                              handleUpdateDownloadLock(
                                doc.id,
                                e.target.value as "DEFAULT" | "ALLOW" | "LOCK"
                              )
                            }
                            className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium bg-white disabled:opacity-60"
                          >
                            <option value="DEFAULT">Use Role Default</option>
                            <option value="ALLOW">Allow Role Download</option>
                            <option value="LOCK">Force Lock Download</option>
                          </select>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              data-ro-keep="true"
                              onClick={() => handleViewDocument(doc.id)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                            >
                              View
                            </button>
                            <button
                              type="button"
                              data-ro-keep="true"
                              disabled={downloadingDocId === doc.id}
                              onClick={() => handleDownloadDocument(doc)}
                              className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 disabled:opacity-50 text-indigo-700 font-semibold cursor-pointer"
                            >
                              {downloadingDocId === doc.id ? "PDF..." : "Download PDF"}
                            </button>
                            {!isReadOnly && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleDeleteDocument(doc.id, doc.title)
                                }
                                className="p-1 rounded-lg text-rose-500 hover:bg-rose-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* =====================================================================
           TAB 1 (DEFAULT): MY DOCUMENTS & NDA
           ===================================================================== */
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedCategory("ALL")}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                  selectedCategory === "ALL"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                All My Documents
              </button>
              {DOCUMENT_CATEGORIES.filter(
                (c) =>
                  effectiveFull || documentAccess?.categories[c.key]?.view
              ).map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setSelectedCategory(c.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                    selectedCategory === c.key
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {c.key === "NDA_AGREEMENT"
                    ? "NDA & Confidentiality"
                    : c.key === "TDS_CERTIFICATE"
                    ? "TDS Certificates"
                    : c.label.split(" ")[0]}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search my documents..."
                className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs w-52"
              />
            </div>
          </div>

          {myDocsList.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
              <FileCheck2 className="w-9 h-9 text-slate-300 mx-auto" />
              <div className="text-sm font-semibold text-slate-800">
                No Personal Documents Found
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {canUploadOwn
                  ? "Upload your signed NDA, KYC ID proofs, academic certificates, or tax declarations using 'Upload Document / NDA'."
                  : "Documents shared with your profile will appear here."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {myDocsList.map((doc) => (
                <div
                  key={doc.id}
                  className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700">
                        {getCategoryMeta(doc.category).label}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {doc.eSignStatus === "SIGNED" ? (
                          <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                            ✓ E-Signed
                          </span>
                        ) : doc.requiresESign ? (
                          <span className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                            Action Required: E-Sign
                          </span>
                        ) : null}
                        {doc.financialYear && (
                          <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                            {doc.financialYear}
                          </span>
                        )}
                      </div>
                    </div>

                    <h3 className="text-sm font-bold text-slate-900">
                      {doc.title}
                    </h3>

                    {doc.description && (
                      <p className="text-xs text-slate-500 line-clamp-2">
                        {doc.description}
                      </p>
                    )}

                    {doc.eSignStatus === "SIGNED" && doc.eSignedByName && (
                      <div className="text-[11px] font-medium text-emerald-700">
                        Signed by {doc.eSignedByName}
                        {doc.eSignedAt
                          ? ` on ${formatDateTime(doc.eSignedAt)}`
                          : ""}
                      </div>
                    )}

                    <div className="text-[11px] text-slate-400">
                      {doc.fileName} • {formatBytes(doc.fileSize)} •{" "}
                      {formatDate(doc.createdAt)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        data-ro-keep="true"
                        onClick={() => handleViewDocument(doc.id)}
                        className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View
                      </button>

                      {doc.canESign && (
                        <button
                          type="button"
                          data-ro-keep="true"
                          onClick={() =>
                            setESignTarget({
                              id: doc.id,
                              title: doc.title,
                              label: doc.eSignLabel,
                            })
                          }
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-2xs cursor-pointer"
                        >
                          <PenTool className="w-3.5 h-3.5" />
                          E-Sign Now
                        </button>
                      )}
                    </div>

                    {doc.canDownload ? (
                      <button
                        type="button"
                        data-ro-keep="true"
                        disabled={downloadingDocId === doc.id}
                        onClick={() => handleDownloadDocument(doc)}
                        className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {downloadingDocId === doc.id ? "PDF..." : "Download PDF"}
                      </button>
                    ) : (
                      <span className="px-2.5 py-1.5 rounded-xl bg-amber-50 text-amber-700 text-[11px] font-semibold flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        Download Locked
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* =======================================================================
         UPLOAD DOCUMENT / NDA / TDS MODAL
         ======================================================================= */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {uploadModeTds
                    ? "Issue Employee TDS Certificate (Form 16 / 16A)"
                    : "Upload Document / Signed NDA"}
                </h3>
                <p className="text-xs text-slate-500">
                  {effectiveFull
                    ? "Publishes immediately to the selected employee's vault."
                    : "Submits an approval request — visible once approved by Admin or Manager."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUploadSubmit} className="space-y-3.5">
              {effectiveFull && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Target Employee
                  </label>
                  <select
                    required
                    value={upEmployeeId}
                    onChange={(e) => setUpEmployeeId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="">Select Employee...</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.empCode} — {emp.name} ({emp.department})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Document Category
                  </label>
                  <select
                    value={upCategory}
                    disabled={uploadModeTds}
                    onChange={(e) =>
                      setUpCategory(e.target.value as DocumentCategoryKey)
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white disabled:bg-slate-100"
                  >
                    {allowedUploadCategories.map((cat) => (
                      <option key={cat.key} value={cat.key}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                {(upCategory === "TDS_CERTIFICATE" ||
                  upCategory === "TAX_DECLARATION") && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Financial Year
                    </label>
                    <select
                      value={upFy}
                      onChange={(e) => setUpFy(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white"
                    >
                      {FINANCIAL_YEARS.map((fy) => (
                        <option key={fy} value={fy}>
                          {fy}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Document Title
                </label>
                <input
                  type="text"
                  required
                  value={upTitle}
                  onChange={(e) => setUpTitle(e.target.value)}
                  placeholder="e.g., Signed Employee NDA Agreement / Form 16 Part A & B"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Notes / Description (Optional)
                </label>
                <textarea
                  rows={2}
                  value={upDescription}
                  onChange={(e) => setUpDescription(e.target.value)}
                  placeholder="Optional reference details..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              {effectiveFull && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Download Permission Override
                  </label>
                  <select
                    value={upAllowDownload}
                    onChange={(e) =>
                      setUpAllowDownload(
                        e.target.value as "DEFAULT" | "ALLOW" | "LOCK"
                      )
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white"
                  >
                    <option value="DEFAULT">
                      Follow Role Category Access Policy (Recommended)
                    </option>
                    <option value="LOCK">
                      View-Only Lock (Disable Download for Non-Admin/Manager)
                    </option>
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Select PDF or Image File (Max 8 MB)
                </label>
                <input
                  type="file"
                  accept=".pdf,image/*"
                  onChange={handleFilePick}
                  className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:bg-indigo-50 file:text-indigo-700 file:font-semibold"
                />
                {upFile && (
                  <div className="mt-1.5 text-[11px] text-emerald-700 font-medium flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    Attached: {upFile.name} ({formatBytes(upFile.size)})
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setUploadOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingUpload}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  {submittingUpload
                    ? "Uploading..."
                    : effectiveFull
                    ? "Upload & Publish"
                    : "Submit for Approval"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =======================================================================
         INLINE DOCUMENT VIEWER MODAL (RESPECTS DOWNLOAD LOCK)
         ======================================================================= */}
      {(previewLoading || previewDoc) && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4"
          onContextMenu={(e) => {
            if (previewDoc && !previewDoc.canDownload) e.preventDefault();
          }}
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-4xl w-full h-[82vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {previewDoc ? previewDoc.title : "Loading document..."}
                </h3>
                {previewDoc && (
                  <p className="text-[11px] text-slate-500">
                    {previewDoc.fileName} •{" "}
                    {previewDoc.canDownload
                      ? "Download Permitted"
                      : "Protected View-Only Mode (Download Disabled by Role Policy)"}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                {previewDoc?.eSignStatus === "SIGNED" && (
                  <span className="px-2.5 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                    ✓ E-Signed by {previewDoc.eSignedByName || "Recipient"}
                  </span>
                )}
                {previewDoc?.canESign && (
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
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-2xs cursor-pointer"
                  >
                    <PenTool className="w-3.5 h-3.5" />
                    Accept &amp; E-Sign
                  </button>
                )}
                {previewDoc?.canDownload && (
                  <button
                    type="button"
                    data-ro-keep="true"
                    disabled={downloadingDocId === previewDoc.id}
                    onClick={() =>
                      handleDownloadDocument({
                        id: previewDoc.id,
                        fileName: previewDoc.fileName,
                        title: previewDoc.title,
                      })
                    }
                    className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {downloadingDocId === previewDoc.id ? "PDF..." : "Download PDF"}
                  </button>
                )}
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1.5 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-slate-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {previewDoc?.eSignStatus === "SIGNED" &&
              previewDoc.eSignatureDataUrl &&
              previewDoc.mimeType !== "text/html" && (
                <div className="px-5 py-2.5 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between gap-4">
                  <div className="text-xs text-emerald-900">
                    <strong>
                      {previewDoc.eSignLabel || "Accepted & Signed By Recipient"}:
                    </strong>{" "}
                    {previewDoc.eSignedByName} ({previewDoc.eSignedByRole}) •{" "}
                    {previewDoc.eSignedAt
                      ? formatDateTime(previewDoc.eSignedAt)
                      : ""}
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewDoc.eSignatureDataUrl}
                    alt="Recipient E-Signature"
                    className="h-9 object-contain bg-white/80 rounded px-2 py-0.5 border border-emerald-200"
                  />
                </div>
              )}

            <div className="flex-1 bg-slate-100 overflow-auto flex items-center justify-center p-4">
              {previewLoading ? (
                <div className="text-xs text-slate-500 font-medium">
                  Decrypting & rendering document preview...
                </div>
              ) : previewDoc?.mimeType.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewDoc.fileDataUrl}
                  alt={previewDoc.title}
                  className="max-h-full max-w-full object-contain rounded-lg shadow-md select-none"
                  draggable={previewDoc.canDownload}
                />
              ) : previewDoc ? (
                <iframe
                  title={previewDoc.title}
                  src={
                    previewDoc.canDownload ||
                    previewDoc.mimeType === "text/html"
                      ? previewDoc.fileDataUrl
                      : `${previewDoc.fileDataUrl}#toolbar=0&navpanes=0`
                  }
                  className="w-full h-full rounded-lg bg-white border border-slate-200"
                />
              ) : null}
            </div>
          </div>
        </div>
      )}

      {eSignTarget && (
        <ESignModal
          open={Boolean(eSignTarget)}
          docId={eSignTarget.id}
          docTitle={eSignTarget.title}
          acceptanceLabel={eSignTarget.label}
          defaultSignerName={sessionUser?.name || ""}
          onClose={() => setESignTarget(null)}
          onSigned={(result) => {
            const signedId = eSignTarget.id;
            const signedTitle = eSignTarget.title;
            setESignTarget(null);
            setBanner({
              type: "success",
              text: `Successfully e-signed "${signedTitle}" as ${result.eSignedByName}!`,
            });
            if (previewDoc && previewDoc.id === signedId) {
              setPreviewDoc({
                ...previewDoc,
                eSignStatus: "SIGNED",
                eSignedByName: result.eSignedByName,
                eSignedByRole: result.eSignedByRole,
                eSignedAt: result.eSignedAt,
                canESign: false,
                fileDataUrl: result.fileDataUrl || previewDoc.fileDataUrl,
              });
            }
            fetchDocuments();
          }}
        />
      )}
    </div>
  );
}

export default function DocumentsPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="p-8 text-center text-sm text-slate-500">
            Loading Documents & NDA...
          </div>
        }
      >
        <DocumentsContent />
      </Suspense>
    </AppShell>
  );
}

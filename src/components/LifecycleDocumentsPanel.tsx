"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  DEFAULT_OFFBOARDING_DOC_TEMPLATES,
  DEFAULT_ONBOARDING_DOC_TEMPLATES,
  type LifecycleDocReminder,
  type LifecycleDocSourceType,
  type LifecycleDocStatus,
  type LifecycleDocSubmission,
  type LifecycleDocTemplateItem,
  type LifecyclePhase,
} from "@/lib/lifecycle-docs";
import DocumentLetterheadSheet from "@/components/DocumentLetterheadSheet";
import A4ScaledPreview from "@/components/A4ScaledPreview";
import {
  buildAutoRefNumber,
  buildReplacementMap,
  buildStandaloneDocumentHtmlDataUrl,
  printLetterheadSheetAsA4,
  renderTemplateString,
  resolveDefaultLetterheadItem,
  resolveGenderPronouns,
  type DocumentTemplate,
  type LetterheadConfig,
  type LetterheadTemplateItem,
  type OrganizationIdentity,
  type RecipientProfile,
} from "@/lib/document-studio";
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  BellRing,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileSignature,
  FileText,
  PenTool,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  Upload,
  User,
  X,
} from "lucide-react";

export interface LifecycleDocumentsPanelProps {
  phase: LifecyclePhase;
  fixedEmployeeId?: string | null;
  compact?: boolean;
  hideTemplateManager?: boolean;
  onHasActiveOffboarding?: (hasActive: boolean) => void;
  onSubmissionChange?: () => void;
}

interface EmployeeOption {
  id: string;
  empCode: string;
  name: string;
  department: string;
  designation: string;
}

interface StudioContextData {
  organization: OrganizationIdentity | null;
  activeOrganizationId: string | null;
  letterhead: LetterheadConfig | null;
  letterheadTemplates: LetterheadTemplateItem[];
  templates: DocumentTemplate[];
  recipients: RecipientProfile[];
}

const MAX_FILE_BYTES = 4 * 1024 * 1024; // 4 MB

const ONBOARDING_CATEGORY_SUGGESTIONS = [
  "Company Letterhead",
  "Identity & KYC",
  "Banking",
  "Employment History",
  "Education",
  "Personal",
  "Compliance",
];

const OFFBOARDING_CATEGORY_SUGGESTIONS = [
  "Company Letterhead",
  "Exit & Clearance",
  "Asset & IT Handover",
  "Knowledge Transfer",
  "Payroll & FnF",
  "HR Letters",
];

function slugifyDocKey(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return `${base || "doc"}_${Date.now().toString(36)}`;
}

function formatShortDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function getStatusBadge(status: LifecycleDocStatus) {
  switch (status) {
    case "VERIFIED":
      return {
        label: "Verified",
        cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
      };
    case "UPLOADED":
      return {
        label: "Uploaded",
        cls: "bg-indigo-50 text-indigo-700 border-indigo-200",
      };
    case "REUPLOAD_REQUIRED":
      return {
        label: "Re-upload Required",
        cls: "bg-rose-50 text-rose-700 border-rose-200",
      };
    default:
      return {
        label: "Pending",
        cls: "bg-slate-100 text-slate-600 border-slate-200",
      };
  }
}

function buildStudioDeepLink(templateId: string, employeeId: string): string {
  const qs = new URLSearchParams({ tab: "document-studio" });
  if (templateId) qs.set("templateId", templateId);
  if (employeeId) qs.set("employeeId", employeeId);
  return `/documents?${qs.toString()}`;
}

function findBestStudioTemplate(
  item: LifecycleDocTemplateItem,
  studioTemplates: DocumentTemplate[]
): DocumentTemplate | undefined {
  if (!studioTemplates.length) return undefined;
  if (item.studioTemplateId) {
    const exact = studioTemplates.find((t) => t.id === item.studioTemplateId);
    if (exact) return exact;
  }
  const needle = item.title.trim().toLowerCase();
  const byTitle = studioTemplates.find((t) => {
    const tName = t.name.toLowerCase();
    const tDocTitle = t.documentTitle.toLowerCase();
    return (
      tName === needle ||
      tDocTitle === needle ||
      tName.includes(needle) ||
      needle.includes(tName)
    );
  });
  return byTitle || studioTemplates[0];
}

export default function LifecycleDocumentsPanel({
  phase,
  fixedEmployeeId = null,
  compact = false,
  hideTemplateManager = false,
  onHasActiveOffboarding,
  onSubmissionChange,
}: LifecycleDocumentsPanelProps) {
  const [loading, setLoading] = useState(true);
  const [templates, setTemplates] = useState<LifecycleDocTemplateItem[]>(
    phase === "ONBOARDING"
      ? DEFAULT_ONBOARDING_DOC_TEMPLATES
      : DEFAULT_OFFBOARDING_DOC_TEMPLATES
  );
  const [submissions, setSubmissions] = useState<LifecycleDocSubmission[]>([]);
  const [reminders, setReminders] = useState<LifecycleDocReminder[]>([]);
  const [sendingReminderKey, setSendingReminderKey] = useState<string | null>(
    null
  );
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [canManageTemplates, setCanManageTemplates] = useState(false);
  const [canReviewAll, setCanReviewAll] = useState(false);
  const [selfEmployeeId, setSelfEmployeeId] = useState<string | null>(null);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(
    fixedEmployeeId || ""
  );

  // Document Studio context (loaded once when canReviewAll || canManageTemplates)
  const [studioData, setStudioData] = useState<StudioContextData | null>(null);
  const [studioLoading, setStudioLoading] = useState(false);
  const [studioError, setStudioError] = useState<string | null>(null);
  const studioFetchedRef = useRef(false);

  // Mode toggle: Checklist vs Template Editor
  const [mode, setMode] = useState<"checklist" | "configure">("checklist");

  // Feedback banner
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadTarget, setUploadTarget] = useState<{
    docKey: string;
    docTitle: string;
  } | null>(null);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);

  // Review state
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [reuploadPromptId, setReuploadPromptId] = useState<string | null>(null);
  const [reuploadNote, setReuploadNote] = useState("");

  // Inline Preview modal state (uploaded files & issued HTML letterheads)
  const [previewSub, setPreviewSub] = useState<LifecycleDocSubmission | null>(
    null
  );

  // Auto-Generated Letterhead Preview & Send modal state
  const letterheadSheetRef = useRef<HTMLDivElement | null>(null);
  const [letterheadModalItem, setLetterheadModalItem] =
    useState<LifecycleDocTemplateItem | null>(null);
  const [modalRequireEsign, setModalRequireEsign] = useState(false);
  const [sendingLetterhead, setSendingLetterhead] = useState(false);

  // Template Editor state
  const [draftTemplates, setDraftTemplates] = useState<
    LifecycleDocTemplateItem[]
  >([]);
  const [savingTemplates, setSavingTemplates] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newCategory, setNewCategory] = useState(
    phase === "ONBOARDING" ? "Identity & KYC" : "Exit & Clearance"
  );
  const [newRequired, setNewRequired] = useState(true);
  const [newSourceType, setNewSourceType] =
    useState<LifecycleDocSourceType>("EMPLOYEE_UPLOAD");
  const [newStudioTemplateId, setNewStudioTemplateId] = useState("");
  const [newRequireEsign, setNewRequireEsign] = useState(false);

  const showBanner = useCallback(
    (type: "success" | "error", text: string) => {
      setBanner({ type, text });
      setTimeout(() => {
        setBanner((prev) => (prev?.text === text ? null : prev));
      }, 4500);
    },
    []
  );

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const qs = new URLSearchParams({ phase });
        if (fixedEmployeeId) {
          qs.set("employeeId", fixedEmployeeId);
        }
        const res = await fetch(`/api/lifecycle-docs?${qs.toString()}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          showBanner("error", data.error || "Unable to load document checklist.");
          return;
        }
        const loadedTemplates: LifecycleDocTemplateItem[] = Array.isArray(
          data.templates
        )
          ? data.templates
          : phase === "ONBOARDING"
          ? DEFAULT_ONBOARDING_DOC_TEMPLATES
          : DEFAULT_OFFBOARDING_DOC_TEMPLATES;
        const loadedEmployees: EmployeeOption[] = Array.isArray(data.employees)
          ? data.employees
          : [];

        setTemplates(loadedTemplates);
        setSubmissions(Array.isArray(data.submissions) ? data.submissions : []);
        setReminders(Array.isArray(data.reminders) ? data.reminders : []);
        setEmployees(loadedEmployees);
        setCanManageTemplates(Boolean(data.canManageTemplates));
        setCanReviewAll(Boolean(data.canReviewAll));
        setSelfEmployeeId(data.selfEmployeeId || null);

        if (onHasActiveOffboarding) {
          onHasActiveOffboarding(Boolean(data.hasActiveOffboarding));
        }

        if (fixedEmployeeId) {
          setSelectedEmployeeId(fixedEmployeeId);
        } else if (data.canReviewAll) {
          setSelectedEmployeeId((prev) => {
            if (prev && loadedEmployees.some((e) => e.id === prev)) return prev;
            if (
              data.selfEmployeeId &&
              loadedEmployees.some((e) => e.id === data.selfEmployeeId)
            ) {
              return data.selfEmployeeId;
            }
            return loadedEmployees[0]?.id || data.selfEmployeeId || "";
          });
        } else {
          setSelectedEmployeeId(data.selfEmployeeId || "");
        }
      } catch {
        showBanner("error", "Network error loading document checklist.");
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [phase, fixedEmployeeId, onHasActiveOffboarding, showBanner]
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Fetch Document Studio context once for HR/Admin/Manager reviewers or template managers
  useEffect(() => {
    if ((!canReviewAll && !canManageTemplates) || studioFetchedRef.current) {
      return;
    }
    studioFetchedRef.current = true;
    let cancelled = false;
    setStudioLoading(true);
    setStudioError(null);

    fetch("/api/document-studio", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Unable to load Document Studio.");
        }
        if (cancelled) return;
        const letterheadTemplates: LetterheadTemplateItem[] = Array.isArray(
          data.letterheadTemplates
        )
          ? data.letterheadTemplates
          : [];
        const defaultLhItem = resolveDefaultLetterheadItem(
          letterheadTemplates,
          data.activeOrganizationId || null
        );
        const resolvedLetterhead: LetterheadConfig | null =
          defaultLhItem?.config ||
          data.letterhead ||
          data.letterheadConfig ||
          null;
        const loadedStudioTemplates: DocumentTemplate[] = Array.isArray(
          data.templates
        )
          ? data.templates
          : [];

        setStudioData({
          organization: data.organization || null,
          activeOrganizationId: data.activeOrganizationId || null,
          letterhead: resolvedLetterhead,
          letterheadTemplates,
          templates: loadedStudioTemplates,
          recipients: Array.isArray(data.recipients) ? data.recipients : [],
        });

        if (loadedStudioTemplates.length > 0) {
          setNewStudioTemplateId((prev) => prev || loadedStudioTemplates[0].id);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setStudioError(
            err instanceof Error
              ? err.message
              : "Unable to load Document Studio."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setStudioLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [canReviewAll, canManageTemplates]);

  useEffect(() => {
    if (fixedEmployeeId) {
      setSelectedEmployeeId(fixedEmployeeId);
    }
  }, [fixedEmployeeId]);

  const effectiveEmployeeId =
    fixedEmployeeId || selectedEmployeeId || selfEmployeeId || "";

  // Map docKey -> latest submission for the selected employee
  const submissionByDocKey = useMemo(() => {
    const map = new Map<string, LifecycleDocSubmission>();
    for (const sub of submissions) {
      if (effectiveEmployeeId && sub.employeeId !== effectiveEmployeeId) {
        continue;
      }
      map.set(sub.docKey, sub);
    }
    return map;
  }, [submissions, effectiveEmployeeId]);

  // Split checklist into Company-Issued Letterhead Documents vs Employee-Uploaded Documents
  const letterheadItems = useMemo(
    () => templates.filter((i) => i.sourceType === "COMPANY_LETTERHEAD"),
    [templates]
  );

  const uploadItems = useMemo(
    () => templates.filter((i) => i.sourceType !== "COMPANY_LETTERHEAD"),
    [templates]
  );

  // Reminders filtered to the currently selected employee
  const activeReminders = useMemo(() => {
    if (!effectiveEmployeeId) return [];
    return reminders.filter((r) => r.employeeId === effectiveEmployeeId);
  }, [reminders, effectiveEmployeeId]);

  const latestReminder = activeReminders[0] || null;

  // Pending or re-upload-required Employee-Uploaded documents for the selected employee
  const pendingUploadItems = useMemo(() => {
    return uploadItems.filter((item) => {
      const sub = submissionByDocKey.get(item.id);
      return !sub || sub.status === "REUPLOAD_REQUIRED";
    });
  }, [uploadItems, submissionByDocKey]);

  // Progress metrics
  const progress = useMemo(() => {
    const requiredItems = templates.filter((t) => t.required);
    const requiredTotal = requiredItems.length;
    let requiredCompleted = 0;
    let verifiedCount = 0;

    for (const item of templates) {
      const sub = submissionByDocKey.get(item.id);
      if (sub?.status === "VERIFIED") {
        verifiedCount += 1;
      }
      if (
        item.required &&
        sub &&
        (sub.status === "UPLOADED" || sub.status === "VERIFIED")
      ) {
        requiredCompleted += 1;
      }
    }

    const pct =
      requiredTotal > 0
        ? Math.min(100, Math.round((requiredCompleted / requiredTotal) * 100))
        : 100;

    return {
      requiredUploaded: requiredCompleted,
      requiredTotal,
      verifiedCount,
      pct,
    };
  }, [templates, submissionByDocKey]);

  // Compute live auto-generated letterhead preview data for the open modal
  const activeLetterheadPreview = useMemo(() => {
    if (!letterheadModalItem || !studioData) return null;
    const studioTemplate = findBestStudioTemplate(
      letterheadModalItem,
      studioData.templates
    );
    if (!studioTemplate) return null;

    const matchedLh = studioTemplate.letterheadId
      ? studioData.letterheadTemplates.find(
          (l) => l.id === studioTemplate.letterheadId
        )?.config
      : undefined;
    const letterhead =
      matchedLh ||
      resolveDefaultLetterheadItem(
        studioData.letterheadTemplates,
        studioData.activeOrganizationId
      )?.config ||
      studioData.letterhead;

    if (!letterhead) return null;

    const studioRecipient = studioData.recipients.find(
      (r) => r.employeeId === effectiveEmployeeId
    );
    const basicEmp = employees.find((e) => e.id === effectiveEmployeeId);
    const recipient: Partial<RecipientProfile> = studioRecipient || {
      employeeId: basicEmp?.id || effectiveEmployeeId,
      empCode: basicEmp?.empCode || "",
      name: basicEmp?.name || "Employee",
      department: basicEmp?.department || "",
      designation: basicEmp?.designation || "",
    };

    const todayISO = new Date().toISOString().slice(0, 10);
    const refNumber = buildAutoRefNumber(
      studioTemplate.refPrefix,
      todayISO,
      recipient.empCode || "001"
    );

    const customValues: Record<string, string> = {};
    for (const cf of studioTemplate.customFields || []) {
      customValues[cf.key] = cf.defaultValue || "";
    }

    const replacementMap = buildReplacementMap({
      recipient,
      genderMode: "AUTO",
      femaleMaritalMode: "AUTO",
      letterhead,
      issueDate: todayISO,
      refNumber,
      customValues,
    });

    const pronouns = resolveGenderPronouns(
      recipient.gender,
      "AUTO",
      recipient.maritalStatus,
      "AUTO"
    );

    const renderedTitle = renderTemplateString(
      studioTemplate.documentTitle || letterheadModalItem.title,
      replacementMap
    );
    const renderedSubject = renderTemplateString(
      studioTemplate.subjectLine || "",
      replacementMap
    );
    const renderedBody = renderTemplateString(
      studioTemplate.body || "",
      replacementMap
    );

    return {
      studioTemplate,
      letterhead,
      recipient,
      todayISO,
      refNumber,
      honorific: pronouns.honorific,
      renderedTitle,
      renderedSubject,
      renderedBody,
    };
  }, [letterheadModalItem, studioData, effectiveEmployeeId, employees]);

  const openLetterheadPreviewModal = (item: LifecycleDocTemplateItem) => {
    if (!effectiveEmployeeId) {
      showBanner("error", "Please select an employee first.");
      return;
    }
    const matchedTpl = studioData
      ? findBestStudioTemplate(item, studioData.templates)
      : undefined;
    setModalRequireEsign(
      Boolean(item.requireEsign ?? matchedTpl?.allowRecipientESign ?? false)
    );
    setLetterheadModalItem(item);
  };

  const handleSendLetterheadToEmployee = async () => {
    if (!letterheadModalItem || !activeLetterheadPreview || !studioData) return;
    setSendingLetterhead(true);
    setBanner(null);

    try {
      const {
        studioTemplate,
        letterhead,
        recipient,
        todayISO,
        refNumber,
        honorific,
        renderedTitle,
        renderedSubject,
        renderedBody,
      } = activeLetterheadPreview;

      const { dataUrl } = buildStandaloneDocumentHtmlDataUrl({
        letterhead,
        orgLogoUrl: studioData.organization?.companyLogo || null,
        documentTitle: renderedTitle,
        subjectLine: renderedSubject,
        refNumber,
        issueDate: todayISO,
        recipient,
        honorific,
        showRecipientBlock: studioTemplate.showRecipientBlock,
        showCandidateAcceptance:
          studioTemplate.showCandidateAcceptance || modalRequireEsign,
        acceptanceLabel: studioTemplate.acceptanceLabel,
        allowRecipientESign: modalRequireEsign,
        renderedBody,
        headingStyle: studioTemplate.headingStyle,
        showSignatoryBlock: studioTemplate.showSignatoryBlock,
        signatureId: studioTemplate.signatureId || undefined,
        stampId: studioTemplate.stampId || undefined,
      });

      const safeBase = (letterheadModalItem.title || renderedTitle)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 50);
      const safeEmpCode = (recipient.empCode || "emp")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-");
      const fileName = `${safeBase || "letterhead"}-${safeEmpCode}.html`;

      const res = await fetch("/api/lifecycle-docs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ISSUE_LETTERHEAD",
          phase,
          docKey: letterheadModalItem.id,
          docTitle: letterheadModalItem.title,
          employeeId: effectiveEmployeeId,
          refNumber,
          fileName,
          mimeType: "text/html",
          fileDataUrl: dataUrl,
          vaultCategory: studioTemplate.vaultCategory || "OTHER_DOC",
          requireEsign: modalRequireEsign,
          description:
            letterheadModalItem.description ||
            `${renderedTitle} (${refNumber})`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showBanner(
          "error",
          data.error || "Failed to send letterhead document to employee."
        );
        return;
      }

      showBanner(
        "success",
        `"${letterheadModalItem.title}" (${refNumber}) sent to ${
          recipient.name || "employee"
        }'s Document Vault.`
      );
      setLetterheadModalItem(null);
      await loadData(true);
    } catch {
      showBanner("error", "Network error sending letterhead document.");
    } finally {
      setSendingLetterhead(false);
    }
  };

  // Trigger file picker for an employee-upload checklist item
  const triggerUpload = (docKey: string, docTitle: string) => {
    if (!effectiveEmployeeId) {
      showBanner("error", "Please select an employee before uploading.");
      return;
    }
    setUploadTarget({ docKey, docTitle });
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
      fileInputRef.current.click();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !uploadTarget) return;

    if (file.size > MAX_FILE_BYTES) {
      showBanner(
        "error",
        "File exceeds 4 MB limit. Please upload a smaller PDF or image."
      );
      setUploadTarget(null);
      return;
    }

    const { docKey, docTitle } = uploadTarget;
    setUploadingKey(docKey);
    setBanner(null);

    try {
      const fileDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Failed to read file"));
        reader.readAsDataURL(file);
      });

      const res = await fetch("/api/lifecycle-docs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phase,
          docKey,
          docTitle,
          employeeId: canReviewAll ? effectiveEmployeeId : undefined,
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          fileDataUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showBanner("error", data.error || "Failed to upload document.");
        return;
      }
      showBanner("success", `Uploaded "${docTitle}" successfully.`);
      await loadData(true);
      onSubmissionChange?.();
    } catch {
      showBanner("error", "Error reading or uploading file.");
    } finally {
      setUploadingKey(null);
      setUploadTarget(null);
    }
  };

  const handleDownload = (sub: LifecycleDocSubmission) => {
    if (!sub.fileDataUrl) return;
    const a = document.createElement("a");
    a.href = sub.fileDataUrl;
    a.download = sub.fileName || `${sub.docKey}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleReview = async (
    id: string,
    status: "VERIFIED" | "REUPLOAD_REQUIRED",
    reviewerNote?: string
  ) => {
    setReviewingId(id);
    setBanner(null);
    try {
      const res = await fetch("/api/lifecycle-docs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          status,
          reviewerNote: reviewerNote?.trim() || "",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showBanner("error", data.error || "Failed to update document status.");
        return;
      }
      setReuploadPromptId(null);
      setReuploadNote("");
      showBanner(
        "success",
        status === "VERIFIED"
          ? "Document marked as Verified."
          : "Re-upload requested from employee."
      );
      await loadData(true);
    } catch {
      showBanner("error", "Network error updating document status.");
    } finally {
      setReviewingId(null);
    }
  };

  const handleDeleteSubmission = async (sub: LifecycleDocSubmission) => {
    if (!window.confirm(`Remove uploaded file for "${sub.docTitle}"?`)) return;
    setReviewingId(sub.id);
    try {
      const res = await fetch(
        `/api/lifecycle-docs?id=${encodeURIComponent(sub.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) {
        showBanner("error", data.error || "Unable to remove uploaded file.");
        return;
      }
      showBanner("success", `Removed uploaded file for "${sub.docTitle}".`);
      await loadData(true);
      onSubmissionChange?.();
    } catch {
      showBanner("error", "Network error removing file.");
    } finally {
      setReviewingId(null);
    }
  };

  const handleSendReminder = async (targetItem?: LifecycleDocTemplateItem) => {
    if (!effectiveEmployeeId) {
      showBanner("error", "Please select an employee first.");
      return;
    }
    const itemsToRemind = targetItem ? [targetItem] : pendingUploadItems;
    if (itemsToRemind.length === 0) {
      showBanner("error", "No pending employee-uploaded documents to remind.");
      return;
    }

    const key = targetItem ? targetItem.id : "__ALL__";
    setSendingReminderKey(key);
    setBanner(null);
    try {
      const docKeys = itemsToRemind.map((i) => i.id);
      const docTitles = itemsToRemind.map((i) => i.title);
      const phaseLabel = phase === "ONBOARDING" ? "onboarding" : "offboarding";
      const message = targetItem
        ? `Please upload "${targetItem.title}" for your ${phaseLabel} document checklist.`
        : `Please upload your pending ${phaseLabel} documents (${docTitles.join(
            ", "
          )}).`;

      const res = await fetch("/api/lifecycle-docs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SEND_REMINDER",
          phase,
          employeeId: effectiveEmployeeId,
          docKeys,
          docTitles,
          message,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showBanner("error", data.error || "Failed to send document reminder.");
        return;
      }
      if (data.reminder) {
        setReminders((prev) => [data.reminder as LifecycleDocReminder, ...prev]);
      } else {
        await loadData(true);
      }
      showBanner(
        "success",
        targetItem
          ? `Reminder sent for "${targetItem.title}"!`
          : "Reminder sent!"
      );
    } catch {
      showBanner("error", "Network error sending document reminder.");
    } finally {
      setSendingReminderKey(null);
    }
  };

  // Template Editor handlers
  const openTemplateEditor = () => {
    setDraftTemplates(
      templates.map((t) => ({
        ...t,
        sourceType: t.sourceType || "EMPLOYEE_UPLOAD",
      }))
    );
    setEditingItemId(null);
    setNewTitle("");
    setNewDescription("");
    setNewCategory(
      phase === "ONBOARDING" ? "Identity & KYC" : "Exit & Clearance"
    );
    setNewRequired(true);
    setNewSourceType("EMPLOYEE_UPLOAD");
    setNewStudioTemplateId(studioData?.templates[0]?.id || "");
    setNewRequireEsign(false);
    setMode("configure");
  };

  const handleAddDraftItem = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    const isLetterhead = newSourceType === "COMPANY_LETTERHEAD";
    const item: LifecycleDocTemplateItem = {
      id: slugifyDocKey(title),
      title,
      description: newDescription.trim(),
      required: newRequired,
      category:
        newCategory.trim() ||
        (isLetterhead
          ? "Company Letterhead"
          : phase === "ONBOARDING"
          ? "Identity & KYC"
          : "Exit & Clearance"),
      sourceType: newSourceType,
      studioTemplateId: isLetterhead
        ? newStudioTemplateId || studioData?.templates[0]?.id || undefined
        : undefined,
      requireEsign: isLetterhead ? newRequireEsign : false,
    };
    setDraftTemplates((prev) => [...prev, item]);
    setNewTitle("");
    setNewDescription("");
    setNewRequired(true);
    setNewSourceType("EMPLOYEE_UPLOAD");
    setNewRequireEsign(false);
  };

  const handleUpdateDraftItem = (
    id: string,
    patch: Partial<LifecycleDocTemplateItem>
  ) => {
    setDraftTemplates((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const handleRemoveDraftItem = (id: string) => {
    setDraftTemplates((prev) => prev.filter((item) => item.id !== id));
  };

  const handleResetDefaults = () => {
    const defaults =
      phase === "ONBOARDING"
        ? DEFAULT_ONBOARDING_DOC_TEMPLATES
        : DEFAULT_OFFBOARDING_DOC_TEMPLATES;
    setDraftTemplates(defaults.map((d) => ({ ...d })));
    setEditingItemId(null);
  };

  const handleSaveTemplates = async () => {
    const cleaned = draftTemplates
      .map((item) => {
        const isLetterhead = item.sourceType === "COMPANY_LETTERHEAD";
        return {
          ...item,
          title: item.title.trim(),
          description: item.description.trim(),
          category:
            item.category.trim() ||
            (isLetterhead ? "Company Letterhead" : "General"),
          sourceType: isLetterhead
            ? ("COMPANY_LETTERHEAD" as const)
            : ("EMPLOYEE_UPLOAD" as const),
          studioTemplateId: isLetterhead
            ? item.studioTemplateId || studioData?.templates[0]?.id || undefined
            : undefined,
          requireEsign: isLetterhead ? Boolean(item.requireEsign) : false,
        };
      })
      .filter((item) => item.title.length > 0);

    if (cleaned.length === 0) {
      showBanner("error", "Add at least one document item before saving.");
      return;
    }

    setSavingTemplates(true);
    setBanner(null);
    try {
      const res = await fetch("/api/lifecycle-docs", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phase, items: cleaned }),
      });
      const data = await res.json();
      if (!res.ok) {
        showBanner("error", data.error || "Failed to save checklist template.");
        return;
      }
      showBanner(
        "success",
        `${
          phase === "ONBOARDING" ? "Onboarding" : "Offboarding"
        } document checklist saved.`
      );
      await loadData(true);
      setMode("checklist");
    } catch {
      showBanner("error", "Network error saving checklist template.");
    } finally {
      setSavingTemplates(false);
    }
  };

  const categorySuggestions =
    phase === "ONBOARDING"
      ? ONBOARDING_CATEGORY_SUGGESTIONS
      : OFFBOARDING_CATEGORY_SUGGESTIONS;

  const isPreviewImage = (sub: LifecycleDocSubmission) =>
    sub.mimeType.startsWith("image/") ||
    sub.fileDataUrl.startsWith("data:image/");

  const isPreviewPdf = (sub: LifecycleDocSubmission) =>
    sub.mimeType === "application/pdf" ||
    sub.fileDataUrl.startsWith("data:application/pdf");

  const isPreviewHtml = (sub: LifecycleDocSubmission) =>
    sub.mimeType === "text/html" ||
    sub.fileDataUrl.startsWith("data:text/html");

  const containerCls = compact
    ? "space-y-3"
    : "bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs space-y-5";

  return (
    <div className={containerCls}>
      {/* Hidden shared file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,.webp"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-indigo-600 shrink-0" />
            <h3
              className={`font-bold text-slate-900 truncate ${
                compact ? "text-sm" : "text-base"
              }`}
            >
              {mode === "configure"
                ? `Configure ${
                    phase === "ONBOARDING" ? "Onboarding" : "Offboarding"
                  } Document Checklist`
                : phase === "ONBOARDING"
                ? "Onboarding Documents Checklist"
                : "Offboarding & Clearance Documents"}
            </h3>
          </div>
          {!compact && (
            <p className="text-xs text-slate-500 mt-0.5">
              {mode === "configure"
                ? "Configure both company-issued letterhead documents (via Document Studio) and required employee uploads."
                : phase === "ONBOARDING"
                ? "Issue company letterhead letters via Document Studio and collect/verify employee KYC, banking, and employment documents."
                : "Issue relieving/experience letters on company letterhead and track resignation, KT, asset clearance, and FnF documents."}
            </p>
          )}
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
          {mode === "checklist" &&
            canReviewAll &&
            !fixedEmployeeId &&
            employees.length > 0 && (
              <div className="flex items-center gap-1.5 min-w-0">
                <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <select
                  aria-label="Select employee"
                  value={selectedEmployeeId}
                  onChange={(e) => setSelectedEmployeeId(e.target.value)}
                  className="h-9 min-w-0 max-w-[240px] truncate whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-indigo-400 focus:outline-none"
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.empCode} — {emp.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

          {mode === "checklist" &&
            canReviewAll &&
            effectiveEmployeeId &&
            latestReminder && (
              <span className="h-9 px-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                <Bell className="w-3 h-3 text-amber-600 shrink-0" />
                <span>
                  Last reminded {formatShortDate(latestReminder.sentAt)}
                </span>
              </span>
            )}

          {mode === "checklist" &&
            canReviewAll &&
            effectiveEmployeeId &&
            pendingUploadItems.length > 0 && (
              <button
                type="button"
                disabled={sendingReminderKey !== null}
                onClick={() => handleSendReminder()}
                className="h-9 px-3 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition"
              >
                <BellRing className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>
                  {sendingReminderKey === "__ALL__"
                    ? "Sending..."
                    : "Send Reminder"}
                </span>
              </button>
            )}

          {canManageTemplates && !hideTemplateManager && (
            <button
              type="button"
              onClick={() =>
                mode === "configure"
                  ? setMode("checklist")
                  : openTemplateEditor()
              }
              className={`h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition ${
                mode === "configure"
                  ? "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  : "bg-slate-900 hover:bg-indigo-600 text-white"
              }`}
            >
              {mode === "configure" ? (
                <>
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Checklist</span>
                </>
              ) : (
                <>
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>Configure Checklist</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium flex items-center justify-between gap-2 ${
            banner.type === "error"
              ? "bg-rose-50 border-rose-200 text-rose-800"
              : "bg-emerald-50 border-emerald-200 text-emerald-800"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {banner.type === "error" ? (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            )}
            <span className="truncate">{banner.text}</span>
          </div>
          <button
            type="button"
            data-ro-keep="true"
            onClick={() => setBanner(null)}
            className="text-slate-400 hover:text-slate-700 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="py-8 text-center text-xs text-slate-500">
          Loading document checklist...
        </div>
      ) : mode === "configure" && canManageTemplates && !hideTemplateManager ? (
        /* =====================================================================
           MODE 2: CONFIGURE REQUIRED DOCUMENTS (TEMPLATE EDITOR)
           ===================================================================== */
        <div className="space-y-4">
          {/* Add custom document item form */}
          <form
            onSubmit={handleAddDraftItem}
            className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-indigo-600" />
                <span>Add Checklist Document Item</span>
              </div>
              <Link
                href="/documents?tab=configuration"
                className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>Manage Letterhead Templates →</span>
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Document Name *"
                className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900"
              />
              <input
                type="text"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Description / Instructions"
                className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-700"
              />
              <input
                type="text"
                list={`lifecycle-cat-${phase}`}
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="Category"
                className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-700"
              />
              <datalist id={`lifecycle-cat-${phase}`}>
                {categorySuggestions.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
              <select
                aria-label="Document Source"
                value={newSourceType}
                onChange={(e) => {
                  const val = e.target.value as LifecycleDocSourceType;
                  setNewSourceType(val);
                  if (
                    val === "COMPANY_LETTERHEAD" &&
                    !newStudioTemplateId &&
                    studioData?.templates[0]
                  ) {
                    setNewStudioTemplateId(studioData.templates[0].id);
                  }
                }}
                className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 whitespace-nowrap truncate focus:border-indigo-400 focus:outline-none"
              >
                <option value="EMPLOYEE_UPLOAD">Employee Upload</option>
                <option value="COMPANY_LETTERHEAD">
                  Company Letterhead (Document Studio)
                </option>
              </select>
            </div>

            {/* Letterhead-specific options row + submit */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
              <div className="flex flex-wrap items-center gap-3 min-w-0 flex-1">
                {newSourceType === "COMPANY_LETTERHEAD" && (
                  <>
                    <select
                      aria-label="Document Studio Template"
                      value={newStudioTemplateId}
                      onChange={(e) => setNewStudioTemplateId(e.target.value)}
                      className="h-9 min-w-[200px] max-w-[300px] px-3 rounded-xl border border-indigo-200 bg-white text-xs font-semibold text-indigo-950 whitespace-nowrap truncate focus:border-indigo-400 focus:outline-none"
                    >
                      {studioData?.templates &&
                      studioData.templates.length > 0 ? (
                        studioData.templates.map((tpl) => (
                          <option key={tpl.id} value={tpl.id}>
                            {tpl.name}
                          </option>
                        ))
                      ) : (
                        <option value="">
                          {studioLoading
                            ? "Loading Studio templates..."
                            : "Default Studio Template"}
                        </option>
                      )}
                    </select>

                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-900 cursor-pointer whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={newRequireEsign}
                        onChange={(e) => setNewRequireEsign(e.target.checked)}
                        className="rounded border-indigo-300 text-indigo-600"
                      />
                      <span>Require Employee E-Sign</span>
                    </label>
                  </>
                )}

                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={newRequired}
                    onChange={(e) => setNewRequired(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Required</span>
                </label>
              </div>

              <button
                type="submit"
                className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Item</span>
              </button>
            </div>
          </form>

          {/* Existing template items list */}
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden bg-white">
            {draftTemplates.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No checklist documents configured. Add an item above or reset to
                defaults.
              </div>
            ) : (
              draftTemplates.map((item) => {
                const isEditing = editingItemId === item.id;
                const isLetterhead = item.sourceType === "COMPANY_LETTERHEAD";
                const linkedStudioTpl = isLetterhead && studioData
                  ? findBestStudioTemplate(item, studioData.templates)
                  : undefined;

                return (
                  <div
                    key={item.id}
                    className="p-3.5 flex flex-col gap-2.5 hover:bg-slate-50/60"
                  >
                    {isEditing ? (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                          <input
                            type="text"
                            value={item.title}
                            onChange={(e) =>
                              handleUpdateDraftItem(item.id, {
                                title: e.target.value,
                              })
                            }
                            placeholder="Document Name *"
                            className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900"
                          />
                          <input
                            type="text"
                            value={item.description}
                            onChange={(e) =>
                              handleUpdateDraftItem(item.id, {
                                description: e.target.value,
                              })
                            }
                            placeholder="Description / Instructions"
                            className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-700"
                          />
                          <input
                            type="text"
                            list={`lifecycle-cat-${phase}`}
                            value={item.category}
                            onChange={(e) =>
                              handleUpdateDraftItem(item.id, {
                                category: e.target.value,
                              })
                            }
                            placeholder="Category"
                            className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-700"
                          />
                          <select
                            aria-label="Document Source"
                            value={item.sourceType || "EMPLOYEE_UPLOAD"}
                            onChange={(e) => {
                              const nextSource = e.target
                                .value as LifecycleDocSourceType;
                              handleUpdateDraftItem(item.id, {
                                sourceType: nextSource,
                                studioTemplateId:
                                  nextSource === "COMPANY_LETTERHEAD"
                                    ? item.studioTemplateId ||
                                      studioData?.templates[0]?.id ||
                                      ""
                                    : undefined,
                                requireEsign:
                                  nextSource === "COMPANY_LETTERHEAD"
                                    ? Boolean(item.requireEsign)
                                    : false,
                              });
                            }}
                            className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 whitespace-nowrap truncate"
                          >
                            <option value="EMPLOYEE_UPLOAD">
                              Employee Upload
                            </option>
                            <option value="COMPANY_LETTERHEAD">
                              Company Letterhead (Document Studio)
                            </option>
                          </select>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-3">
                            {isLetterhead && (
                              <>
                                <select
                                  aria-label="Document Studio Template"
                                  value={
                                    item.studioTemplateId ||
                                    linkedStudioTpl?.id ||
                                    ""
                                  }
                                  onChange={(e) =>
                                    handleUpdateDraftItem(item.id, {
                                      studioTemplateId: e.target.value,
                                    })
                                  }
                                  className="h-9 min-w-[200px] max-w-[300px] px-3 rounded-lg border border-indigo-200 bg-white text-xs font-semibold text-indigo-950 whitespace-nowrap truncate"
                                >
                                  {studioData?.templates &&
                                  studioData.templates.length > 0 ? (
                                    studioData.templates.map((tpl) => (
                                      <option key={tpl.id} value={tpl.id}>
                                        {tpl.name}
                                      </option>
                                    ))
                                  ) : (
                                    <option value="">
                                      Default Studio Template
                                    </option>
                                  )}
                                </select>

                                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-900 cursor-pointer whitespace-nowrap">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(item.requireEsign)}
                                    onChange={(e) =>
                                      handleUpdateDraftItem(item.id, {
                                        requireEsign: e.target.checked,
                                      })
                                    }
                                    className="rounded border-indigo-300 text-indigo-600"
                                  />
                                  <span>Require Employee E-Sign</span>
                                </label>

                                <Link
                                  href="/documents?tab=configuration"
                                  className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 whitespace-nowrap"
                                >
                                  Manage Letterhead Templates →
                                </Link>
                              </>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => setEditingItemId(null)}
                            className="h-8 px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                          >
                            Done
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold text-slate-900">
                              {item.title}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${
                                isLetterhead
                                  ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                  : "bg-slate-100 text-slate-600 border-slate-200"
                              }`}
                            >
                              {isLetterhead
                                ? "Company Letterhead"
                                : "Employee Upload"}
                            </span>
                            {isLetterhead && linkedStudioTpl && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-violet-50 text-violet-700 border border-violet-200 whitespace-nowrap">
                                Studio: {linkedStudioTpl.name}
                              </span>
                            )}
                            {isLetterhead && item.requireEsign && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">
                                E-Sign
                              </span>
                            )}
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${
                                item.required
                                  ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                  : "bg-slate-100 text-slate-600 border-slate-200"
                              }`}
                            >
                              {item.required ? "Required" : "Optional"}
                            </span>
                            {item.category && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600 whitespace-nowrap">
                                {item.category}
                              </span>
                            )}
                          </div>
                          {item.description && (
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {item.description}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateDraftItem(item.id, {
                                required: !item.required,
                              })
                            }
                            className="h-7 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 whitespace-nowrap cursor-pointer"
                          >
                            {item.required ? "Set Optional" : "Set Required"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingItemId(item.id)}
                            className="h-7 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveDraftItem(item.id)}
                            className="h-7 px-2 rounded-lg text-rose-600 hover:bg-rose-50 inline-flex items-center cursor-pointer"
                            title="Delete item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Template Editor Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset to Defaults</span>
            </button>

            <button
              type="button"
              disabled={savingTemplates}
              onClick={handleSaveTemplates}
              className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shadow-2xs cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>
                {savingTemplates ? "Saving..." : "Save Checklist Template"}
              </span>
            </button>
          </div>
        </div>
      ) : (
        /* =====================================================================
           MODE 1: EMPLOYEE CHECKLIST VIEW (SECTION A + SECTION B)
           ===================================================================== */
        <div className="space-y-5">
          {/* Employee Document Reminder Alert Banner */}
          {!canReviewAll && latestReminder && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/90 px-4 py-3 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
                <BellRing className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-amber-950">
                    Document Upload Reminder
                  </span>
                  <span className="text-[11px] font-medium text-amber-800">
                    From {latestReminder.sentBy || "HR"} ·{" "}
                    {formatShortDate(latestReminder.sentAt)}
                  </span>
                </div>
                {latestReminder.message && (
                  <p className="text-xs text-amber-900 leading-relaxed">
                    {latestReminder.message}
                  </p>
                )}
                {latestReminder.docTitles.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {latestReminder.docTitles.map((title, idx) => (
                      <span
                        key={`${title}-${idx}`}
                        className="px-2 py-0.5 rounded-full bg-white border border-amber-200 text-amber-900 text-[10px] font-semibold whitespace-nowrap"
                      >
                        {title}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Progress Summary Bar */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-800">
                {progress.requiredUploaded} of {progress.requiredTotal} Required
                Documents Completed ·{" "}
                <span className="text-emerald-700">
                  {progress.verifiedCount} Verified / Issued
                </span>
              </span>
              <span className="font-bold text-indigo-700">{progress.pct}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-200/80 overflow-hidden">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                style={{ width: `${progress.pct}%` }}
              />
            </div>
          </div>

          {!effectiveEmployeeId ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
              {canReviewAll
                ? "No active employees found to display checklist submissions."
                : "Your account is not linked to an employee profile yet. Contact HR to enable document uploads."}
            </div>
          ) : (
            <div className="space-y-5">
              {/* ===============================================================
                  SECTION A: COMPANY-ISSUED LETTERHEAD DOCUMENTS
                  =============================================================== */}
              {letterheadItems.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                          Company-Issued Letterhead Documents
                        </h4>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 whitespace-nowrap">
                          {letterheadItems.length}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Auto-generated on company letterhead from each
                        employee&apos;s gender, name, joining date, position
                        &amp; profile via Document Studio.
                      </p>
                    </div>
                  </div>

                  <div className="divide-y divide-indigo-100/80 rounded-xl border border-indigo-200/70 overflow-hidden bg-white">
                    {letterheadItems.map((item) => {
                      const sub = submissionByDocKey.get(item.id);
                      const isIssued = Boolean(
                        sub &&
                          (sub.sentAt ||
                            sub.issuedDocumentId ||
                            sub.status === "VERIFIED" ||
                            sub.status === "UPLOADED")
                      );
                      const matchedStudioTpl = studioData
                        ? findBestStudioTemplate(item, studioData.templates)
                        : undefined;
                      const studioTemplateId =
                        item.studioTemplateId || matchedStudioTpl?.id || "";

                      return (
                        <div
                          key={item.id}
                          className="p-3.5 bg-gradient-to-r from-indigo-50/25 via-white to-white"
                        >
                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                            {/* Left: Title, Studio badge, E-Sign pill, status & metadata */}
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <FileSignature className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                <span className="text-xs sm:text-sm font-bold text-slate-900">
                                  {item.title}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${
                                    item.required
                                      ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                      : "bg-slate-100 text-slate-600 border-slate-200"
                                  }`}
                                >
                                  {item.required ? "Required" : "Optional"}
                                </span>
                                {matchedStudioTpl && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-violet-50 text-violet-700 border border-violet-200 whitespace-nowrap">
                                    Studio: {matchedStudioTpl.name}
                                  </span>
                                )}
                                {item.requireEsign && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 inline-flex items-center gap-0.5 whitespace-nowrap">
                                    <PenTool className="w-2.5 h-2.5" />
                                    <span>E-Sign</span>
                                  </span>
                                )}
                                {isIssued ? (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                                    {canReviewAll
                                      ? "Sent to Employee"
                                      : "Issued"}
                                  </span>
                                ) : (
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${
                                      canReviewAll
                                        ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                        : "bg-slate-100 text-slate-600 border-slate-200"
                                    }`}
                                  >
                                    {canReviewAll
                                      ? "Ready to Issue"
                                      : "Pending from HR"}
                                  </span>
                                )}
                              </div>

                              {item.description && (
                                <p className="text-xs text-slate-500">
                                  {item.description}
                                </p>
                              )}

                              {isIssued && sub && (
                                <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                  {sub.refNumber && (
                                    <span className="font-semibold text-indigo-700">
                                      Ref: {sub.refNumber}
                                    </span>
                                  )}
                                  {(sub.sentAt || sub.uploadedAt) && (
                                    <span>
                                      · Sent{" "}
                                      {(sub.sentAt || sub.uploadedAt).slice(
                                        0,
                                        10
                                      )}
                                    </span>
                                  )}
                                  {sub.sentBy && (
                                    <span className="text-emerald-700 font-medium">
                                      · By {sub.sentBy}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Right: Actions */}
                            <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0">
                              {canReviewAll ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={studioLoading || !studioData}
                                    onClick={() =>
                                      openLetterheadPreviewModal(item)
                                    }
                                    className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shadow-2xs cursor-pointer"
                                  >
                                    <Send className="w-3.5 h-3.5" />
                                    <span>View &amp; Send</span>
                                  </button>

                                  <Link
                                    href={buildStudioDeepLink(
                                      studioTemplateId,
                                      effectiveEmployeeId
                                    )}
                                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5 text-indigo-500" />
                                    <span>Edit in Studio</span>
                                  </Link>

                                  {isIssued && sub?.fileDataUrl && (
                                    <button
                                      type="button"
                                      data-ro-keep="true"
                                      onClick={() => setPreviewSub(sub)}
                                      className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>View Sent</span>
                                    </button>
                                  )}
                                </>
                              ) : isIssued && sub?.fileDataUrl ? (
                                <>
                                  <button
                                    type="button"
                                    data-ro-keep="true"
                                    onClick={() => setPreviewSub(sub)}
                                    className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>View</span>
                                  </button>
                                  <button
                                    type="button"
                                    data-ro-keep="true"
                                    onClick={() => handleDownload(sub)}
                                    className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>Download</span>
                                  </button>
                                </>
                              ) : (
                                <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap">
                                  Awaiting HR issue
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ===============================================================
                  SECTION B: EMPLOYEE-UPLOADED DOCUMENTS
                  =============================================================== */}
              {uploadItems.length > 0 && (
                <div className="space-y-2.5">
                  {letterheadItems.length > 0 && (
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Upload className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                        <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                          Employee-Uploaded Documents
                        </h4>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
                          {uploadItems.length}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Documents submitted by the employee for HR review and
                        verification.
                      </p>
                    </div>
                  )}

                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden bg-white">
                    {uploadItems.map((item) => {
                      const sub = submissionByDocKey.get(item.id);
                      const status: LifecycleDocStatus =
                        sub?.status || "PENDING";
                      const badge = getStatusBadge(status);
                      const isUploading = uploadingKey === item.id;
                      const isBusy = sub ? reviewingId === sub.id : false;
                      const canUploadThis =
                        canReviewAll || status !== "VERIFIED";

                      return (
                        <div key={item.id} className="p-3.5 space-y-2.5">
                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                            {/* Left: Title, badges, instructions, file info */}
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <FileText className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                <span className="text-xs sm:text-sm font-bold text-slate-900">
                                  {item.title}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${
                                    item.required
                                      ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                      : "bg-slate-100 text-slate-600 border-slate-200"
                                  }`}
                                >
                                  {item.required ? "Required" : "Optional"}
                                </span>
                                {item.category && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600 whitespace-nowrap">
                                    {item.category}
                                  </span>
                                )}
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${badge.cls}`}
                                >
                                  {badge.label}
                                </span>
                              </div>

                              {item.description && (
                                <p className="text-xs text-slate-500">
                                  {item.description}
                                </p>
                              )}

                              {sub && (
                                <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                  <span className="font-medium text-slate-700 truncate max-w-[260px]">
                                    {sub.fileName}
                                  </span>
                                  {sub.uploadedAt && (
                                    <span>
                                      · Uploaded {sub.uploadedAt.slice(0, 10)}
                                    </span>
                                  )}
                                  {sub.status === "VERIFIED" &&
                                    sub.verifiedBy && (
                                      <span className="text-emerald-700 font-medium">
                                        · Verified by {sub.verifiedBy}
                                      </span>
                                    )}
                                </div>
                              )}

                              {sub?.status === "REUPLOAD_REQUIRED" &&
                                sub.reviewerNote && (
                                  <div className="mt-1 px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-800 font-medium">
                                    Reviewer Note: {sub.reviewerNote}
                                  </div>
                                )}
                            </div>

                            {/* Right: Actions (all single-line whitespace-nowrap) */}
                            <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0">
                              {canUploadThis && (
                                <button
                                  type="button"
                                  data-ro-keep="true"
                                  disabled={isUploading}
                                  onClick={() =>
                                    triggerUpload(item.id, item.title)
                                  }
                                  className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                                    sub
                                      ? "border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                                      : "bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs"
                                  }`}
                                >
                                  <Upload className="w-3.5 h-3.5" />
                                  <span>
                                    {isUploading
                                      ? "Uploading..."
                                      : sub
                                      ? "Replace"
                                      : "Upload"}
                                  </span>
                                </button>
                              )}

                              {canReviewAll &&
                                (status === "PENDING" ||
                                  status === "REUPLOAD_REQUIRED") && (
                                  <button
                                    type="button"
                                    disabled={sendingReminderKey !== null}
                                    onClick={() => handleSendReminder(item)}
                                    className="h-8 px-2.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-800 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                    title={`Send reminder for ${item.title}`}
                                  >
                                    <Bell className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                    <span>
                                      {sendingReminderKey === item.id
                                        ? "Sending..."
                                        : "Remind"}
                                    </span>
                                  </button>
                                )}

                              {sub && (
                                <>
                                  <button
                                    type="button"
                                    data-ro-keep="true"
                                    onClick={() => setPreviewSub(sub)}
                                    className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>View</span>
                                  </button>

                                  <button
                                    type="button"
                                    data-ro-keep="true"
                                    onClick={() => handleDownload(sub)}
                                    className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>Download</span>
                                  </button>

                                  {canReviewAll &&
                                    sub.status !== "VERIFIED" && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() =>
                                          handleReview(sub.id, "VERIFIED")
                                        }
                                        className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                      >
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        <span>Verify</span>
                                      </button>
                                    )}

                                  {canReviewAll && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => {
                                        setReuploadPromptId(
                                          reuploadPromptId === sub.id
                                            ? null
                                            : sub.id
                                        );
                                        setReuploadNote(sub.reviewerNote || "");
                                      }}
                                      className="h-8 px-2.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                      <span>Re-upload</span>
                                    </button>
                                  )}

                                  {(canReviewAll ||
                                    sub.status !== "VERIFIED") && (
                                    <button
                                      type="button"
                                      data-ro-keep="true"
                                      disabled={isBusy}
                                      onClick={() =>
                                        handleDeleteSubmission(sub)
                                      }
                                      className="h-8 px-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center cursor-pointer"
                                      title="Remove uploaded file"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>

                          {/* Inline Re-upload Note Prompt (Admin/Manager) */}
                          {sub &&
                            reuploadPromptId === sub.id &&
                            canReviewAll && (
                              <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3 flex flex-col sm:flex-row sm:items-center gap-2">
                                <input
                                  type="text"
                                  value={reuploadNote}
                                  onChange={(e) =>
                                    setReuploadNote(e.target.value)
                                  }
                                  placeholder="Optional note for employee (e.g., scan is blurry or missing back side)..."
                                  className="h-8 flex-1 min-w-0 px-3 rounded-lg border border-rose-200 bg-white text-xs text-slate-800"
                                />
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleReview(
                                        sub.id,
                                        "REUPLOAD_REQUIRED",
                                        reuploadNote
                                      )
                                    }
                                    className="h-8 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                                  >
                                    Request Re-upload
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReuploadPromptId(null);
                                      setReuploadNote("");
                                    }}
                                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 text-xs font-medium whitespace-nowrap cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          AUTO-GENERATED LETTERHEAD PREVIEW & SEND MODAL
          ===================================================================== */}
      {letterheadModalItem && (
        <div className="fixed inset-0 z-[70] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl overflow-hidden flex flex-col max-h-[92vh]">
            {/* Modal Header */}
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 bg-white">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <FileSignature className="w-4 h-4 text-indigo-600 shrink-0" />
                  <h4 className="text-sm font-bold text-slate-900 truncate">
                    {letterheadModalItem.title}
                  </h4>
                  {activeLetterheadPreview?.refNumber && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 whitespace-nowrap">
                      Ref: {activeLetterheadPreview.refNumber}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                  {activeLetterheadPreview
                    ? `Auto-populated for ${
                        activeLetterheadPreview.recipient.name || "Employee"
                      }${
                        activeLetterheadPreview.recipient.empCode
                          ? ` (${activeLetterheadPreview.recipient.empCode})`
                          : ""
                      } · Template: ${
                        activeLetterheadPreview.studioTemplate.name
                      }`
                    : "Preparing live company letterhead preview..."}
                </p>
              </div>
              <button
                type="button"
                data-ro-keep="true"
                onClick={() => setLetterheadModalItem(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Live A4 Letterhead Preview Body */}
            <div className="p-4 sm:p-5 bg-slate-100/90 overflow-y-auto flex-1">
              {activeLetterheadPreview && studioData ? (
                <A4ScaledPreview maxScale={0.95} showStatusFooter>
                  <DocumentLetterheadSheet
                    sheetRef={letterheadSheetRef}
                    letterhead={activeLetterheadPreview.letterhead}
                    orgLogoUrl={studioData.organization?.companyLogo || null}
                    documentTitle={activeLetterheadPreview.renderedTitle}
                    subjectLine={activeLetterheadPreview.renderedSubject}
                    refNumber={activeLetterheadPreview.refNumber}
                    issueDate={activeLetterheadPreview.todayISO}
                    recipient={activeLetterheadPreview.recipient}
                    honorific={activeLetterheadPreview.honorific}
                    showRecipientBlock={
                      activeLetterheadPreview.studioTemplate.showRecipientBlock
                    }
                    showCandidateAcceptance={
                      activeLetterheadPreview.studioTemplate
                        .showCandidateAcceptance || modalRequireEsign
                    }
                    allowRecipientESign={modalRequireEsign}
                    acceptanceLabel={
                      activeLetterheadPreview.studioTemplate.acceptanceLabel
                    }
                    renderedBody={activeLetterheadPreview.renderedBody}
                    headingStyle={
                      activeLetterheadPreview.studioTemplate.headingStyle
                    }
                    showSignatoryBlock={
                      activeLetterheadPreview.studioTemplate.showSignatoryBlock
                    }
                    signatureId={
                      activeLetterheadPreview.studioTemplate.signatureId ||
                      undefined
                    }
                    stampId={
                      activeLetterheadPreview.studioTemplate.stampId ||
                      undefined
                    }
                  />
                </A4ScaledPreview>
              ) : (
                <div className="py-16 text-center space-y-2">
                  <AlertCircle className="w-8 h-8 text-amber-500 mx-auto" />
                  <p className="text-xs font-medium text-slate-600">
                    {studioError ||
                      "Document Studio letterhead or template could not be loaded."}
                  </p>
                </div>
              )}
            </div>

            {/* Modal Footer Bar */}
            <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={modalRequireEsign}
                  onChange={(e) => setModalRequireEsign(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Require Employee E-Sign</span>
              </label>

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                {activeLetterheadPreview && (
                  <Link
                    href={buildStudioDeepLink(
                      activeLetterheadPreview.studioTemplate.id,
                      effectiveEmployeeId
                    )}
                    className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Edit in Document Studio</span>
                  </Link>
                )}

                <button
                  type="button"
                  disabled={!activeLetterheadPreview}
                  onClick={() =>
                    printLetterheadSheetAsA4(
                      letterheadSheetRef.current,
                      activeLetterheadPreview?.renderedTitle ||
                        letterheadModalItem.title
                    )
                  }
                  className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print / PDF</span>
                </button>

                <button
                  type="button"
                  disabled={sendingLetterhead || !activeLetterheadPreview}
                  onClick={handleSendLetterheadToEmployee}
                  className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shadow-2xs cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {sendingLetterhead ? "Sending..." : "Send to Employee"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Inline Preview Modal (Uploaded files & Issued HTML letterheads) */}
      {previewSub && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-slate-900 truncate">
                  {previewSub.docTitle}
                </h4>
                <p className="text-[11px] text-slate-500 truncate">
                  {previewSub.refNumber
                    ? `Ref: ${previewSub.refNumber} · `
                    : ""}
                  {previewSub.fileName}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={() => handleDownload(previewSub)}
                  className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={() => setPreviewSub(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 bg-slate-50 overflow-auto flex-1">
              {isPreviewImage(previewSub) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewSub.fileDataUrl}
                  alt={previewSub.docTitle}
                  className="max-h-[70vh] mx-auto rounded-xl object-contain shadow-xs bg-white"
                />
              ) : isPreviewPdf(previewSub) || isPreviewHtml(previewSub) ? (
                <iframe
                  src={previewSub.fileDataUrl}
                  title={previewSub.docTitle}
                  className="w-full h-[72vh] rounded-xl border border-slate-200 bg-white"
                />
              ) : (
                <div className="py-12 text-center space-y-3">
                  <FileText className="w-10 h-10 text-slate-300 mx-auto" />
                  <p className="text-xs text-slate-600">
                    Preview is not available for this file type. Use Download to
                    open it locally.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useWorkspaceSession } from "@/components/AppShell";
import DocumentLetterheadSheet from "@/components/DocumentLetterheadSheet";
import DocumentStudioEmailModal from "@/components/DocumentStudioEmailModal";
import ResponsiveModal from "@/components/ResponsiveModal";
import A4ScaledPreview from "@/components/A4ScaledPreview";
import RichBodyFormatToolbar from "@/components/RichBodyFormatToolbar";
import ImportedHtmlEditor from "@/components/ImportedHtmlEditor";
import { InfoTooltip } from "@/components/InfoTooltip";
import { DOCUMENT_CATEGORIES, type DocumentCategoryKey } from "@/lib/rbac";
import {
  buildReplacementMap,
  buildAutoRefNumber,
  buildStandaloneDocumentHtmlDataUrl,
  printLetterheadSheetAsA4,
  renderTemplateString,
  resolveDefaultLetterheadItem,
  resolveGenderPronouns,
  resolveSignAssets,
  type DocumentTemplate,
  type FemaleMaritalMode,
  type GenderPronounMode,
  type LetterheadConfig,
  type LetterheadTemplateItem,
  type AssetPlacement,
  type OrganizationIdentity,
  type RecipientProfile,
} from "@/lib/document-studio";
import {
  downloadLetterheadSheetAsPdf,
  renderLetterheadElementToPdf,
} from "@/lib/pdf-export";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  Eye,
  FilePlus2,
  FileUp,
  FolderCheck,
  History,
  Layers,
  Loader2,
  Mail,
  Maximize2,
  Minimize2,
  PenTool,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";

const STUDIO_PLACEHOLDER_CHIPS: Array<{ token: string; label: string }> = [
  { token: "{{employee_name}}", label: "Employee Name" },
  { token: "{{emp_code}}", label: "Emp Code" },
  { token: "{{designation}}", label: "Designation" },
  { token: "{{department}}", label: "Department" },
  { token: "{{joining_date}}", label: "Joining Date" },
  { token: "{{monthly_salary}}", label: "Monthly Salary" },
  { token: "{{annual_ctc}}", label: "Annual CTC" },
  { token: "{{company_name}}", label: "Company Name" },
  { token: "{{company_gstin}}", label: "Company GSTIN" },
  { token: "{{company_cin}}", label: "Company CIN" },
  { token: "{{he_she}}", label: "he/she" },
  { token: "{{his_her}}", label: "his/her" },
  { token: "{{mr_ms}}", label: "Mr./Ms." },
  { token: "{{issue_date}}", label: "Issue Date" },
  { token: "{{ref_number}}", label: "Ref Number" },
];

interface IssuedDocHistoryItem {
  id: string;
  employeeId: string;
  category: string;
  title: string;
  description: string | null;
  fileName: string;
  requiresESign: boolean;
  eSignStatus: string;
  eSignedAt: string | null;
  createdAt: string;
}

interface StudioDraftPayload {
  manualBodyOverride: string | null;
  customValues: Record<string, string>;
  updatedAt: string;
}

interface RoleOption {
  roleName: string;
  label: string;
}

interface Props {
  isReadOnly: boolean;
  organization: OrganizationIdentity;
  letterhead: LetterheadConfig;
  letterheadTemplates?: LetterheadTemplateItem[];
  defaultLetterheadId?: string;
  initialSelectedLetterheadId?: string;
  onConsumedInitialLetterheadId?: () => void;
  initialTemplateId?: string;
  initialEmployeeId?: string;
  templates: DocumentTemplate[];
  recipients: RecipientProfile[];
  roles: RoleOption[];
  onSavedToVault?: () => void;
  onRefreshProfiles?: () => void;
  onOpenConfigModal?: () => void;
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function DocumentStudioPanel({
  isReadOnly,
  organization,
  letterhead: defaultLetterheadProp,
  letterheadTemplates = [],
  defaultLetterheadId = "",
  initialSelectedLetterheadId = "",
  onConsumedInitialLetterheadId,
  initialTemplateId = "",
  initialEmployeeId = "",
  templates,
  recipients,
  roles,
  onSavedToVault,
  onRefreshProfiles,
  onOpenConfigModal,
}: Props) {
  const [selectedCategoryBadge, setSelectedCategoryBadge] =
    useState<string>("ALL");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    () => templates[0]?.id || "tpl_nda"
  );
  const [studioMode, setStudioMode] = useState<"TEMPLATE" | "IMPORT_FILE">(
    "TEMPLATE"
  );

  // Imported PDF / Word (.docx, .doc) Into Letterhead State
  const [importingFile, setImportingFile] = useState(false);
  const [importedFileName, setImportedFileName] = useState<string>("");
  const [importedFormat, setImportedFormat] = useState<string>("");
  const [importedTitle, setImportedTitle] = useState<string>(
    "Imported Letterhead Document"
  );
  const [importedVaultCategory, setImportedVaultCategory] =
    useState<DocumentCategoryKey>("OTHER_DOC");
  const [originalImportedBlocks, setOriginalImportedBlocks] = useState<
    string[]
  >([]);
  const [importedBlocks, setImportedBlocks] = useState<string[]>([]);
  const [impShowRef, setImpShowRef] = useState<boolean>(false);
  const [impShowDate, setImpShowDate] = useState<boolean>(false);
  const [impShowHeading, setImpShowHeading] = useState<boolean>(false);
  const [impShowRecipient, setImpShowRecipient] = useState<boolean>(false);
  const [impShowSignatory, setImpShowSignatory] = useState<boolean>(true);

  // Recipient Mode: DIRECTORY (Employee / Any Role User) vs EXTERNAL (Candidate / Custom)
  const [recipientMode, setRecipientMode] = useState<"DIRECTORY" | "EXTERNAL">(
    "DIRECTORY"
  );
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [personSearch, setPersonSearch] = useState<string>("");
  const [selectedRecipientKey, setSelectedRecipientKey] = useState<string>(
    () => recipients[0]?.key || ""
  );

  // Gender & Female Marital Honorific Switchers
  const [genderMode, setGenderMode] = useState<GenderPronounMode>("AUTO");
  const [femaleMaritalMode, setFemaleMaritalMode] =
    useState<FemaleMaritalMode>("AUTO");
  const prevSelectionIdentityRef = useRef<string>("");
  const consumedInitialTemplateRef = useRef<string>("");
  const consumedInitialEmployeeRef = useRef<string>("");
  const finalBodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const letterSheetRef = useRef<HTMLDivElement | null>(null);

  // Editable Profile Overrides for the active document
  const [draftProfile, setDraftProfile] = useState<Partial<RecipientProfile>>(
    {}
  );

  // Document Meta & Template Custom Fields
  const [issueDate, setIssueDate] = useState<string>(todayISO);
  const [refNumber, setRefNumber] = useState<string>("");
  const [refMode, setRefMode] = useState<"AUTO" | "MANUAL">("AUTO");
  // Per-document signature / stamp choice & independent placement per selected asset
  const [docSignatureId, setDocSignatureId] = useState<string>("");
  const [docStampId, setDocStampId] = useState<string>("");
  const [docSigPlacementsById, setDocSigPlacementsById] = useState<
    Record<string, AssetPlacement>
  >({});
  const [docStampPlacementsById, setDocStampPlacementsById] = useState<
    Record<string, AssetPlacement>
  >({});
  const [docAllowESign, setDocAllowESign] = useState<boolean>(false);
  const [docAllowedESignRoles, setDocAllowedESignRoles] = useState<string[]>(
    []
  );
  const [docAcceptanceLabel, setDocAcceptanceLabel] = useState<string>(
    "Accepted & Signed By Recipient"
  );
  const [customValues, setCustomValues] = useState<Record<string, string>>({});

  // Optional Manual Final Text Override
  const [viewMode, setViewMode] = useState<"PREVIEW" | "EDIT_TEXT">("PREVIEW");
  const [manualBodyOverride, setManualBodyOverride] = useState<string | null>(
    null
  );
  const [mobilePane, setMobilePane] = useState<"EDIT" | "PREVIEW">("EDIT");
  const [showPlaceholderChips, setShowPlaceholderChips] = useState(true);

  // Draft auto-save state
  const [hasSavedDraft, setHasSavedDraft] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const suppressNextDraftSaveRef = useRef(true);
  const draftDefaultsRef = useRef<Record<string, string>>({});

  // Issued Document Version History & Revision state
  const [employeeDocHistory, setEmployeeDocHistory] = useState<
    IssuedDocHistoryItem[]
  >([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyRefreshTick, setHistoryRefreshTick] = useState(0);
  const [revisionNumber, setRevisionNumber] = useState<number | null>(null);

  // Bulk Issue Modal state
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkDeptFilter, setBulkDeptFilter] = useState<string>("ALL");
  const [bulkSearch, setBulkSearch] = useState<string>("");
  const [bulkSelectedKeys, setBulkSelectedKeys] = useState<string[]>([]);
  const [bulkRequireESign, setBulkRequireESign] = useState(false);
  const [bulkIssuing, setBulkIssuing] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{
    done: number;
    total: number;
    succeeded: number;
    failed: number;
    currentName: string;
  } | null>(null);

  // Direct Email Delivery Modal state
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [emailHtmlDataUrl, setEmailHtmlDataUrl] = useState("");
  const [emailFileName, setEmailFileName] = useState("document.html");

  // Saving to Employee Vault state
  const [savingVault, setSavingVault] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!isFullScreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (
          bulkModalOpen ||
          emailModalOpen ||
          document.querySelector('[data-studio-config-modal="true"]')
        ) {
          return;
        }
        setIsFullScreen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isFullScreen, bulkModalOpen, emailModalOpen]);

  const badgeFilters = useMemo(() => {
    const set = new Set<string>();
    for (const t of templates) {
      if (t.badge) set.add(t.badge);
    }
    return ["ALL", ...Array.from(set)];
  }, [templates]);

  const filteredTemplates = useMemo(() => {
    if (selectedCategoryBadge === "ALL") return templates;
    return templates.filter((t) => t.badge === selectedCategoryBadge);
  }, [templates, selectedCategoryBadge]);

  const activeTemplate = useMemo(
    () =>
      templates.find((t) => t.id === selectedTemplateId) ||
      filteredTemplates[0] ||
      templates[0],
    [templates, filteredTemplates, selectedTemplateId]
  );

  const [selectedLetterheadId, setSelectedLetterheadId] = useState<string>(
    () => initialSelectedLetterheadId || ""
  );

  useEffect(() => {
    if (initialSelectedLetterheadId) {
      setSelectedLetterheadId(initialSelectedLetterheadId);
      onConsumedInitialLetterheadId?.();
    }
  }, [initialSelectedLetterheadId, onConsumedInitialLetterheadId]);

  // Deep-link pre-selection for templateId (e.g. from Onboarding/Offboarding checklist)
  useEffect(() => {
    if (!initialTemplateId || consumedInitialTemplateRef.current === initialTemplateId) {
      return;
    }
    const matched = templates.find((t) => t.id === initialTemplateId);
    if (matched) {
      consumedInitialTemplateRef.current = initialTemplateId;
      setSelectedCategoryBadge("ALL");
      setSelectedTemplateId(matched.id);
      setStudioMode("TEMPLATE");
    }
  }, [initialTemplateId, templates]);

  // Deep-link pre-selection for employeeId (e.g. from Onboarding/Offboarding checklist)
  useEffect(() => {
    if (!initialEmployeeId || consumedInitialEmployeeRef.current === initialEmployeeId) {
      return;
    }
    const matched = recipients.find(
      (r) =>
        r.employeeId === initialEmployeeId ||
        r.key === initialEmployeeId ||
        r.key === `emp:${initialEmployeeId}`
    );
    if (matched) {
      consumedInitialEmployeeRef.current = initialEmployeeId;
      setRecipientMode("DIRECTORY");
      setSelectedRecipientKey(matched.key);
    }
  }, [initialEmployeeId, recipients]);

  const lhTemplatesList = useMemo<LetterheadTemplateItem[]>(() => {
    if (letterheadTemplates.length > 0) return letterheadTemplates;
    return [
      {
        id: "__ORG_DEFAULT__",
        name: "Organization Default Letterhead",
        description: "",
        isDefault: true,
        config: defaultLetterheadProp,
      },
    ];
  }, [letterheadTemplates, defaultLetterheadProp]);

  const { organizations: sessionOrgs, activeOrganizationId } = useWorkspaceSession();

  const resolvedLetterheadMeta = useMemo<{
    item: LetterheadTemplateItem;
    source: "ONE_TIME" | "TEMPLATE_PREF" | "ORG_DEFAULT";
  }>(() => {
    if (selectedLetterheadId) {
      const explicit = lhTemplatesList.find(
        (t) => t.id === selectedLetterheadId
      );
      if (explicit) {
        return { item: explicit, source: "ONE_TIME" };
      }
    }
    if (studioMode === "TEMPLATE" && activeTemplate?.letterheadId) {
      const preferred = lhTemplatesList.find(
        (t) => t.id === activeTemplate.letterheadId
      );
      if (preferred) {
        return { item: preferred, source: "TEMPLATE_PREF" };
      }
    }
    const orgDef =
      (defaultLetterheadId
        ? lhTemplatesList.find((t) => t.id === defaultLetterheadId)
        : undefined) ||
      lhTemplatesList.find((t) => t.isActiveOrgDefault) ||
      resolveDefaultLetterheadItem(lhTemplatesList, activeOrganizationId) ||
      lhTemplatesList[0];
    return { item: orgDef, source: "ORG_DEFAULT" };
  }, [
    selectedLetterheadId,
    lhTemplatesList,
    studioMode,
    activeTemplate,
    defaultLetterheadId,
    activeOrganizationId,
  ]);

  const letterhead = resolvedLetterheadMeta.item.config;

  const filteredRecipients = useMemo(() => {
    return recipients.filter((r) => {
      if (roleFilter !== "ALL" && r.role !== roleFilter) return false;
      if (
        personSearch.trim() &&
        !`${r.name} ${r.empCode} ${r.designation} ${r.department} ${r.roleLabel}`
          .toLowerCase()
          .includes(personSearch.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [recipients, roleFilter, personSearch]);

  const selectedDirectoryPerson = useMemo(
    () =>
      recipients.find((r) => r.key === selectedRecipientKey) ||
      filteredRecipients[0] ||
      null,
    [recipients, filteredRecipients, selectedRecipientKey]
  );

  // Sync draftProfile whenever selected directory person or mode changes
  useEffect(() => {
    const selectionIdentity =
      recipientMode === "DIRECTORY"
        ? `DIR:${selectedDirectoryPerson?.key || ""}`
        : "EXTERNAL";
    const personSwitched =
      prevSelectionIdentityRef.current !== selectionIdentity;
    prevSelectionIdentityRef.current = selectionIdentity;

    if (recipientMode === "DIRECTORY" && selectedDirectoryPerson) {
      setDraftProfile({ ...selectedDirectoryPerson });
      if (personSwitched) {
        setGenderMode("AUTO");
        setFemaleMaritalMode("AUTO");
      }
    } else if (recipientMode === "EXTERNAL" && personSwitched) {
      setDraftProfile({
        employeeId: null,
        empCode: "CANDIDATE",
        name: "",
        firstName: "",
        lastName: "",
        role: "CANDIDATE",
        roleLabel: "Candidate / Intern",
        gender: "Male",
        maritalStatus: "Single",
        designation: "Software Engineer",
        department: "Engineering",
        employeeType: "Permanent",
        workType: "On-Site",
        shiftName: "General Shift",
        workLocation: letterhead.jurisdictionCity || "Head Office",
        managerName: "Reporting Manager",
        joinDate: todayISO(),
        monthlySalary: 50000,
        basicSalary: 25000,
        hraSalary: 15000,
        specialAllowance: 10000,
        address: "",
      });
      setGenderMode("AUTO");
      setFemaleMaritalMode("AUTO");
    }
  }, [recipientMode, selectedDirectoryPerson, letterhead.jurisdictionCity]);

  const draftStorageKey = `samanvay_studio_draft:${selectedTemplateId}:${selectedRecipientKey}`;

  const autoRefNumber = buildAutoRefNumber(
    activeTemplate?.refPrefix,
    issueDate,
    (recipientMode === "DIRECTORY" ? selectedDirectoryPerson?.empCode : "NEW") ||
      "001"
  );
  useEffect(() => {
    if (refMode === "AUTO") setRefNumber(autoRefNumber);
  }, [refMode, autoRefNumber]);

  // Sync template custom fields, restore any saved draft, & reset revision state on template/person change
  useEffect(() => {
    if (!activeTemplate) return;
    // New template / person → go back to auto-generated Ref No. & clear revision marker
    setRefMode("AUTO");
    setRevisionNumber(null);
    setDocSignatureId("");
    setDocStampId("");
    setDocAllowESign(Boolean(activeTemplate.allowRecipientESign));
    setDocAllowedESignRoles(
      Array.isArray(activeTemplate.allowedESignRoles)
        ? [...activeTemplate.allowedESignRoles]
        : []
    );
    setDocAcceptanceLabel(
      activeTemplate.acceptanceLabel || "Accepted & Signed By Recipient"
    );

    const defaults: Record<string, string> = {};
    for (const f of activeTemplate.customFields || []) {
      if (f.type === "date" && !f.defaultValue) {
        defaults[f.key] = todayISO();
      } else {
        defaults[f.key] = f.defaultValue || "";
      }
    }
    draftDefaultsRef.current = defaults;
    suppressNextDraftSaveRef.current = true;

    let restored = false;
    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(draftStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<StudioDraftPayload>;
          const hasBody = typeof parsed.manualBodyOverride === "string";
          const savedCustom =
            parsed.customValues && typeof parsed.customValues === "object"
              ? parsed.customValues
              : {};
          const hasCustomDiff = Object.keys(savedCustom).some(
            (k) => (savedCustom[k] ?? "") !== (defaults[k] ?? "")
          );
          if (hasBody || hasCustomDiff) {
            setCustomValues({ ...defaults, ...savedCustom });
            setManualBodyOverride(hasBody ? parsed.manualBodyOverride! : null);
            setHasSavedDraft(true);
            setDraftSavedAt(parsed.updatedAt || null);
            restored = true;
          }
        }
      } catch {
        // Ignore malformed localStorage entries
      }
    }

    if (!restored) {
      setCustomValues(defaults);
      setManualBodyOverride(null);
      setHasSavedDraft(false);
      setDraftSavedAt(null);
    }
  }, [activeTemplate, recipientMode, selectedDirectoryPerson, draftStorageKey]);

  // Debounced auto-save (~400ms) for manualBodyOverride & customValues
  useEffect(() => {
    if (studioMode !== "TEMPLATE" || !activeTemplate) return;
    if (suppressNextDraftSaveRef.current) {
      suppressNextDraftSaveRef.current = false;
      return;
    }
    const defaults = draftDefaultsRef.current;
    const hasCustomDiff = Object.keys(customValues).some(
      (k) => (customValues[k] ?? "") !== (defaults[k] ?? "")
    );
    const hasChanges = manualBodyOverride !== null || hasCustomDiff;

    const timer = window.setTimeout(() => {
      try {
        if (!hasChanges) {
          window.localStorage.removeItem(draftStorageKey);
          setHasSavedDraft(false);
          setDraftSavedAt(null);
          return;
        }
        const nowIso = new Date().toISOString();
        const payload: StudioDraftPayload = {
          manualBodyOverride,
          customValues,
          updatedAt: nowIso,
        };
        window.localStorage.setItem(draftStorageKey, JSON.stringify(payload));
        setHasSavedDraft(true);
        setDraftSavedAt(nowIso);
      } catch {
        // Ignore storage quota errors
      }
    }, 400);

    return () => window.clearTimeout(timer);
  }, [
    manualBodyOverride,
    customValues,
    draftStorageKey,
    studioMode,
    activeTemplate,
  ]);

  // Fetch issued document history for selected directory employee
  useEffect(() => {
    const empId = recipientMode === "DIRECTORY" ? draftProfile.employeeId : null;
    if (!empId) {
      setEmployeeDocHistory([]);
      setLoadingHistory(false);
      return;
    }

    const controller = new AbortController();
    setLoadingHistory(true);
    fetch(`/api/documents?employeeId=${encodeURIComponent(empId)}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : { documents: [] }))
      .then((data) => {
        const docs: IssuedDocHistoryItem[] = Array.isArray(data?.documents)
          ? data.documents
          : [];
        setEmployeeDocHistory(docs);
      })
      .catch((err) => {
        if (err?.name !== "AbortError") {
          setEmployeeDocHistory([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingHistory(false);
        }
      });

    return () => controller.abort();
  }, [recipientMode, draftProfile.employeeId, historyRefreshTick]);

  const replacementMap = useMemo(
    () =>
      buildReplacementMap({
        recipient: draftProfile,
        genderMode,
        femaleMaritalMode,
        letterhead,
        issueDate,
        refNumber,
        customValues,
      }),
    [
      draftProfile,
      genderMode,
      femaleMaritalMode,
      letterhead,
      issueDate,
      refNumber,
      customValues,
    ]
  );

  const autoRenderedBody = useMemo(
    () =>
      activeTemplate
        ? renderTemplateString(activeTemplate.body, replacementMap)
        : "",
    [activeTemplate, replacementMap]
  );

  const renderedSubject = useMemo(
    () =>
      activeTemplate?.subjectLine
        ? renderTemplateString(activeTemplate.subjectLine, replacementMap)
        : "",
    [activeTemplate, replacementMap]
  );

  const renderedTitle = useMemo(
    () =>
      activeTemplate?.documentTitle
        ? renderTemplateString(activeTemplate.documentTitle, replacementMap)
        : "OFFICIAL DOCUMENT",
    [activeTemplate, replacementMap]
  );

  const finalBody =
    manualBodyOverride !== null ? manualBodyOverride : autoRenderedBody;

  const activePronouns = useMemo(
    () =>
      resolveGenderPronouns(
        draftProfile.gender,
        genderMode,
        draftProfile.maritalStatus,
        femaleMaritalMode
      ),
    [
      draftProfile.gender,
      draftProfile.maritalStatus,
      genderMode,
      femaleMaritalMode,
    ]
  );

  const resolvedDocAssets = useMemo(
    () =>
      resolveSignAssets(letterhead, {
        signatureId:
          docSignatureId ||
          (studioMode === "TEMPLATE" ? activeTemplate?.signatureId : undefined),
        stampId:
          docStampId ||
          (studioMode === "TEMPLATE" ? activeTemplate?.stampId : undefined),
      }),
    [letterhead, docSignatureId, docStampId, studioMode, activeTemplate]
  );

  const activeSigPlacementKey =
    resolvedDocAssets.signatureAsset?.id || "__default_sig__";
  const activeStampPlacementKey =
    resolvedDocAssets.stampAsset?.id || "__default_stamp__";
  const docSigPlacement = docSigPlacementsById[activeSigPlacementKey] || null;
  const docStampPlacement =
    docStampPlacementsById[activeStampPlacementKey] || null;

  const isImportMode = studioMode === "IMPORT_FILE";
  const effectiveDocTitle = isImportMode ? importedTitle : renderedTitle;
  const effectiveSubject = isImportMode ? "" : renderedSubject;
  const effectiveShowRecipient = isImportMode
    ? impShowRecipient
    : activeTemplate?.showRecipientBlock ?? true;
  const effectiveShowAcceptance = isImportMode
    ? docAllowESign
    : Boolean(activeTemplate?.showCandidateAcceptance || docAllowESign);
  const effectiveShowSignatory = isImportMode
    ? impShowSignatory
    : activeTemplate?.showSignatoryBlock;
  const effectiveHeadingStyle = isImportMode
    ? {
        ...(activeTemplate?.headingStyle || {}),
        position: impShowHeading ? ("TOP" as const) : ("HIDDEN" as const),
      }
    : activeTemplate?.headingStyle;

  const handleUploadSourceFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setToast({
        type: "error",
        text: "File exceeds 15 MB limit. Please choose a smaller PDF or Word document.",
      });
      return;
    }

    setImportingFile(true);
    setToast(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/document-studio/import-file", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Failed to import file into letterhead.",
        });
        return;
      }
      const blocks: string[] = Array.isArray(data.blocks) ? data.blocks : [];
      setImportedFileName(file.name);
      setImportedFormat(data.format || "DOC");
      setImportedTitle(
        data.title || file.name.replace(/\.[^.]+$/, "") || "Imported Document"
      );
      setOriginalImportedBlocks(blocks);
      setImportedBlocks(blocks);
      setToast({
        type: "success",
        text: `Imported "${file.name}" (${data.format}) into your official letterhead with original formatting preserved!`,
      });
    } catch {
      setToast({
        type: "error",
        text: "Network error while importing file into letterhead.",
      });
    } finally {
      setImportingFile(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!letterSheetRef.current) return;
    setDownloadingPdf(true);
    setToast(null);
    try {
      await downloadLetterheadSheetAsPdf(
        letterSheetRef.current,
        `${effectiveDocTitle || "Document"} - ${draftProfile.name || "Letterhead"}`
      );
    } catch {
      setToast({
        type: "error",
        text: "Failed to generate PDF download.",
      });
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handlePrintPdf = () => {
    printLetterheadSheetAsA4(
      letterSheetRef.current,
      `${effectiveDocTitle || "Document"} - ${draftProfile.name || "Letterhead"}`
    );
  };

  const handleSaveToVault = async () => {
    const targetEmpId = draftProfile.employeeId;
    if (!targetEmpId || (!isImportMode && !activeTemplate)) {
      setToast({
        type: "error",
        text: "Select an Employee with an active employee profile to save directly into Employee Vault.",
      });
      return;
    }
    if (isImportMode && importedBlocks.length === 0) {
      setToast({
        type: "error",
        text: "Upload a PDF or Word (.docx / .doc) file first before saving to Employee Vault.",
      });
      return;
    }

    setSavingVault(true);
    setToast(null);
    try {
      const docLabel = isImportMode
        ? importedTitle || importedFileName || "Imported Letter"
        : activeTemplate!.name;
      const cleanSlug = `${docLabel}-${draftProfile.empCode || "doc"}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");

      let vaultFileDataUrl = "";
      let vaultSizeBytes = 0;
      let vaultMimeType = "application/pdf";
      let vaultFileName = `${cleanSlug || "document"}.pdf`;
      let vaultESignSlot: unknown = null;

      if (letterSheetRef.current) {
        const pdfRendered = await renderLetterheadElementToPdf(
          letterSheetRef.current
        );
        vaultFileDataUrl = pdfRendered.dataUrl;
        vaultSizeBytes = pdfRendered.sizeBytes;
        vaultESignSlot = pdfRendered.eSignSlot;
      } else {
        const htmlBuilt = buildStandaloneDocumentHtmlDataUrl({
          letterhead,
          orgLogoUrl: organization.companyLogo,
          documentTitle: effectiveDocTitle,
          subjectLine: effectiveSubject,
          refNumber,
          issueDate,
          recipient: draftProfile,
          honorific: activePronouns.honorific,
          showRecipientBlock: effectiveShowRecipient,
          showCandidateAcceptance: effectiveShowAcceptance,
          allowRecipientESign: docAllowESign,
          acceptanceLabel: docAcceptanceLabel,
          renderedBody: isImportMode ? "" : finalBody,
          importedHtmlBlocks: isImportMode ? importedBlocks : null,
          showRefBarOverride: isImportMode ? impShowRef : undefined,
          showDateBarOverride: isImportMode ? impShowDate : undefined,
          headingStyle: effectiveHeadingStyle,
          showSignatoryBlock: effectiveShowSignatory,
          signatureId:
            docSignatureId ||
            (!isImportMode ? activeTemplate?.signatureId : undefined),
          stampId:
            docStampId || (!isImportMode ? activeTemplate?.stampId : undefined),
          signaturePlacement: docSigPlacement || undefined,
          stampPlacement: docStampPlacement || undefined,
        });
        vaultFileDataUrl = htmlBuilt.dataUrl;
        vaultSizeBytes = htmlBuilt.sizeBytes;
        vaultMimeType = "text/html";
        vaultFileName = `${cleanSlug || "document"}.html`;
      }

      const revSuffix = revisionNumber ? ` (Rev v${revisionNumber})` : "";
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: targetEmpId,
          category: isImportMode
            ? importedVaultCategory
            : activeTemplate!.vaultCategory || "OTHER_DOC",
          title: `${docLabel}${revSuffix} — ${draftProfile.name || ""}`.trim(),
          description: isImportMode
            ? `Uploaded (${importedFileName}) onto Official Letterhead on ${issueDate}`
            : `Issued via Document Studio${revSuffix} (Ref: ${refNumber}) on ${issueDate}`,
          fileName: vaultFileName,
          mimeType: vaultMimeType,
          fileSize: vaultSizeBytes,
          fileDataUrl: vaultFileDataUrl,
          allowDownload: true,
          requiresESign: docAllowESign,
          eSignAllowedRoles: docAllowedESignRoles,
          eSignSlot: vaultESignSlot,
          eSignLabel: docAcceptanceLabel,
          revisionNumber: revisionNumber ?? undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Failed to save document to Employee Vault.",
        });
        return;
      }
      setToast({
        type: "success",
        text: docAllowESign
          ? `Issued "${docLabel}${revSuffix}" (PDF) to ${draftProfile.name}'s Vault with E-Sign enabled — they can now review & e-sign from My Documents!`
          : `Saved "${docLabel}${revSuffix}" (PDF) directly to ${draftProfile.name}'s Document Vault!`,
      });
      setRevisionNumber(null);
      setHistoryRefreshTick((t) => t + 1);
      onSavedToVault?.();
    } catch (err) {
      setToast({
        type: "error",
        text:
          err instanceof Error
            ? `Error saving document: ${err.message}`
            : "Network error while saving document to Employee Vault.",
      });
    } finally {
      setSavingVault(false);
    }
  };

  // --- 1-Click Placeholder Chip Inserter ---
  const handleInsertPlaceholderChip = (token: string) => {
    const currentText = manualBodyOverride ?? autoRenderedBody;
    const ta = finalBodyTextareaRef.current;
    if (!ta) {
      setManualBodyOverride(`${currentText}${token}`);
      return;
    }
    const start = ta.selectionStart ?? currentText.length;
    const end = ta.selectionEnd ?? start;
    const nextText =
      currentText.slice(0, start) + token + currentText.slice(end);
    setManualBodyOverride(nextText);
    const nextCursor = start + token.length;
    window.requestAnimationFrame(() => {
      if (finalBodyTextareaRef.current) {
        finalBodyTextareaRef.current.focus();
        finalBodyTextareaRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  // --- Draft Discard ---
  const handleDiscardDraft = () => {
    try {
      window.localStorage.removeItem(draftStorageKey);
    } catch {
      // Ignore storage errors
    }
    suppressNextDraftSaveRef.current = true;
    setManualBodyOverride(null);
    setCustomValues({ ...draftDefaultsRef.current });
    setHasSavedDraft(false);
    setDraftSavedAt(null);
    setToast({
      type: "success",
      text: "Saved draft discarded and reset to template defaults.",
    });
  };

  // --- Direct Email Delivery from Studio ---
  const handleOpenEmailModal = () => {
    if (isImportMode && importedBlocks.length === 0) {
      setToast({
        type: "error",
        text: "Upload a PDF or Word (.docx / .doc) file first before emailing.",
      });
      return;
    }
    const docLabel = isImportMode
      ? importedTitle || importedFileName || "Imported Letter"
      : activeTemplate?.name || "Document";
    const cleanSlug = `${docLabel}-${draftProfile.empCode || "doc"}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");

    const htmlBuilt = buildStandaloneDocumentHtmlDataUrl({
      letterhead,
      orgLogoUrl: organization.companyLogo,
      documentTitle: effectiveDocTitle,
      subjectLine: effectiveSubject,
      refNumber,
      issueDate,
      recipient: draftProfile,
      honorific: activePronouns.honorific,
      showRecipientBlock: effectiveShowRecipient,
      showCandidateAcceptance: effectiveShowAcceptance,
      allowRecipientESign: docAllowESign,
      acceptanceLabel: docAcceptanceLabel,
      renderedBody: isImportMode ? "" : finalBody,
      importedHtmlBlocks: isImportMode ? importedBlocks : null,
      showRefBarOverride: isImportMode ? impShowRef : undefined,
      showDateBarOverride: isImportMode ? impShowDate : undefined,
      headingStyle: effectiveHeadingStyle,
      showSignatoryBlock: effectiveShowSignatory,
      signatureId:
        docSignatureId ||
        (!isImportMode ? activeTemplate?.signatureId : undefined),
      stampId:
        docStampId || (!isImportMode ? activeTemplate?.stampId : undefined),
      signaturePlacement: docSigPlacement || undefined,
      stampPlacement: docStampPlacement || undefined,
    });

    setEmailHtmlDataUrl(htmlBuilt.dataUrl);
    setEmailFileName(`${cleanSlug || "document"}.html`);
    setEmailModalOpen(true);
  };

  // --- Bulk Issue Helpers ---
  const bulkEligibleRecipients = useMemo(
    () => recipients.filter((r) => Boolean(r.employeeId)),
    [recipients]
  );

  const bulkDepartments = useMemo(() => {
    const set = new Set<string>();
    for (const r of bulkEligibleRecipients) {
      if (r.department?.trim()) set.add(r.department.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [bulkEligibleRecipients]);

  const bulkFilteredRecipients = useMemo(() => {
    const q = bulkSearch.trim().toLowerCase();
    return bulkEligibleRecipients.filter((r) => {
      if (
        bulkDeptFilter !== "ALL" &&
        (r.department || "").trim() !== bulkDeptFilter
      ) {
        return false;
      }
      if (
        q &&
        !`${r.name} ${r.empCode} ${r.designation} ${r.department} ${r.email || ""}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [bulkEligibleRecipients, bulkDeptFilter, bulkSearch]);

  const handleOpenBulkModal = () => {
    setBulkDeptFilter("ALL");
    setBulkSearch("");
    setBulkSelectedKeys([]);
    setBulkRequireESign(docAllowESign);
    setBulkProgress(null);
    setBulkModalOpen(true);
  };

  const handleToggleBulkKey = (key: string) => {
    setBulkSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleBulkSelectAllVisible = () => {
    const visibleKeys = bulkFilteredRecipients.map((r) => r.key);
    setBulkSelectedKeys((prev) => Array.from(new Set([...prev, ...visibleKeys])));
  };

  const handleBulkClearSelection = () => {
    setBulkSelectedKeys([]);
  };

  const handleBulkIssueSubmit = async () => {
    if (!activeTemplate || bulkIssuing) return;
    const targets = bulkEligibleRecipients.filter((r) =>
      bulkSelectedKeys.includes(r.key)
    );
    if (targets.length === 0) return;

    setBulkIssuing(true);
    let succeeded = 0;
    let failed = 0;
    setBulkProgress({
      done: 0,
      total: targets.length,
      succeeded: 0,
      failed: 0,
      currentName: targets[0].name,
    });

    for (let i = 0; i < targets.length; i += 1) {
      const emp = targets[i];
      setBulkProgress({
        done: i,
        total: targets.length,
        succeeded,
        failed,
        currentName: emp.name,
      });

      try {
        const empRef = buildAutoRefNumber(
          activeTemplate.refPrefix,
          issueDate,
          emp.empCode || String(i + 1).padStart(3, "0")
        );
        const empPronouns = resolveGenderPronouns(
          emp.gender,
          "AUTO",
          emp.maritalStatus,
          "AUTO"
        );
        const empMap = buildReplacementMap({
          recipient: emp,
          genderMode: "AUTO",
          femaleMaritalMode: "AUTO",
          letterhead,
          issueDate,
          refNumber: empRef,
          customValues,
        });
        const empTitle = activeTemplate.documentTitle
          ? renderTemplateString(activeTemplate.documentTitle, empMap)
          : "OFFICIAL DOCUMENT";
        const empSubject = activeTemplate.subjectLine
          ? renderTemplateString(activeTemplate.subjectLine, empMap)
          : "";
        const empBody = renderTemplateString(activeTemplate.body, empMap);

        const htmlBuilt = buildStandaloneDocumentHtmlDataUrl({
          letterhead,
          orgLogoUrl: organization.companyLogo,
          documentTitle: empTitle,
          subjectLine: empSubject,
          refNumber: empRef,
          issueDate,
          recipient: emp,
          honorific: empPronouns.honorific,
          showRecipientBlock: activeTemplate.showRecipientBlock ?? true,
          showCandidateAcceptance: Boolean(
            activeTemplate.showCandidateAcceptance || bulkRequireESign
          ),
          allowRecipientESign: bulkRequireESign,
          acceptanceLabel: docAcceptanceLabel,
          renderedBody: empBody,
          headingStyle: activeTemplate.headingStyle,
          showSignatoryBlock: activeTemplate.showSignatoryBlock,
          signatureId: docSignatureId || activeTemplate.signatureId,
          stampId: docStampId || activeTemplate.stampId,
          signaturePlacement: docSigPlacement || undefined,
          stampPlacement: docStampPlacement || undefined,
        });

        const cleanSlug = `${activeTemplate.name}-${emp.empCode || "doc"}`
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "");

        const res = await fetch("/api/documents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            employeeId: emp.employeeId,
            category: activeTemplate.vaultCategory || "OTHER_DOC",
            title: `${activeTemplate.name} — ${emp.name}`.trim(),
            description: `Bulk issued via Document Studio (Ref: ${empRef}) on ${issueDate}`,
            fileName: `${cleanSlug || "document"}.html`,
            mimeType: "text/html",
            fileSize: htmlBuilt.sizeBytes,
            fileDataUrl: htmlBuilt.dataUrl,
            allowDownload: true,
            requiresESign: bulkRequireESign,
            eSignAllowedRoles: docAllowedESignRoles,
            eSignLabel: docAcceptanceLabel,
          }),
        });
        if (res.ok) {
          succeeded += 1;
        } else {
          failed += 1;
        }
      } catch {
        failed += 1;
      }

      setBulkProgress({
        done: i + 1,
        total: targets.length,
        succeeded,
        failed,
        currentName: emp.name,
      });
    }

    setBulkIssuing(false);
    setHistoryRefreshTick((t) => t + 1);
    onSavedToVault?.();
    setToast({
      type: failed === 0 ? "success" : "error",
      text:
        failed === 0
          ? `Bulk issued "${activeTemplate.name}" to ${succeeded} employee${succeeded === 1 ? "" : "s"}${bulkRequireESign ? " with E-Sign required" : ""}!`
          : `Bulk issue completed: ${succeeded} succeeded, ${failed} failed.`,
    });
  };

  // --- Document Version History Matching ---
  const templateHistoryMeta = useMemo(() => {
    const versionById = new Map<string, number>();
    if (!activeTemplate || isImportMode) {
      return { versionById, matchCount: 0 };
    }
    const tplNameLower = activeTemplate.name.toLowerCase();
    const matchedChrono = employeeDocHistory
      .filter((doc) => {
        const titleLower = (doc.title || "").toLowerCase();
        if (titleLower.includes(tplNameLower)) return true;
        return (
          Boolean(activeTemplate.vaultCategory) &&
          doc.category === activeTemplate.vaultCategory &&
          (doc.description || "").includes("Document Studio")
        );
      })
      .sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );

    matchedChrono.forEach((doc, idx) => {
      versionById.set(doc.id, idx + 1);
    });
    return { versionById, matchCount: matchedChrono.length };
  }, [employeeDocHistory, activeTemplate, isImportMode]);

  const handleStartRevision = (nextVersion: number) => {
    setRevisionNumber(nextVersion);
    if (!isImportMode && manualBodyOverride === null) {
      setManualBodyOverride(autoRenderedBody);
    }
    setViewMode("EDIT_TEXT");
    setMobilePane("PREVIEW");
    setToast({
      type: "success",
      text: `Revision mode active: edits will be issued as "${activeTemplate?.name || "Document"} (Rev v${nextVersion})".`,
    });
  };

  return (
    <div
      className={
        isFullScreen
          ? "fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
          : "space-y-5"
      }
    >
      <div
        className={
          isFullScreen
            ? "w-full max-w-[1600px] h-[96vh] rounded-2xl bg-slate-50 shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
            : "space-y-5"
        }
      >
        {/* Studio Action Header (Hidden in Print) */}
        <div
          className={
            isFullScreen
              ? "no-print shrink-0 bg-white border-b border-slate-200 px-4 sm:px-5 py-3.5 flex flex-col gap-3"
              : "no-print bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs flex flex-col gap-3.5"
          }
        >
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-bold text-slate-900">
                Smart Document & Letterhead Studio
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Auto-fill official letters, compensation, and gender-aware pronouns on your organization letterhead.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
            {onOpenConfigModal ? (
              <button
                type="button"
                data-ro-keep="true"
                onClick={onOpenConfigModal}
                className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer"
              >
                <Settings2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span>Letterhead & Templates Config</span>
              </button>
            ) : (
              <Link
                href="/documents?tab=configuration"
                className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition"
              >
                <Settings2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span>Letterhead & Templates Config</span>
              </Link>
            )}

            <button
              type="button"
              data-ro-keep="true"
              onClick={() => setIsFullScreen((prev) => !prev)}
              title={
                isFullScreen
                  ? "Exit Full-Screen Studio (Esc)"
                  : "Open Full-Screen Studio"
              }
              className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                isFullScreen
                  ? "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                  : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
              }`}
            >
              {isFullScreen ? (
                <Minimize2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>
                {isFullScreen ? "Exit Full-Screen" : "Full-Screen Studio"}
              </span>
            </button>

            <button
              type="button"
              data-ro-keep="true"
              onClick={handlePrintPdf}
              title="Print A4 Document"
              className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span>Print</span>
            </button>

            <button
              type="button"
              data-ro-keep="true"
              disabled={downloadingPdf}
              onClick={handleDownloadPdf}
              className="h-9 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer shadow-2xs"
            >
              {downloadingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Download className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>
                {downloadingPdf ? "Preparing PDF..." : "Download PDF"}
              </span>
            </button>

            {!isReadOnly && studioMode === "TEMPLATE" && (
              <button
                type="button"
                onClick={handleOpenBulkModal}
                className="h-9 px-3 rounded-xl border border-indigo-200 bg-indigo-50/80 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>Bulk Issue</span>
              </button>
            )}

            {!isReadOnly && (
              <button
                type="button"
                onClick={handleOpenEmailModal}
                className="h-9 px-3 rounded-xl border border-emerald-200 bg-emerald-50/80 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5 shrink-0" />
                <span>Send Email</span>
              </button>
            )}

            {!isReadOnly && draftProfile.employeeId && (
              <button
                type="button"
                disabled={savingVault}
                onClick={handleSaveToVault}
                className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer shadow-2xs"
              >
                <FolderCheck className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {savingVault
                    ? "Saving..."
                    : revisionNumber
                      ? `Issue Rev v${revisionNumber}`
                      : "Issue to Vault"}
                </span>
              </button>
            )}
          </div>
        </div>

        <div
          className={
            isFullScreen
              ? "flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4"
              : "space-y-5"
          }
        >
          {toast && (
            <div
              className={`no-print rounded-2xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 ${
                toast.type === "error"
                  ? "bg-rose-50 border-rose-200 text-rose-800"
                  : "bg-emerald-50 border-emerald-200 text-emerald-900"
              }`}
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{toast.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-xs underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Mobile / Tablet Pane Switcher (hidden on lg+ desktop) */}
          <div className="no-print lg:hidden bg-white rounded-2xl border border-slate-200/80 p-1.5 shadow-2xs grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setMobilePane("EDIT")}
              className={`h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                mobilePane === "EDIT"
                  ? "bg-slate-900 text-white shadow-2xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span>Edit Controls</span>
            </button>
            <button
              type="button"
              onClick={() => setMobilePane("PREVIEW")}
              className={`h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                mobilePane === "PREVIEW"
                  ? "bg-indigo-600 text-white shadow-2xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>Live A4 Preview</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT CONTROLS SIDEBAR (Hidden on Print) — own sticky scroll */}
            <div
              className={`no-print ${
                mobilePane === "EDIT" ? "block" : "hidden"
              } lg:block lg:col-span-5 space-y-4 lg:sticky lg:overflow-y-auto lg:overscroll-contain lg:pr-2 lg:pb-6 ${
                isFullScreen
                  ? "lg:top-0 lg:max-h-[calc(96vh-9.5rem)]"
                  : "lg:top-[4.5rem] lg:max-h-[calc(100vh-5.5rem)]"
              }`}
            >
          {/* LETTERHEAD DESIGN PICKER (ORG DEFAULT OR ONE-TIME OVERRIDE) */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-indigo-600" />
                <span>Letterhead Design</span>
                <InfoTooltip text="Uses your Organization Default automatically (or a template's preferred letterhead). Pick any saved template here to apply it ONE-TIME for this document without changing your Organization Default." />
              </span>
              <div className="flex items-center gap-1.5">
                {resolvedLetterheadMeta.source === "ONE_TIME" ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                    One-Time Override
                  </span>
                ) : resolvedLetterheadMeta.source === "TEMPLATE_PREF" ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                    Template Default
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                    <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-600" />
                    <span>Org Default</span>
                  </span>
                )}
                {selectedLetterheadId && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedLetterheadId("");
                      setDocSignatureId("");
                      setDocStampId("");
                    }}
                    className="text-[10px] font-semibold text-indigo-600 hover:text-indigo-800 underline cursor-pointer"
                  >
                    Reset to Default
                  </button>
                )}
              </div>
            </div>

            <select
              value={selectedLetterheadId}
              onChange={(e) => {
                setSelectedLetterheadId(e.target.value);
                setDocSignatureId("");
                setDocStampId("");
              }}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium bg-white focus:outline-hidden focus:ring-2 focus:ring-indigo-500/30"
            >
              <option value="">
                Automatic (
                {studioMode === "TEMPLATE" && activeTemplate?.letterheadId
                  ? "Template Preferred / "
                  : ""}
                Organization Default)
              </option>
              {lhTemplatesList.map((t) => {
                const taggedOrg = t.organizationId
                  ? sessionOrgs.find((o) => o.id === t.organizationId)
                  : null;
                const scopeTag = taggedOrg
                  ? taggedOrg.brandName || taggedOrg.companyName
                  : "Global";
                const isActDef =
                  Boolean(t.isActiveOrgDefault) ||
                  (Boolean(defaultLetterheadId) && t.id === defaultLetterheadId) ||
                  (Boolean(activeOrganizationId) &&
                    t.organizationId === activeOrganizationId &&
                    t.isDefault);
                return (
                  <option key={t.id} value={t.id}>
                    {t.name} [{scopeTag}]
                    {isActDef
                      ? " ★ Active Default"
                      : t.isDefault
                        ? " • Org Default"
                        : " • One-Time"}
                  </option>
                );
              })}
            </select>
          </div>

          {/* STUDIO SOURCE SWITCHER: SMART TEMPLATE VS UPLOAD PDF / WORD INTO LETTERHEAD */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-2 shadow-2xs grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setStudioMode("TEMPLATE");
                setViewMode("PREVIEW");
              }}
              className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                !isImportMode
                  ? "bg-slate-900 text-white shadow-2xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Smart HR Template</span>
            </button>
            {!isReadOnly && (
              <button
                type="button"
                onClick={() => {
                  setStudioMode("IMPORT_FILE");
                  setViewMode("PREVIEW");
                }}
                className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  isImportMode
                    ? "bg-indigo-600 text-white shadow-2xs"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <FileUp className="w-3.5 h-3.5" />
                <span>Upload PDF / Word</span>
              </button>
            )}
          </div>

          {isImportMode ? (
            /* 1B. UPLOAD EXTERNAL PDF / DOC / DOCX INTO LETTERHEAD */
            <div className="bg-white rounded-2xl border border-indigo-200/90 p-4 shadow-2xs space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
                  <FileUp className="w-3.5 h-3.5" />
                  1. Upload PDF / Word Into Letterhead
                </span>
                {importedFormat && (
                  <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[10px] font-bold text-indigo-700">
                    {importedFormat} Loaded
                  </span>
                )}
              </div>

              <label className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-indigo-300 bg-indigo-50/40 hover:bg-indigo-50/80 p-4 text-center cursor-pointer transition">
                {importingFile ? (
                  <Loader2 className="w-6 h-6 text-indigo-600 animate-spin" />
                ) : (
                  <FileUp className="w-6 h-6 text-indigo-600" />
                )}
                <div className="text-xs font-bold text-slate-900">
                  {importingFile
                    ? "Extracting content & preserving exact formatting..."
                    : importedFileName
                    ? `Loaded: ${importedFileName} (Click to upload another)`
                    : "Choose PDF, Word (.docx / .doc), RTF, HTML or TXT"}
                </div>
                <p className="text-[10.5px] text-slate-500">
                  Places your file&apos;s exact fonts, sizes, colors, alignments,
                  lists, tables &amp; images directly inside your created A4
                  letterhead — fully editable before saving or printing!
                </p>
                <input
                  type="file"
                  accept=".pdf,.docx,.doc,.rtf,.html,.htm,.txt,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  disabled={importingFile}
                  onChange={handleUploadSourceFile}
                  className="hidden"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Document Title (Vault / PDF Name)
                  </label>
                  <input
                    type="text"
                    value={importedTitle}
                    onChange={(e) => setImportedTitle(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Target Vault Category
                  </label>
                  <select
                    value={importedVaultCategory}
                    onChange={(e) =>
                      setImportedVaultCategory(
                        e.target.value as DocumentCategoryKey
                      )
                    }
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                  >
                    {DOCUMENT_CATEGORIES.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-2 text-[11px] text-slate-700">
                <div className="font-bold text-slate-800">
                  Optional Letterhead Blocks Around Uploaded Content:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={impShowRef}
                      onChange={(e) => setImpShowRef(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span>Show Reference No.</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={impShowDate}
                      onChange={(e) => setImpShowDate(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span>Show Issue Date</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={impShowHeading}
                      onChange={(e) => setImpShowHeading(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span>Show Letterhead Heading</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={impShowRecipient}
                      onChange={(e) => setImpShowRecipient(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span>Show &ldquo;To, Recipient&rdquo;</span>
                  </label>
                  <label className="sm:col-span-2 inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={impShowSignatory}
                      onChange={(e) => setImpShowSignatory(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span>Show Company Authorized Signatory &amp; Seal</span>
                  </label>
                </div>
              </div>
            </div>
          ) : (
            /* 1A. TEMPLATE PICKER */
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <FilePlus2 className="w-3.5 h-3.5 text-indigo-600" />
                  1. Choose Document Template
                </span>
                <span className="text-[11px] font-semibold text-indigo-600">
                  {templates.length} Templates
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {badgeFilters.map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setSelectedCategoryBadge(b)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                      selectedCategoryBadge === b
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {b === "ALL" ? "All" : b}
                  </button>
                ))}
              </div>

              <select
                value={activeTemplate?.id || ""}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-xs font-semibold text-slate-900 bg-white"
              >
                {filteredTemplates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name} ({tpl.badge})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* 2. RECIPIENT & ROLE SELECTOR + GENDER PRONOUN ENGINE */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-indigo-600" />
                  2. Select Role & Person
                </span>
                {onRefreshProfiles && (
                  <button
                    type="button"
                    onClick={onRefreshProfiles}
                    title="Refresh employee profiles & marital status from database"
                    className="p-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-indigo-50 text-slate-500 hover:text-indigo-700 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setRecipientMode("DIRECTORY")}
                  className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                    recipientMode === "DIRECTORY"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600"
                  }`}
                >
                  Workspace Person
                </button>
                <button
                  type="button"
                  onClick={() => setRecipientMode("EXTERNAL")}
                  className={`px-2.5 py-1 rounded-lg flex items-center gap-1 transition cursor-pointer ${
                    recipientMode === "EXTERNAL"
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600"
                  }`}
                >
                  <UserPlus className="w-3 h-3" />
                  <span>New Candidate</span>
                </button>
              </div>
            </div>

            {recipientMode === "DIRECTORY" && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Filter by Assigned Role
                    </label>
                    <select
                      value={roleFilter}
                      onChange={(e) => {
                        const nextRole = e.target.value;
                        setRoleFilter(nextRole);
                        const firstMatch = recipients.find((r) =>
                          nextRole === "ALL" ? true : r.role === nextRole
                        );
                        if (firstMatch) setSelectedRecipientKey(firstMatch.key);
                      }}
                      className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs bg-white font-medium"
                    >
                      <option value="ALL">
                        All Roles ({recipients.length})
                      </option>
                      {roles.map((r) => {
                        const cnt = recipients.filter(
                          (p) => p.role === r.roleName
                        ).length;
                        return (
                          <option key={r.roleName} value={r.roleName}>
                            {r.label} ({cnt})
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Quick Search Person
                    </label>
                    <input
                      type="text"
                      value={personSearch}
                      onChange={(e) => setPersonSearch(e.target.value)}
                      placeholder="Name, ID, Dept..."
                      className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Assigned Person / Employee
                  </label>
                  <select
                    value={selectedDirectoryPerson?.key || ""}
                    onChange={(e) => setSelectedRecipientKey(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-xs font-semibold text-slate-900 bg-white"
                  >
                    {filteredRecipients.length === 0 ? (
                      <option value="">No matching person in this role</option>
                    ) : (
                      filteredRecipients.map((p) => (
                        <option key={p.key} value={p.key}>
                          {p.name} ({p.empCode} • {p.roleLabel} •{" "}
                          {p.designation})
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>
            )}

            {/* SMART GENDER & SENTENCE PRONOUN BAR */}
            <div className="rounded-xl bg-indigo-50/60 border border-indigo-100 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-indigo-950">
                  Gender & Sentence Pronouns
                </span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white text-indigo-700 border border-indigo-200">
                  {activePronouns.honorific} • {activePronouns.he_she}/
                  {activePronouns.his_her}/{activePronouns.him_her}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { id: "AUTO", label: `Auto (${draftProfile.gender || "Profile"})` },
                    { id: "MALE", label: "Male (He/His)" },
                    { id: "FEMALE", label: "Female (She/Her)" },
                    { id: "NEUTRAL", label: "Neutral (They)" },
                  ] as const
                ).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      setGenderMode(g.id);
                      setManualBodyOverride(null);
                    }}
                    className={`px-2 py-1.5 rounded-lg text-[10px] font-semibold transition truncate cursor-pointer ${
                      genderMode === g.id
                        ? "bg-indigo-600 text-white"
                        : "bg-white text-slate-700 hover:bg-indigo-100/60 border border-slate-200"
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>

              {activePronouns.resolvedGender === "FEMALE" && (
                <div className="pt-2 border-t border-indigo-100 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-medium text-indigo-900">
                      Female Marital Address (Profile Status:{" "}
                      <strong>
                        {selectedDirectoryPerson?.maritalStatus ||
                          draftProfile.maritalStatus ||
                          "Unmarried"}
                      </strong>{" "}
                      → <strong>{activePronouns.honorific}</strong>)
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        {
                          mode: "AUTO" as const,
                          label: `Auto (${
                            (
                              draftProfile.maritalStatus || ""
                            )
                              .trim()
                              .toLowerCase() === "married"
                              ? "Mrs."
                              : "Miss"
                          })`,
                        },
                        {
                          mode: "UNMARRIED" as const,
                          label: "Miss (Unmarried)",
                        },
                        {
                          mode: "MARRIED" as const,
                          label: "Mrs. (Married)",
                        },
                      ]
                    ).map((opt) => (
                      <button
                        key={opt.mode}
                        type="button"
                        onClick={() => {
                          setFemaleMaritalMode(opt.mode);
                          setManualBodyOverride(null);
                        }}
                        className={`px-2 py-1 rounded-md text-[10px] font-semibold transition truncate cursor-pointer ${
                          femaleMaritalMode === opt.mode
                            ? "bg-indigo-600 text-white"
                            : "bg-white text-slate-700 hover:bg-indigo-100/60 border border-slate-200"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 3. TEMPLATE DYNAMIC FIELDS & PROFILE OVERRIDES */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs space-y-3.5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 block">
              3. Document & Profile Fields
            </span>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <div className="flex items-center justify-between mb-1 gap-1">
                  <label className="text-[11px] font-semibold text-slate-600">
                    Reference No.
                  </label>
                  <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[10px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setRefMode("AUTO")}
                      title="Auto-generate as PREFIX/YEAR/EMP-CODE"
                      className={`px-1.5 py-0.5 rounded cursor-pointer ${
                        refMode === "AUTO"
                          ? "bg-indigo-600 text-white"
                          : "text-slate-600"
                      }`}
                    >
                      Auto
                    </button>
                    <button
                      type="button"
                      onClick={() => setRefMode("MANUAL")}
                      title="Type your own reference number"
                      className={`px-1.5 py-0.5 rounded cursor-pointer ${
                        refMode === "MANUAL"
                          ? "bg-indigo-600 text-white"
                          : "text-slate-600"
                      }`}
                    >
                      Manual
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={refNumber}
                  onChange={(e) => {
                    setRefMode("MANUAL");
                    setRefNumber(e.target.value);
                  }}
                  placeholder={autoRefNumber}
                  className={`w-full rounded-xl border px-2.5 py-1.5 text-xs ${
                    refMode === "AUTO"
                      ? "border-slate-200 bg-slate-50 text-slate-600"
                      : "border-indigo-300 bg-white"
                  }`}
                />
                <p className="mt-0.5 text-[10px] text-slate-400 truncate">
                  {refMode === "AUTO"
                    ? "Auto: template prefix / year / emp code"
                    : `Manual · Auto would be ${autoRefNumber}`}
                </p>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Issue Date
                </label>
                <input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>

            {/* Signature & Stamp for this document */}
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-700">
                  Signature &amp; Stamp
                </span>
                {(docSigPlacement || docStampPlacement) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDocSigPlacementsById((prev) => {
                        const next = { ...prev };
                        delete next[activeSigPlacementKey];
                        return next;
                      });
                      setDocStampPlacementsById((prev) => {
                        const next = { ...prev };
                        delete next[activeStampPlacementKey];
                        return next;
                      });
                    }}
                    className="text-[10.5px] font-semibold text-amber-700 hover:text-amber-900 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset active position
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={docSignatureId}
                  onChange={(e) => setDocSignatureId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-2 py-1.5 text-xs bg-white"
                >
                  <option value="">Signature: default</option>
                  {(letterhead.signatureLibrary || []).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                  <option value="__NONE__">No signature</option>
                </select>
                <select
                  value={docStampId}
                  onChange={(e) => setDocStampId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-2 py-1.5 text-xs bg-white"
                >
                  <option value="">Stamp: default</option>
                  {(letterhead.stampLibrary || []).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                  <option value="__NONE__">No stamp</option>
                </select>
              </div>
              <p className="text-[10.5px] text-slate-400">
                Each selected signature or stamp keeps its own X, Y, size &amp;
                rotation independently.
              </p>
            </div>

            {/* Recipient E-Sign Toggle for Employee Vault */}
            <div className="pt-2 border-t border-slate-100">
              <label className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={docAllowESign}
                  onChange={(e) => setDocAllowESign(e.target.checked)}
                  className="mt-0.5 rounded border-emerald-400 text-emerald-600"
                />
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-slate-900 flex items-center gap-1">
                    <PenTool className="w-3 h-3 text-emerald-700" />
                    <span>
                      Request Recipient E-Sign in Vault (&ldquo;Accepted &amp;
                      Signed By Recipient&rdquo;)
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-600 mt-0.5">
                    When saved to Employee Vault, the recipient can open &amp;
                    e-sign from their end.
                  </p>
                </div>
              </label>
            </div>

            {/* Template-Specific Fields */}
            {!isImportMode &&
              activeTemplate &&
              activeTemplate.customFields.length > 0 && (
              <div className="pt-2 border-t border-slate-100 space-y-2.5">
                <div className="text-[11px] font-bold text-indigo-700">
                  Template Specific Fields ({activeTemplate.name})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {activeTemplate.customFields.map((field) => (
                    <div
                      key={field.key}
                      className={
                        field.type === "textarea" ||
                        field.label.length > 28
                          ? "sm:col-span-2"
                          : ""
                      }
                    >
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {field.label}
                      </label>
                      <input
                        type={
                          field.type === "date"
                            ? "date"
                            : field.type === "number"
                            ? "number"
                            : "text"
                        }
                        value={customValues[field.key] ?? ""}
                        placeholder={field.placeholder || field.label}
                        onChange={(e) =>
                          setCustomValues((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-indigo-200 bg-indigo-50/20 px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Editable Recipient Profile Details */}
            <div className="pt-2 border-t border-slate-100 space-y-2.5">
              <div className="text-[11px] font-bold text-slate-700">
                Auto-Filled Person Details (Editable for this Letter)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={draftProfile.name || ""}
                    onChange={(e) =>
                      setDraftProfile((p) => ({ ...p, name: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                    Designation / Title
                  </label>
                  <input
                    type="text"
                    value={draftProfile.designation || ""}
                    onChange={(e) =>
                      setDraftProfile((p) => ({
                        ...p,
                        designation: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                    Department
                  </label>
                  <input
                    type="text"
                    value={draftProfile.department || ""}
                    onChange={(e) =>
                      setDraftProfile((p) => ({
                        ...p,
                        department: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                    Role / ID Code
                  </label>
                  <input
                    type="text"
                    value={draftProfile.empCode || ""}
                    onChange={(e) =>
                      setDraftProfile((p) => ({
                        ...p,
                        empCode: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                    Joining Date
                  </label>
                  <input
                    type="date"
                    value={draftProfile.joinDate || ""}
                    onChange={(e) =>
                      setDraftProfile((p) => ({
                        ...p,
                        joinDate: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                    Monthly Gross Salary (₹)
                  </label>
                  <input
                    type="number"
                    value={draftProfile.monthlySalary ?? 0}
                    onChange={(e) => {
                      const val = Number(e.target.value || 0);
                      setDraftProfile((p) => ({
                        ...p,
                        monthlySalary: val,
                        basicSalary: Math.round(val * 0.5),
                        hraSalary: Math.round(val * 0.3),
                        specialAllowance: Math.round(val * 0.2),
                      }));
                    }}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                    Marital Status
                  </label>
                  <select
                    value={draftProfile.maritalStatus || "Single"}
                    onChange={(e) => {
                      const nextMarital = e.target.value;
                      setDraftProfile((p) => ({
                        ...p,
                        maritalStatus: nextMarital,
                      }));
                      setFemaleMaritalMode("AUTO");
                      setManualBodyOverride(null);
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="Single">Single / Unmarried</option>
                    <option value="Married">Married</option>
                    <option value="Divorced">Divorced</option>
                    <option value="Widowed">Widowed</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                    Residential Address
                  </label>
                  <input
                    type="text"
                    value={draftProfile.address || ""}
                    onChange={(e) =>
                      setDraftProfile((p) => ({
                        ...p,
                        address: e.target.value,
                      }))
                    }
                    placeholder="Street, City, State, PIN"
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 4. ISSUED HISTORY & REVISIONS (Directory Employee Only) */}
          {recipientMode === "DIRECTORY" && draftProfile.employeeId && (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Issued History &amp; Revisions</span>
                </span>
                <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                  {loadingHistory
                    ? "Loading..."
                    : `${employeeDocHistory.length} in Vault`}
                </span>
              </div>

              {!isReadOnly &&
                !isImportMode &&
                activeTemplate &&
                templateHistoryMeta.matchCount > 0 && (
                  <div className="rounded-xl bg-indigo-50/70 border border-indigo-200/80 p-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] text-indigo-950 font-medium">
                      <span className="font-bold">
                        {templateHistoryMeta.matchCount}
                      </span>{" "}
                      version
                      {templateHistoryMeta.matchCount === 1 ? "" : "s"} of{" "}
                      <span className="font-semibold">
                        {activeTemplate.name}
                      </span>{" "}
                      already issued
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleStartRevision(templateHistoryMeta.matchCount + 1)
                      }
                      className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold transition cursor-pointer whitespace-nowrap"
                    >
                      Revise &amp; Issue v{templateHistoryMeta.matchCount + 1}
                    </button>
                  </div>
                )}

              {loadingHistory ? (
                <div className="flex items-center gap-2 text-xs text-slate-500 py-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                  <span>Fetching issued documents...</span>
                </div>
              ) : employeeDocHistory.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  No documents issued yet for {draftProfile.name || "this employee"}.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                  {employeeDocHistory.slice(0, 8).map((doc) => {
                    const matchedVer = templateHistoryMeta.versionById.get(
                      doc.id
                    );
                    const dateLabel = doc.createdAt
                      ? new Date(doc.createdAt).toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })
                      : "";
                    const eSignBadge = doc.requiresESign
                      ? doc.eSignStatus === "SIGNED"
                        ? {
                            label: "Signed",
                            cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
                          }
                        : {
                            label: "Pending E-Sign",
                            cls: "bg-amber-50 text-amber-800 border-amber-200",
                          }
                      : {
                          label: "Issued",
                          cls: "bg-slate-100 text-slate-600 border-slate-200",
                        };

                    return (
                      <div
                        key={doc.id}
                        className={`rounded-xl border px-2.5 py-2 text-[11px] flex items-start justify-between gap-2 ${
                          matchedVer
                            ? "border-indigo-200 bg-indigo-50/40"
                            : "border-slate-200/80 bg-slate-50/50"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {matchedVer ? (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[9.5px] font-bold">
                                v{matchedVer}
                              </span>
                            ) : null}
                            <span className="font-semibold text-slate-800 truncate">
                              {doc.title}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {dateLabel}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 px-1.5 py-0.5 rounded-full border text-[9.5px] font-semibold ${eSignBadge.cls}`}
                        >
                          {eSignBadge.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT LIVE A4 LETTERHEAD PREVIEW / FINAL TEXT EDITOR */}
        <div
          className={`${
            mobilePane === "PREVIEW" ? "block" : "hidden"
          } lg:block lg:col-span-7 space-y-3 lg:pb-6`}
        >
          <div className="no-print bg-white rounded-2xl border border-slate-200/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
            <div className="inline-flex rounded-xl bg-slate-100 p-1 gap-1">
              <button
                type="button"
                onClick={() => setViewMode("PREVIEW")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  viewMode === "PREVIEW"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600"
                }`}
              >
                <Eye className="w-3.5 h-3.5 text-indigo-600" />
                <span>Live A4 Letterhead Preview</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!isImportMode && manualBodyOverride === null) {
                    setManualBodyOverride(autoRenderedBody);
                  }
                  setViewMode("EDIT_TEXT");
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  viewMode === "EDIT_TEXT"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600"
                }`}
              >
                <Edit3 className="w-3.5 h-3.5 text-indigo-600" />
                <span>
                  {isImportMode
                    ? "Edit Imported Content (Rich Formatting)"
                    : "Customize Wording, Colors & Tables"}
                </span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {revisionNumber !== null && !isImportMode && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-[11px] font-bold text-indigo-700">
                  <span>Rev v{revisionNumber}</span>
                  <button
                    type="button"
                    onClick={() => setRevisionNumber(null)}
                    className="text-indigo-500 hover:text-indigo-900 underline font-semibold cursor-pointer"
                  >
                    Clear
                  </button>
                </span>
              )}

              {!isImportMode && hasSavedDraft && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800">
                  <span
                    className="font-semibold"
                    title={
                      draftSavedAt
                        ? `Last auto-saved at ${new Date(draftSavedAt).toLocaleTimeString()}`
                        : "Draft auto-saved locally"
                    }
                  >
                    Draft auto-saved
                  </span>
                  <button
                    type="button"
                    onClick={handleDiscardDraft}
                    className="inline-flex items-center gap-0.5 text-rose-700 hover:text-rose-900 font-bold underline cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Discard Draft</span>
                  </button>
                </div>
              )}

              {!isImportMode && manualBodyOverride !== null && (
                <button
                  type="button"
                  onClick={() => {
                    setManualBodyOverride(null);
                    setViewMode("PREVIEW");
                  }}
                  className="text-xs font-semibold text-amber-700 hover:text-amber-900 flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset to Auto-Filled Template</span>
                </button>
              )}
            </div>
          </div>

          {viewMode === "EDIT_TEXT" &&
            (isImportMode ? (
              <ImportedHtmlEditor
                blocks={
                  importedBlocks.length > 0
                    ? importedBlocks
                    : [
                        '<p style="margin:0 0 8pt 0;">Upload a PDF or Word (.docx / .doc) file on the left, or type directly here onto your letterhead.</p>',
                      ]
                }
                onChange={(nextBlocks) => setImportedBlocks(nextBlocks)}
                hasEdits={
                  originalImportedBlocks.length > 0 &&
                  importedBlocks.join("\n") !== originalImportedBlocks.join("\n")
                }
                onResetOriginal={() =>
                  setImportedBlocks([...originalImportedBlocks])
                }
              />
            ) : (
              <div className="no-print bg-white rounded-2xl border border-indigo-200 p-4 shadow-2xs space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-800">
                    Direct Body, Color &amp; Table Editor (Live preview updates below)
                  </label>
                  <button
                    type="button"
                    onClick={() => setViewMode("PREVIEW")}
                    className="px-3 py-1 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    Hide Editor
                  </button>
                </div>

                <RichBodyFormatToolbar
                  value={manualBodyOverride ?? autoRenderedBody}
                  onChange={(next) => setManualBodyOverride(next)}
                  textareaRef={finalBodyTextareaRef}
                />

                {/* 1-Click Placeholder Chip Inserter */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setShowPlaceholderChips((prev) => !prev)}
                    className="w-full flex items-center justify-between text-[11px] font-bold text-slate-700 cursor-pointer"
                  >
                    <span>
                      Insert Smart Placeholder Token (clicks insert at cursor)
                    </span>
                    {showPlaceholderChips ? (
                      <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                    )}
                  </button>
                  {showPlaceholderChips && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {STUDIO_PLACEHOLDER_CHIPS.map((chip) => (
                        <button
                          key={chip.token}
                          type="button"
                          onClick={() => handleInsertPlaceholderChip(chip.token)}
                          title={`Insert ${chip.token} (${chip.label})`}
                          className="px-2 py-0.5 rounded-md border border-indigo-200 bg-white hover:bg-indigo-600 hover:text-white hover:border-indigo-600 text-[10.5px] font-mono font-semibold text-indigo-700 transition cursor-pointer"
                        >
                          {chip.token}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <textarea
                  ref={finalBodyTextareaRef}
                  rows={12}
                  value={manualBodyOverride ?? autoRenderedBody}
                  onChange={(e) => setManualBodyOverride(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-3 text-xs font-mono leading-relaxed focus:outline-hidden focus:ring-2 focus:ring-indigo-500/30"
                />
              </div>
            ))}

          <A4ScaledPreview className="pb-6">
            <DocumentLetterheadSheet
              sheetRef={letterSheetRef}
              letterhead={letterhead}
              orgLogoUrl={organization.companyLogo}
              documentTitle={effectiveDocTitle}
              subjectLine={effectiveSubject}
              refNumber={refNumber}
              issueDate={issueDate}
              recipient={draftProfile}
              honorific={activePronouns.honorific}
              showRecipientBlock={effectiveShowRecipient}
              showCandidateAcceptance={effectiveShowAcceptance}
              allowRecipientESign={docAllowESign}
              acceptanceLabel={docAcceptanceLabel}
              renderedBody={
                isImportMode
                  ? importedBlocks.length === 0
                    ? "Upload a **PDF**, **Word (.docx / .doc)**, **RTF**, **HTML** or **TXT** file using the panel on the left to place its exact formatted content onto your official letterhead — or click **Edit Imported Content** above to compose directly."
                    : ""
                  : finalBody
              }
              importedHtmlBlocks={
                isImportMode && importedBlocks.length > 0
                  ? importedBlocks
                  : null
              }
              showRefBarOverride={isImportMode ? impShowRef : undefined}
              showDateBarOverride={isImportMode ? impShowDate : undefined}
              headingStyle={effectiveHeadingStyle}
              showSignatoryBlock={effectiveShowSignatory}
              signatureId={
                docSignatureId ||
                (!isImportMode ? activeTemplate?.signatureId : undefined)
              }
              stampId={
                docStampId ||
                (!isImportMode ? activeTemplate?.stampId : undefined)
              }
              signaturePlacement={docSigPlacement}
              stampPlacement={docStampPlacement}
              editableSignPlacement
              onSignPlacementChange={(which, next) =>
                which === "signature"
                  ? setDocSigPlacementsById((prev) => ({
                      ...prev,
                      [activeSigPlacementKey]: next,
                    }))
                  : setDocStampPlacementsById((prev) => ({
                      ...prev,
                      [activeStampPlacementKey]: next,
                    }))
              }
            />
          </A4ScaledPreview>
        </div>
      </div>
        </div>
      </div>

      {/* BULK ISSUE MODAL */}
      <ResponsiveModal
        open={bulkModalOpen}
        onClose={() => {
          if (!bulkIssuing) setBulkModalOpen(false);
        }}
        closeOnBackdrop={!bulkIssuing}
        size="lg"
        title="Bulk Issue Letterhead Documents"
        subtitle={
          activeTemplate
            ? `Template: ${activeTemplate.name} — auto-personalizes name, designation, department, salary, pronouns & unique ref no. for each employee.`
            : undefined
        }
        footer={
          <>
            <button
              type="button"
              disabled={bulkIssuing}
              onClick={() => setBulkModalOpen(false)}
              className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              disabled={bulkIssuing || bulkSelectedKeys.length === 0}
              onClick={handleBulkIssueSubmit}
              className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {bulkIssuing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Users className="w-3.5 h-3.5" />
              )}
              <span>
                {bulkIssuing && bulkProgress
                  ? `Issued ${bulkProgress.done} / ${bulkProgress.total}`
                  : `Issue to ${bulkSelectedKeys.length} Employee${bulkSelectedKeys.length === 1 ? "" : "s"}`}
              </span>
            </button>
          </>
        }
      >
        <div className="space-y-3.5">
          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Filter by Department
              </label>
              <select
                value={bulkDeptFilter}
                disabled={bulkIssuing}
                onChange={(e) => setBulkDeptFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium"
              >
                <option value="ALL">
                  All Departments ({bulkEligibleRecipients.length})
                </option>
                {bulkDepartments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Search Employee
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={bulkSearch}
                  disabled={bulkIssuing}
                  onChange={(e) => setBulkSearch(e.target.value)}
                  placeholder="Name, code, designation..."
                  className="w-full rounded-xl border border-slate-200 pl-8 pr-2.5 py-2 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Selection Controls + E-Sign Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2">
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                disabled={bulkIssuing || bulkFilteredRecipients.length === 0}
                onClick={handleBulkSelectAllVisible}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-indigo-50 hover:border-indigo-200 text-indigo-700 font-semibold disabled:opacity-50 cursor-pointer"
              >
                Select All Visible ({bulkFilteredRecipients.length})
              </button>
              <button
                type="button"
                disabled={bulkIssuing || bulkSelectedKeys.length === 0}
                onClick={handleBulkClearSelection}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 font-semibold disabled:opacity-50 cursor-pointer"
              >
                Clear
              </button>
              <span className="text-[11px] font-semibold text-slate-500">
                {bulkSelectedKeys.length} selected
              </span>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={bulkRequireESign}
                disabled={bulkIssuing}
                onChange={(e) => setBulkRequireESign(e.target.checked)}
                className="rounded border-emerald-400 text-emerald-600"
              />
              <span>Require Employee E-Sign</span>
            </label>
          </div>

          {/* Live Progress Banner */}
          {bulkProgress && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-indigo-950">
                <span>
                  {bulkIssuing
                    ? `Issuing to ${bulkProgress.currentName}...`
                    : "Bulk Issue Complete"}
                </span>
                <span>
                  Issued {bulkProgress.done} / {bulkProgress.total}
                  {bulkProgress.failed > 0
                    ? ` (${bulkProgress.failed} failed)`
                    : ""}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-indigo-100 overflow-hidden">
                <div
                  className="h-full bg-indigo-600 transition-all duration-200"
                  style={{
                    width: `${
                      bulkProgress.total > 0
                        ? Math.round(
                            (bulkProgress.done / bulkProgress.total) * 100
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Employee Checklist */}
          <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
            {bulkFilteredRecipients.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No eligible employees match your current filter.
              </div>
            ) : (
              bulkFilteredRecipients.map((emp) => {
                const checked = bulkSelectedKeys.includes(emp.key);
                return (
                  <label
                    key={emp.key}
                    className={`flex items-center gap-3 px-3 py-2.5 text-xs cursor-pointer transition ${
                      checked ? "bg-indigo-50/50" : "hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={bulkIssuing}
                      onChange={() => handleToggleBulkKey(emp.key)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-900 truncate">
                        {emp.name}{" "}
                        <span className="text-[11px] font-normal text-slate-500">
                          ({emp.empCode})
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {emp.designation} • {emp.department}
                        {emp.email ? ` • ${emp.email}` : ""}
                      </div>
                    </div>
                  </label>
                );
              })
            )}
          </div>
        </div>
      </ResponsiveModal>

      {/* DIRECT EMAIL DELIVERY MODAL */}
      <DocumentStudioEmailModal
        open={emailModalOpen}
        onClose={() => setEmailModalOpen(false)}
        defaultToEmail={draftProfile.email || ""}
        recipientName={draftProfile.name || ""}
        documentTitle={effectiveDocTitle || "Official Document"}
        refNumber={refNumber}
        organizationName={organization.companyName}
        fileName={emailFileName}
        htmlDataUrl={emailHtmlDataUrl}
      />
    </div>
  );
}

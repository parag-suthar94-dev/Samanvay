"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import DocumentLetterheadSheet from "@/components/DocumentLetterheadSheet";
import A4ScaledPreview from "@/components/A4ScaledPreview";
import BannerImageOptions from "@/components/BannerImageOptions";
import HeadingStyleEditor from "@/components/HeadingStyleEditor";
import SignAssetLibrary from "@/components/SignAssetLibrary";
import BrandTextColorEditor, {
  StyledBrandText,
} from "@/components/BrandTextColorEditor";
import RichBodyFormatToolbar from "@/components/RichBodyFormatToolbar";
import DividerStyleEditor from "@/components/DividerStyleEditor";
import { measureImageSize } from "@/lib/image-tools";
import {
  DEFAULT_COMPANY_NAME_COLOR,
  DEFAULT_TAGLINE_COLOR,
} from "@/lib/payslip-config";
import { DOCUMENT_CATEGORIES, type DocumentCategoryKey } from "@/lib/rbac";
import {
  LETTERHEAD_COLOR_PRESETS,
  LETTERHEAD_FONT_OPTIONS,
  TEMPLATE_PLACEHOLDER_GROUPS,
  LOGO_CAPTION_WEIGHT_CSS,
  DEFAULT_SIGNATURE_PLACEMENT,
  DEFAULT_STAMP_PLACEMENT,
  buildReplacementMap,
  computeBannerAutoHeightPx,
  fitPlacementToRatio,
  printLetterheadSheetAsA4,
  renderTemplateString,
  resolveContactIconColor,
  resolveRefDateVisibility,
  resolveSignAssets,
  updateActiveSignAssetPlacement,
  type ContactStripAlign,
  type LogoCaptionWeight,
  type SectionFontKey,
  type DividerStyle,
  type DocumentTemplate,
  type FooterLayoutStyle,
  type FooterMode,
  type HeaderLayoutStyle,
  type HeaderMode,
  type LetterheadConfig,
  type LetterheadFontKey,
  type LetterheadTemplateItem,
  type OrganizationIdentity,
  type PageBorderStyle,
  type RecipientProfile,
  type TemplateCustomField,
  type WatermarkMode,
} from "@/lib/document-studio";
import { InfoTooltip } from "@/components/InfoTooltip";
import ResponsiveModal from "@/components/ResponsiveModal";
import { useWorkspaceSession } from "@/components/AppShell";
import { downloadLetterheadSheetAsPdf } from "@/lib/pdf-export";
import {
  Building2,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FilePlus2,
  FileText,
  ImagePlus,
  Layers,
  Link2,
  Mail,
  MapPin,
  Palette,
  Phone,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Stamp,
  Star,
  Trash2,
  Type,
  X,
} from "lucide-react";

interface Props {
  isReadOnly: boolean;
  organization: OrganizationIdentity;
  initialLetterhead: LetterheadConfig;
  letterheadTemplates?: LetterheadTemplateItem[];
  defaultLetterheadId?: string;
  templates: DocumentTemplate[];
  hasDeletedBuiltIns: boolean;
  roles?: Array<{ roleName: string; label: string }>;
  onUseInStudio?: (letterheadId: string) => void;
  onUpdated: (next: {
    letterheadConfig?: LetterheadConfig;
    letterheadTemplates?: LetterheadTemplateItem[];
    defaultLetterheadId?: string;
    templates?: DocumentTemplate[];
    hasDeletedBuiltIns?: boolean;
  }) => void;
}

export default function DocumentStudioConfigPanel({
  isReadOnly,
  organization,
  initialLetterhead,
  letterheadTemplates = [],
  defaultLetterheadId = "",
  templates,
  hasDeletedBuiltIns,
  roles = [],
  onUseInStudio,
  onUpdated,
}: Props) {
  const [subTab, setSubTab] = useState<"LETTERHEAD" | "TEMPLATES">(
    "LETTERHEAD"
  );

  const lhList = useMemo<LetterheadTemplateItem[]>(() => {
    if (letterheadTemplates.length > 0) return letterheadTemplates;
    return [
      {
        id: defaultLetterheadId || "__FALLBACK_DEFAULT__",
        name: "Primary Organization Letterhead",
        description: "Default organization letterhead configuration.",
        isDefault: true,
        config: initialLetterhead,
      },
    ];
  }, [letterheadTemplates, defaultLetterheadId, initialLetterhead]);

  const { organizations: sessionOrgs, activeOrganizationId } =
    useWorkspaceSession();

  const initialActiveLh = useMemo(
    () =>
      lhList.find((t) => t.isActiveOrgDefault) ||
      lhList.find((t) => t.isDefault) ||
      lhList[0],
    // Intentionally derive initial item cleanly for state lazy initializers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [selectedLhId, setSelectedLhId] = useState<string>(
    () => initialActiveLh?.id || "__NEW__"
  );
  const [lhName, setLhName] = useState<string>(
    () => initialActiveLh?.name || "Primary Organization Letterhead"
  );
  const [lhDescription, setLhDescription] = useState<string>(
    () => initialActiveLh?.description || ""
  );
  const [lhIsDefault, setLhIsDefault] = useState<boolean>(
    () => initialActiveLh?.isDefault ?? true
  );
  const [lhOrganizationId, setLhOrganizationId] = useState<string>(
    () => initialActiveLh?.organizationId || ""
  );
  const [lhOrgFilter, setLhOrgFilter] = useState<string>("ALL");
  const [lh, setLh] = useState<LetterheadConfig>(
    () => initialActiveLh?.config || initialLetterhead
  );
  const [savingLh, setSavingLh] = useState(false);
  const [savingLhActionId, setSavingLhActionId] = useState<string | null>(null);
  const [activeLhSec, setActiveLhSec] = useState<string>("lh-sec-profile");

  // Template Editor State
  const [selectedTplId, setSelectedTplId] = useState<string>(
    () => templates[0]?.id || ""
  );
  const [isCreatingNewTpl, setIsCreatingNewTpl] = useState(false);
  const [tplDraft, setTplDraft] = useState<DocumentTemplate>(() =>
    templates[0]
      ? { ...templates[0], customFields: [...templates[0].customFields] }
      : {
          id: "",
          name: "",
          badge: "Custom Template",
          vaultCategory: "OTHER_DOC",
          documentTitle: "",
          subjectLine: "",
          refPrefix: "HR/DOC",
          showRecipientBlock: true,
          showCandidateAcceptance: false,
          acceptanceLabel: "Recipient Signature & Acceptance",
          customFields: [],
          body: "",
          isSystem: false,
        }
  );
  const [savingTpl, setSavingTpl] = useState(false);
  const [showTplA4Preview, setShowTplA4Preview] = useState(true);
  const bodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lhPreviewSheetRef = useRef<HTMLDivElement | null>(null);
  const tplPreviewSheetRef = useRef<HTMLDivElement | null>(null);

  const sampleRecipient = useMemo<RecipientProfile>(
    () => ({
      key: "emp:sample",
      employeeId: "sample",
      userId: null,
      empCode: "EMP001",
      name: "Aarav Sharma",
      firstName: "Aarav",
      lastName: "Sharma",
      role: "EMPLOYEE",
      roleLabel: "Employee",
      designation: "Senior Software Engineer",
      department: "Engineering",
      employeeType: "Permanent",
      workType: "On-Site",
      shiftName: "General Shift",
      workLocation: lh.jurisdictionCity || "Head Office",
      managerName: "Priya Nair",
      joinDate: "2024-06-01",
      contractEndDate: "",
      email: "aarav.sharma@company.in",
      phone: "+91 98765 43210",
      address: "402 Palm Residency, Mumbai",
      city: "",
      state: "",
      country: "",
      zip: "",
      gender: "Male",
      maritalStatus: "Single",
      dob: "1996-08-14",
      qualification: "B.Tech Computer Science",
      experience: "4 Years",
      panNumber: "ABCDE1234F",
      monthlySalary: 85000,
      basicSalary: 42500,
      hraSalary: 21250,
      specialAllowance: 21250,
    }),
    [lh.jurisdictionCity]
  );

  const tplPreviewLetterhead = useMemo<LetterheadConfig>(() => {
    if (tplDraft.letterheadId) {
      const matched = lhList.find((item) => item.id === tplDraft.letterheadId);
      if (matched) return matched.config;
    }
    return lhList.find((item) => item.isDefault)?.config || lh;
  }, [tplDraft.letterheadId, lhList, lh]);

  const tplPreviewData = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const refNo = `${tplDraft.refPrefix || "HR/DOC"}/${new Date().getFullYear()}/EMP001`;
    const customVals: Record<string, string> = {};
    for (const cf of tplDraft.customFields || []) {
      customVals[cf.key] =
        cf.defaultValue ||
        (cf.type === "date"
          ? todayIso
          : cf.type === "number"
          ? "3"
          : `[${cf.label || cf.key}]`);
    }
    const map = buildReplacementMap({
      recipient: sampleRecipient,
      genderMode: "AUTO",
      femaleMaritalMode: "AUTO",
      letterhead: tplPreviewLetterhead,
      issueDate: todayIso,
      refNumber: refNo,
      customValues: customVals,
    });
    return {
      issueDate: todayIso,
      refNumber: refNo,
      title: renderTemplateString(
        tplDraft.documentTitle || "DOCUMENT PREVIEW",
        map
      ),
      subject: renderTemplateString(tplDraft.subjectLine || "", map),
      body: renderTemplateString(tplDraft.body || "", map),
    };
  }, [tplDraft, sampleRecipient, tplPreviewLetterhead]);

  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<
    | {
        kind: "DELETE_LETTERHEAD";
        item: LetterheadTemplateItem;
        title: string;
        message: string;
        confirmLabel: string;
      }
    | {
        kind: "DELETE_OR_RESET_TEMPLATE";
        mode: "delete" | "reset";
        templateId: string;
        templateName: string;
        title: string;
        message: string;
        confirmLabel: string;
      }
    | null
  >(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  /**
   * Sync from parent ONLY when the server copy actually changed AND the user has
   * no unsaved local edits or an active new-draft letterhead. The documents page
   * refetches on every window `focus` event — which fires right after the native
   * file-picker closes — so a blind reset used to wipe freshly uploaded header/
   * footer images, logos, signatures and stamps before they could be saved.
   */
  const makeLhSnapshot = (
    id: string,
    name: string,
    description: string,
    isDefault: boolean,
    organizationId: string,
    config: LetterheadConfig
  ) =>
    JSON.stringify({ id, name, description, isDefault, organizationId, config });

  const selectedLhIdRef = useRef<string>(selectedLhId);
  selectedLhIdRef.current = selectedLhId;

  const activeServerLh = useMemo(() => {
    if (selectedLhId === "__NEW__") return null;
    return (
      lhList.find((t) => t.id === selectedLhId) ||
      lhList.find((t) => t.isActiveOrgDefault) ||
      lhList.find((t) => t.isDefault) ||
      lhList[0] ||
      null
    );
  }, [lhList, selectedLhId]);

  const filteredLhList = useMemo(() => {
    if (lhOrgFilter === "ALL") return lhList;
    if (lhOrgFilter === "GLOBAL") {
      return lhList.filter((t) => !t.organizationId);
    }
    return lhList.filter((t) => t.organizationId === lhOrgFilter);
  }, [lhList, lhOrgFilter]);

  const lastSyncedSnapshotRef = useRef<string>(
    makeLhSnapshot(
      initialActiveLh?.id || "__NEW__",
      initialActiveLh?.name || "Primary Organization Letterhead",
      initialActiveLh?.description || "",
      initialActiveLh?.isDefault ?? true,
      initialActiveLh?.organizationId || "",
      initialActiveLh?.config || initialLetterhead
    )
  );
  const currentSnapshotRef = useRef<string>("");
  currentSnapshotRef.current = makeLhSnapshot(
    selectedLhId,
    lhName,
    lhDescription,
    lhIsDefault,
    lhOrganizationId,
    lh
  );

  useEffect(() => {
    if (selectedLhIdRef.current === "__NEW__") return;
    if (!activeServerLh) return;
    const incomingSnapshot = makeLhSnapshot(
      activeServerLh.id,
      activeServerLh.name,
      activeServerLh.description || "",
      activeServerLh.isDefault,
      activeServerLh.organizationId || "",
      activeServerLh.config
    );
    const prevSynced = lastSyncedSnapshotRef.current;
    if (incomingSnapshot === prevSynced) return;
    const hasUnsavedLocalEdits = currentSnapshotRef.current !== prevSynced;
    lastSyncedSnapshotRef.current = incomingSnapshot;
    if (!hasUnsavedLocalEdits) {
      setSelectedLhId(activeServerLh.id);
      setLhName(activeServerLh.name);
      setLhDescription(activeServerLh.description || "");
      setLhIsDefault(activeServerLh.isDefault);
      setLhOrganizationId(activeServerLh.organizationId || "");
      setLh(activeServerLh.config);
    }
  }, [activeServerLh]);

  const selectTemplateForEdit = (tpl: DocumentTemplate) => {
    setIsCreatingNewTpl(false);
    setSelectedTplId(tpl.id);
    setTplDraft({
      ...tpl,
      customFields: Array.isArray(tpl.customFields)
        ? tpl.customFields.map((f) => ({ ...f }))
        : [],
    });
  };

  const startNewTemplate = () => {
    setIsCreatingNewTpl(true);
    setSelectedTplId("__NEW__");
    setTplDraft({
      id: "",
      name: "",
      badge: "General HR",
      vaultCategory: "OTHER_DOC",
      documentTitle: "OFFICIAL HR LETTER",
      subjectLine: "Regarding {{designation}} — {{department}}",
      refPrefix: "HR/LTR",
      showRecipientBlock: true,
      showCandidateAcceptance: false,
      acceptanceLabel: "Employee Signature & Date",
      letterheadId: "",
      customFields: [
        {
          key: "effective_date",
          label: "Effective Date",
          type: "date",
          defaultValue: "",
        },
      ],
      body: `Dear **{{honorific}} {{full_name}}**,\n\nWith reference to your role as **{{designation}}** in the **{{department}}** department (ID: **{{emp_code}}**) at **{{company_name}}**, this letter confirms the details effective **{{effective_date}}**.\n\nDuring {{his_her}} association with us, {{he_has}} upheld high professional standards. We wish {{him_her}} continued success.`,
      isSystem: false,
    });
  };

  const handleImageUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    onLoaded: (
      dataUrl: string,
      dims: { width: number; height: number }
    ) => void
  ) => {
    const inputEl = e.target;
    const file = inputEl.files?.[0];
    // Reset so choosing the same file again still fires onChange.
    inputEl.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setBanner({
        type: "error",
        text: "Please choose an image file (PNG, JPG, SVG or WebP).",
      });
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setBanner({
        type: "error",
        text: "Image exceeds 6 MB limit. Please choose a smaller PNG/JPG/SVG/WebP file.",
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || "");
      if (!dataUrl) return;
      let dims = { width: 0, height: 0 };
      try {
        dims = await measureImageSize(dataUrl);
      } catch {
        dims = { width: 0, height: 0 };
      }
      onLoaded(dataUrl, dims);
    };
    reader.onerror = () => {
      setBanner({
        type: "error",
        text: "Could not read the selected image. Please try another file.",
      });
    };
    reader.readAsDataURL(file);
  };

  const pullFromOrganization = () => {
    const matchedSessionOrg = lhOrganizationId
      ? sessionOrgs.find((o) => o.id === lhOrganizationId)
      : null;
    const srcOrg = matchedSessionOrg || organization;
    const srcNameColor = matchedSessionOrg
      ? matchedSessionOrg.payslipConfig?.companyNameColor
      : organization.companyNameColor;
    const srcTagColor = matchedSessionOrg
      ? matchedSessionOrg.payslipConfig?.taglineColor
      : organization.taglineColor;
    setLh((prev) => ({
      ...prev,
      useOrgDefaults: true,
      syncOrgBrandColors: true,
      companyName: srcOrg.companyName || prev.companyName,
      tagline: srcOrg.companyTagline || prev.tagline,
      companyNameColor:
        srcNameColor || prev.companyNameColor || DEFAULT_COMPANY_NAME_COLOR,
      taglineColor: srcTagColor || prev.taglineColor || DEFAULT_TAGLINE_COLOR,
      registeredAddress: srcOrg.companyAddress || prev.registeredAddress,
      email: srcOrg.companyEmail || prev.email,
      phone: srcOrg.companyPhone || prev.phone,
      website: srcOrg.companyWebsite || prev.website,
      gstin: srcOrg.companyTaxId || prev.gstin,
      logoSource:
        matchedSessionOrg && matchedSessionOrg.companyLogo
          ? "CUSTOM"
          : prev.logoSource,
      customLogoUrl:
        matchedSessionOrg && matchedSessionOrg.companyLogo
          ? matchedSessionOrg.companyLogo
          : prev.customLogoUrl,
    }));
    setBanner({
      type: "success",
      text: `Synced Company Name, Tagline, Multi-Color Brand Text Styling, Logo, Address, Phone, Email, Website & Tax ID from ${
        matchedSessionOrg
          ? matchedSessionOrg.brandName || matchedSessionOrg.companyName
          : "Organization Settings"
      }.`,
    });
  };

  const selectLetterheadForEdit = (item: LetterheadTemplateItem) => {
    lastSyncedSnapshotRef.current = makeLhSnapshot(
      item.id,
      item.name,
      item.description || "",
      item.isDefault,
      item.organizationId || "",
      item.config
    );
    setSelectedLhId(item.id);
    setLhName(item.name);
    setLhDescription(item.description || "");
    setLhIsDefault(item.isDefault);
    setLhOrganizationId(item.organizationId || "");
    setLh(item.config);
    setBanner(null);
  };

  const startNewLetterheadDraft = () => {
    const targetOrgId = activeOrganizationId || "";
    const hasDefaultForOrg = lhList.some(
      (t) => (t.organizationId || "") === targetOrgId && t.isDefault
    );
    setSelectedLhId("__NEW__");
    setLhName(`Letterhead Design ${lhList.length + 1}`);
    setLhDescription("");
    setLhOrganizationId(targetOrgId);
    setLhIsDefault(!hasDefaultForOrg);
    setBanner({
      type: "success",
      text: "Started a new letterhead draft from current styling. Tag it to an organization (or Global Fallback), customize branding/signatures, and click 'Create Letterhead Template'.",
    });
  };

  const handleSaveLetterhead = async (opts?: { saveAsNew?: boolean }) => {
    const cleanName = lhName.trim();
    if (!cleanName) {
      setBanner({
        type: "error",
        text: "Please enter a Letterhead Template Name before saving.",
      });
      return;
    }
    const saveAsNew = Boolean(opts?.saveAsNew) || selectedLhId === "__NEW__";
    setSavingLh(true);
    setBanner(null);
    try {
      const res = await fetch("/api/document-studio", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          letterheadId: saveAsNew ? undefined : selectedLhId,
          name: cleanName,
          description: lhDescription.trim(),
          organizationId: lhOrganizationId || null,
          isDefault: lhIsDefault,
          saveAsNew,
          letterheadConfig: lh,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data.error || "Failed to save letterhead template.",
        });
        return;
      }
      const nextTemplates: LetterheadTemplateItem[] =
        data.letterheadTemplates || [];
      const nextDefaultConfig: LetterheadConfig = data.letterheadConfig || lh;
      onUpdated({
        letterheadConfig: nextDefaultConfig,
        letterheadTemplates: nextTemplates,
        defaultLetterheadId: data.defaultLetterheadId,
      });

      const savedItem =
        nextTemplates.find((t) => t.id === data.savedId) ||
        nextTemplates.find((t) => t.isActiveOrgDefault) ||
        nextTemplates.find((t) => t.isDefault) ||
        nextTemplates[0];
      if (savedItem) {
        lastSyncedSnapshotRef.current = makeLhSnapshot(
          savedItem.id,
          savedItem.name,
          savedItem.description || "",
          savedItem.isDefault,
          savedItem.organizationId || "",
          savedItem.config
        );
        setSelectedLhId(savedItem.id);
        setLhName(savedItem.name);
        setLhDescription(savedItem.description || "");
        setLhIsDefault(savedItem.isDefault);
        setLhOrganizationId(savedItem.organizationId || "");
        setLh(savedItem.config);
      }

      setBanner({
        type: "success",
        text: saveAsNew
          ? `Saved new letterhead template "${cleanName}"${
              savedItem?.isDefault ? " and set as Organization Default" : ""
            }!`
          : `Updated letterhead template "${cleanName}"${
              savedItem?.isDefault ? " (Organization Default)" : ""
            }!`,
      });
    } catch {
      setBanner({
        type: "error",
        text: "Network error saving letterhead template.",
      });
    } finally {
      setSavingLh(false);
    }
  };

  const handleSetDefaultLetterhead = async (item: LetterheadTemplateItem) => {
    setSavingLhActionId(item.id);
    setBanner(null);
    try {
      const res = await fetch("/api/document-studio", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SET_DEFAULT_LETTERHEAD",
          letterheadId: item.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data.error || "Failed to update Organization Default letterhead.",
        });
        return;
      }
      const nextTemplates: LetterheadTemplateItem[] =
        data.letterheadTemplates || [];
      onUpdated({
        letterheadConfig: data.letterheadConfig,
        letterheadTemplates: nextTemplates,
        defaultLetterheadId: data.defaultLetterheadId,
      });
      if (selectedLhId !== "__NEW__") {
        const currentServer = nextTemplates.find((t) => t.id === selectedLhId);
        if (currentServer) {
          setLhIsDefault(currentServer.isDefault);
          lastSyncedSnapshotRef.current = makeLhSnapshot(
            currentServer.id,
            currentServer.name,
            currentServer.description || "",
            currentServer.isDefault,
            currentServer.organizationId || "",
            currentServer.config
          );
        }
      }
      setBanner({
        type: "success",
        text: `"${item.name}" is now the Organization Default Letterhead!`,
      });
    } catch {
      setBanner({
        type: "error",
        text: "Network error updating Organization Default letterhead.",
      });
    } finally {
      setSavingLhActionId(null);
    }
  };

  const handleDuplicateLetterhead = async (item: LetterheadTemplateItem) => {
    setSavingLhActionId(item.id);
    setBanner(null);
    try {
      const res = await fetch("/api/document-studio", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DUPLICATE_LETTERHEAD",
          letterheadId: item.id,
          name: `${item.name} (Copy)`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data.error || "Failed to duplicate letterhead template.",
        });
        return;
      }
      const nextTemplates: LetterheadTemplateItem[] =
        data.letterheadTemplates || [];
      onUpdated({
        letterheadConfig: data.letterheadConfig,
        letterheadTemplates: nextTemplates,
        defaultLetterheadId: data.defaultLetterheadId,
      });
      const created = nextTemplates.find((t) => t.id === data.createdId);
      if (created) selectLetterheadForEdit(created);
      setBanner({
        type: "success",
        text: `Created copy "${created?.name || `${item.name} (Copy)`}". Customize it without affecting Organization Default.`,
      });
    } catch {
      setBanner({
        type: "error",
        text: "Network error duplicating letterhead template.",
      });
    } finally {
      setSavingLhActionId(null);
    }
  };

  const handleDeleteLetterhead = (item: LetterheadTemplateItem) => {
    if (lhList.length <= 1) {
      setBanner({
        type: "error",
        text: "Cannot delete the last remaining letterhead template.",
      });
      return;
    }
    const warnMsg = item.isDefault
      ? `Delete Organization Default letterhead "${item.name}"? Another saved letterhead will automatically become the new Organization Default.`
      : `Delete letterhead template "${item.name}"?`;
    setConfirmDialog({
      kind: "DELETE_LETTERHEAD",
      item,
      title: "Delete Letterhead Template",
      message: warnMsg,
      confirmLabel: "Delete Letterhead",
    });
  };

  const performDeleteLetterhead = async (item: LetterheadTemplateItem) => {
    setSavingLhActionId(item.id);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/document-studio?letterheadId=${encodeURIComponent(item.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data.error || "Failed to delete letterhead template.",
        });
        return;
      }
      const nextTemplates: LetterheadTemplateItem[] =
        data.letterheadTemplates || [];
      onUpdated({
        letterheadConfig: data.letterheadConfig,
        letterheadTemplates: nextTemplates,
        defaultLetterheadId: data.defaultLetterheadId,
      });
      if (selectedLhId === item.id) {
        const nextActive =
          nextTemplates.find((t) => t.isDefault) || nextTemplates[0];
        if (nextActive) selectLetterheadForEdit(nextActive);
      }
      setBanner({
        type: "success",
        text: `Deleted letterhead template "${item.name}".`,
      });
    } catch {
      setBanner({
        type: "error",
        text: "Network error deleting letterhead template.",
      });
    } finally {
      setSavingLhActionId(null);
    }
  };

  const insertTokenAtCursor = (token: string) => {
    const el = bodyTextareaRef.current;
    if (!el) {
      setTplDraft((p) => ({ ...p, body: `${p.body}${token}` }));
      return;
    }
    const start = el.selectionStart ?? tplDraft.body.length;
    const end = el.selectionEnd ?? tplDraft.body.length;
    const nextBody =
      tplDraft.body.slice(0, start) + token + tplDraft.body.slice(end);
    setTplDraft((p) => ({ ...p, body: nextBody }));
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + token.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplDraft.name.trim() || !tplDraft.body.trim()) {
      setBanner({
        type: "error",
        text: "Template Name and Template Body are required.",
      });
      return;
    }
    setSavingTpl(true);
    setBanner(null);
    try {
      const res = await fetch("/api/document-studio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template: {
            ...tplDraft,
            id: isCreatingNewTpl ? "" : tplDraft.id,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data.error || "Failed to save template.",
        });
        return;
      }
      const nextList: DocumentTemplate[] = data.templates || [];
      onUpdated({
        templates: nextList,
        hasDeletedBuiltIns: data.hasDeletedBuiltIns,
      });
      const saved = nextList.find((t) => t.id === data.savedId) || nextList[0];
      if (saved) selectTemplateForEdit(saved);
      setBanner({
        type: "success",
        text: isCreatingNewTpl
          ? `Created new template "${tplDraft.name}"!`
          : `Updated template "${tplDraft.name}"!`,
      });
    } catch {
      setBanner({ type: "error", text: "Network error saving template." });
    } finally {
      setSavingTpl(false);
    }
  };

  const handleDuplicateTemplate = () => {
    setIsCreatingNewTpl(true);
    setSelectedTplId("__NEW__");
    setTplDraft((prev) => ({
      ...prev,
      id: "",
      name: `${prev.name} (Copy)`,
      isSystem: false,
    }));
    setBanner({
      type: "success",
      text: "Cloned into a new draft — customize and click 'Create Template' to save.",
    });
  };

  const handleDeleteOrResetTemplate = (mode: "delete" | "reset") => {
    if (!tplDraft.id) return;
    const msg =
      mode === "reset"
        ? `Reset "${tplDraft.name}" back to its factory default wording?`
        : `Delete template "${tplDraft.name}" from Document Studio?`;
    setConfirmDialog({
      kind: "DELETE_OR_RESET_TEMPLATE",
      mode,
      templateId: tplDraft.id,
      templateName: tplDraft.name,
      title: mode === "reset" ? "Reset Document Template" : "Delete Document Template",
      message: msg,
      confirmLabel: mode === "reset" ? "Reset to Default" : "Delete Template",
    });
  };

  const performDeleteOrResetTemplate = async (
    mode: "delete" | "reset",
    templateId: string,
    templateName: string
  ) => {
    setBanner(null);
    try {
      const res = await fetch(
        `/api/document-studio?templateId=${encodeURIComponent(
          templateId
        )}&mode=${mode}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data.error || "Failed to modify template.",
        });
        return;
      }
      const nextList: DocumentTemplate[] = data.templates || [];
      onUpdated({
        templates: nextList,
        hasDeletedBuiltIns: data.hasDeletedBuiltIns,
      });
      const target =
        mode === "reset"
          ? nextList.find((t) => t.id === templateId) || nextList[0]
          : nextList[0];
      if (target) selectTemplateForEdit(target);
      setBanner({
        type: "success",
        text:
          mode === "reset"
            ? `Reset "${templateName}" to original default.`
            : `Deleted template "${templateName}".`,
      });
    } catch {
      setBanner({ type: "error", text: "Network error updating templates." });
    }
  };

  const handleConfirmDialogAction = async () => {
    if (!confirmDialog) return;
    setConfirmBusy(true);
    try {
      if (confirmDialog.kind === "DELETE_LETTERHEAD") {
        await performDeleteLetterhead(confirmDialog.item);
      } else {
        await performDeleteOrResetTemplate(
          confirmDialog.mode,
          confirmDialog.templateId,
          confirmDialog.templateName
        );
      }
      setConfirmDialog(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleRestoreBuiltIns = async () => {
    setBanner(null);
    try {
      const res = await fetch("/api/document-studio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "RESTORE_BUILTINS" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data.error || "Failed to restore built-in templates.",
        });
        return;
      }
      onUpdated({
        templates: data.templates,
        hasDeletedBuiltIns: data.hasDeletedBuiltIns,
      });
      setBanner({
        type: "success",
        text: "Restored all built-in HR & Legal templates.",
      });
    } catch {
      setBanner({
        type: "error",
        text: "Network error restoring built-in templates.",
      });
    }
  };

  const addCustomFieldRow = () => {
    const idx = tplDraft.customFields.length + 1;
    const nextField: TemplateCustomField = {
      key: `custom_field_${idx}`,
      label: `Custom Field ${idx}`,
      type: "text",
      defaultValue: "",
    };
    setTplDraft((p) => ({
      ...p,
      customFields: [...p.customFields, nextField],
    }));
  };

  return (
    <div className="space-y-5">
      {/* Configuration Sub-Navigation */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center rounded-xl bg-slate-100 p-1 gap-1">
          <button
            type="button"
            onClick={() => setSubTab("LETTERHEAD")}
            className={`h-9 px-3.5 rounded-lg text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
              subTab === "LETTERHEAD"
                ? "bg-slate-900 text-white shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Palette className="w-3.5 h-3.5 shrink-0" />
            <span>1. Letterhead Templates ({lhList.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab("TEMPLATES")}
            className={`h-9 px-3.5 rounded-lg text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
              subTab === "TEMPLATES"
                ? "bg-slate-900 text-white shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>2. Document Templates ({templates.length})</span>
          </button>
        </div>

        {subTab === "LETTERHEAD" && !isReadOnly && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={pullFromOrganization}
              className="h-9 px-3 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
              <span>Pull from Organization</span>
            </button>
            {selectedLhId !== "__NEW__" && (
              <button
                type="button"
                disabled={savingLh}
                onClick={() => handleSaveLetterhead({ saveAsNew: true })}
                title="Save your current design as an additional saved letterhead without overwriting the existing template or changing the Organization Default."
                className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span>Save as New</span>
              </button>
            )}
            <button
              type="button"
              disabled={savingLh}
              onClick={() => handleSaveLetterhead()}
              className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
            >
              <Save className="w-3.5 h-3.5 shrink-0" />
              <span>
                {savingLh
                  ? "Saving..."
                  : selectedLhId === "__NEW__"
                  ? "Create Letterhead Template"
                  : "Save Letterhead Template"}
              </span>
            </button>
          </div>
        )}
      </div>

      {banner && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 ${
            banner.type === "error"
              ? "bg-rose-50 border-rose-200 text-rose-800"
              : "bg-emerald-50 border-emerald-200 text-emerald-900"
          }`}
        >
          <div className="flex items-center gap-2">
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

      {subTab === "LETTERHEAD" ? (
        /* =====================================================================
           SECTION 1: MULTI-LETTERHEAD MANAGER + CUSTOM LETTERHEAD DESIGNER
           ===================================================================== */
        <div className="space-y-5">
          {/* SAVED LETTERHEAD TEMPLATES GALLERY */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-indigo-600" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Saved Letterhead Templates ({filteredLhList.length}
                    {lhOrgFilter !== "ALL" ? ` of ${lhList.length}` : ""})
                  </h3>
                  <InfoTooltip text="Create multiple letterheads and tag each to a created organization (or Global Fallback). Each organization maintains its own automatic default letterhead when active, while all templates remain selectable for one-time use in Document Studio." />
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Each created organization can have its own <strong>Org Default Letterhead</strong>. Switch active organization in the top bar or select any template below to edit or use once.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {sessionOrgs.length > 0 && (
                  <select
                    value={lhOrgFilter}
                    onChange={(e) => setLhOrgFilter(e.target.value)}
                    aria-label="Filter letterheads by organization"
                    className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/30"
                  >
                    <option value="ALL">All Organizations ({lhList.length})</option>
                    <option value="GLOBAL">Global Fallback Only</option>
                    {sessionOrgs.map((org) => {
                      const oid = org.id || "default";
                      return (
                        <option key={oid} value={oid}>
                          {org.brandName || org.companyName}
                          {org.id === activeOrganizationId ? " (Active)" : ""}
                        </option>
                      );
                    })}
                  </select>
                )}
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={startNewLetterheadDraft}
                    className={`h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition border ${
                      selectedLhId === "__NEW__"
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                        : "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>New Letterhead Template</span>
                  </button>
                )}
              </div>
            </div>

            {filteredLhList.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center space-y-2">
                <p className="text-xs font-semibold text-slate-700">
                  No letterhead templates tagged to this filter yet.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setLhOrgFilter("ALL")}
                    className="h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Show All Templates
                  </button>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        startNewLetterheadDraft();
                        if (lhOrgFilter !== "ALL") {
                          setLhOrganizationId(
                            lhOrgFilter === "GLOBAL" ? "" : lhOrgFilter
                          );
                        }
                      }}
                      className="h-8 px-3 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Create One Now
                    </button>
                  )}
                </div>
              </div>
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredLhList.map((item) => {
                const isEditing = selectedLhId === item.id;
                const isBusy = savingLhActionId === item.id;
                const taggedOrg = item.organizationId
                  ? sessionOrgs.find((o) => o.id === item.organizationId)
                  : null;
                const scopeLabel = taggedOrg
                  ? taggedOrg.brandName || taggedOrg.companyName
                  : "Global Fallback";
                const isActiveOrgDef =
                  Boolean(item.isActiveOrgDefault) ||
                  (Boolean(activeOrganizationId) &&
                    item.organizationId === activeOrganizationId &&
                    item.isDefault);
                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-3.5 transition flex flex-col justify-between gap-3 ${
                      isEditing
                        ? "border-indigo-500 bg-indigo-50/30 ring-2 ring-indigo-500/15"
                        : isActiveOrgDef
                        ? "border-emerald-300 bg-emerald-50/25 hover:border-emerald-400"
                        : item.isDefault
                        ? "border-amber-200/90 bg-amber-50/20 hover:border-amber-300"
                        : "border-slate-200 bg-slate-50/40 hover:border-slate-300"
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold text-slate-900 truncate">
                              {item.name}
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold shrink-0">
                              <Building2 className="w-2.5 h-2.5" />
                              <span>{scopeLabel}</span>
                            </span>
                            {item.isDefault && (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${
                                  isActiveOrgDef
                                    ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                                    : "bg-amber-100 text-amber-800 border-amber-200"
                                }`}
                              >
                                <Star
                                  className={`w-2.5 h-2.5 ${
                                    isActiveOrgDef
                                      ? "fill-emerald-500 text-emerald-600"
                                      : "fill-amber-500 text-amber-600"
                                  }`}
                                />
                                <span>
                                  {isActiveOrgDef
                                    ? "Active Org Default"
                                    : item.organizationId
                                      ? `Default for ${scopeLabel}`
                                      : "Global Default"}
                                </span>
                              </span>
                            )}
                            {isEditing && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-bold shrink-0">
                                Editing
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            {item.description ||
                              item.config.companyName ||
                              organization.companyName}
                          </p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0 pt-0.5" title="Color Palette & Header Mode">
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white shadow-2xs"
                            style={{ backgroundColor: item.config.primaryColor }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white shadow-2xs"
                            style={{ backgroundColor: item.config.secondaryColor }}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                        <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-medium">
                          {item.config.headerMode === "IMAGE_BANNER"
                            ? "Custom Banner Header"
                            : item.config.headerMode === "NONE_PREPRINTED"
                            ? "Pre-Printed Paper"
                            : `Designed (${item.config.headerLayout})`}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-medium">
                          {(item.config.signatureLibrary || []).length} Signs ·{" "}
                          {(item.config.stampLibrary || []).length} Stamps
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/70">
                      <button
                        type="button"
                        onClick={() => selectLetterheadForEdit(item)}
                        className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold border inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer transition ${
                          isEditing
                            ? "bg-indigo-600 text-white border-indigo-600"
                            : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        {isEditing ? "Editing Now" : "Edit Design"}
                      </button>

                      {onUseInStudio && (
                        <button
                          type="button"
                          onClick={() => onUseInStudio(item.id)}
                          title="Open Document Studio using this letterhead once without changing the Organization Default."
                          className="h-7 px-2.5 rounded-lg text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3 shrink-0" />
                          <span>Use Once</span>
                        </button>
                      )}

                      {!isReadOnly && !item.isDefault && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSetDefaultLetterhead(item)}
                          title="Make this the default letterhead across Document Studio and automatic Vault letters."
                          className="h-7 px-2.5 rounded-lg text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Star className="w-3 h-3 shrink-0" />
                          <span>{isBusy ? "Setting..." : "Set Default"}</span>
                        </button>
                      )}

                      {!isReadOnly && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDuplicateLetterhead(item)}
                            title="Duplicate this letterhead as a new non-default template"
                            className="h-7 w-7 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-white border border-transparent hover:border-slate-200 disabled:opacity-50 shrink-0 cursor-pointer ml-auto"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy || lhList.length <= 1}
                            onClick={() => handleDeleteLetterhead(item)}
                            title={
                              lhList.length <= 1
                                ? "At least one organization letterhead must remain."
                                : "Delete letterhead template"
                            }
                            className="h-7 w-7 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-600 hover:bg-white border border-transparent hover:border-rose-200 disabled:opacity-30 shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            )}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-6 space-y-5 xl:sticky xl:top-[4.5rem] xl:max-h-[calc(100vh-5.5rem)] xl:overflow-y-auto xl:overscroll-contain xl:pr-2 xl:pb-6">
              {/* COMPACT STICKY TOP-TO-BOTTOM JUMP BAR */}
              <div className="sticky top-0 z-20 bg-white/95 backdrop-blur-xs rounded-2xl border border-slate-200/90 px-3 py-2 shadow-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1 whitespace-nowrap shrink-0">
                    Page Flow:
                  </span>
                  {(
                    [
                      { id: "lh-sec-profile", label: "1. Profile" },
                      { id: "lh-sec-header", label: "2. Header" },
                      { id: "lh-sec-body", label: "3. Body & Canvas" },
                      { id: "lh-sec-signatory", label: "4. Signatory" },
                      { id: "lh-sec-footer", label: "5. Footer" },
                    ] as const
                  ).map((sec) => (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => {
                        setActiveLhSec(sec.id);
                        document
                          .getElementById(sec.id)
                          ?.scrollIntoView({ behavior: "smooth", block: "start" });
                      }}
                      className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center whitespace-nowrap shrink-0 border transition cursor-pointer ${
                        activeLhSec === sec.id
                          ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200"
                      }`}
                    >
                      {sec.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 1. TEMPLATE IDENTITY & ORGANIZATION PROFILE */}
              <div id="lh-sec-profile" className="space-y-4 scroll-mt-16">
                {/* TEMPLATE IDENTITY & DEFAULT SETTING */}
                <div className="bg-white rounded-2xl border border-indigo-200/80 p-5 shadow-2xs space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-indigo-600 shrink-0" />
                      <h3 className="text-sm font-bold text-slate-900">
                        {selectedLhId === "__NEW__"
                          ? "1. New Letterhead Template Identity"
                          : "1. Template Identity & Organization Profile"}
                      </h3>
                    </div>
                    {lhIsDefault ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold whitespace-nowrap shrink-0">
                        <Star className="w-3 h-3 fill-amber-500 text-amber-600 shrink-0" />
                        <span>
                          {lhOrganizationId ? "Tagged Org Default" : "Global Default"}
                        </span>
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold whitespace-nowrap shrink-0">
                        Optional / One-Time Use
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Template Name *
                      </label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={lhName}
                        onChange={(e) => setLhName(e.target.value)}
                        placeholder="e.g., Corporate Indigo Letterhead"
                        className="h-9 w-full rounded-xl border border-slate-300 px-3 text-xs font-semibold focus:outline-hidden focus:ring-2 focus:ring-indigo-500/30"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Purpose / Note
                      </label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={lhDescription}
                        onChange={(e) => setLhDescription(e.target.value)}
                        placeholder="e.g., For sister concern or formal legal letters"
                        className="h-9 w-full rounded-xl border border-slate-300 px-3 text-xs focus:outline-hidden focus:ring-2 focus:ring-indigo-500/30"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1">
                      <Building2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span>Tag to Created Organization</span>
                      <InfoTooltip text="Tag this letterhead to one of your created organizations so it automatically becomes active when you switch to that organization. Other templates can still be selected anytime for one-time use." />
                    </label>
                    <select
                      disabled={isReadOnly}
                      value={lhOrganizationId}
                      onChange={(e) => {
                        const nextOrgId = e.target.value;
                        setLhOrganizationId(nextOrgId);
                        const hasDefaultForOrg = lhList.some(
                          (t) =>
                            t.id !== selectedLhId &&
                            (t.organizationId || "") === nextOrgId &&
                            t.isDefault
                        );
                        if (!hasDefaultForOrg) {
                          setLhIsDefault(true);
                        }
                      }}
                      className="h-9 w-full rounded-xl border border-slate-300 px-3 text-xs font-semibold bg-white focus:outline-hidden focus:ring-2 focus:ring-indigo-500/30"
                    >
                      <option value="">
                        Global Fallback (Shared Across Unassigned Organizations)
                      </option>
                      {sessionOrgs.map((org) => {
                        const oid = org.id || "default";
                        return (
                          <option key={oid} value={oid}>
                            {org.brandName} — {org.companyName}
                            {org.id === activeOrganizationId
                              ? " (Active Org)"
                              : ""}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      disabled={
                        isReadOnly ||
                        (selectedLhId !== "__NEW__" &&
                          Boolean(activeServerLh?.isDefault) &&
                          (activeServerLh?.organizationId || "") === lhOrganizationId)
                      }
                      checked={lhIsDefault}
                      onChange={(e) => setLhIsDefault(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span>
                      {lhOrganizationId
                        ? "Set as Default Letterhead for Tagged Organization"
                        : "Set as Global Fallback Default Letterhead"}
                    </span>
                    <InfoTooltip text="Each tagged organization can have its own independent Default Letterhead for Document Studio and automated Vault letters. To switch defaults within the same organization, promote another letterhead using 'Set Default' in the gallery above." />
                  </label>
                </div>

                {/* ORGANIZATION DETAILS, CIN, TIN, GSTIN, CONTACT */}
                <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-indigo-600 shrink-0" />
                      <h3 className="text-sm font-bold text-slate-900">
                        Company Identity, CIN, TIN, GST & Contact Details
                      </h3>
                    </div>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 cursor-pointer whitespace-nowrap shrink-0">
                      <input
                        type="checkbox"
                        disabled={isReadOnly}
                        checked={lh.useOrgDefaults}
                        onChange={(e) => {
                          const nextSync = e.target.checked;
                          setLh((p) =>
                            nextSync
                              ? {
                                  ...p,
                                  useOrgDefaults: true,
                                  syncOrgBrandColors: true,
                                  companyName:
                                    organization.companyName || p.companyName,
                                  tagline:
                                    organization.companyTagline !== undefined &&
                                    organization.companyTagline !== ""
                                      ? organization.companyTagline
                                      : p.tagline,
                                  companyNameColor:
                                    organization.companyNameColor ||
                                    p.companyNameColor ||
                                    DEFAULT_COMPANY_NAME_COLOR,
                                  taglineColor:
                                    organization.taglineColor ||
                                    p.taglineColor ||
                                    DEFAULT_TAGLINE_COLOR,
                                  registeredAddress:
                                    organization.companyAddress ||
                                    p.registeredAddress,
                                  email: organization.companyEmail || p.email,
                                  phone: organization.companyPhone || p.phone,
                                  website: organization.companyWebsite || p.website,
                                  gstin: organization.companyTaxId || p.gstin,
                                }
                              : {
                                  ...p,
                                  useOrgDefaults: false,
                                  syncOrgBrandColors: false,
                                }
                          );
                        }}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>Auto-sync Organization Data & Colors</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Company Legal Title
                      </label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={lh.companyName}
                        onChange={(e) =>
                          setLh((p) => ({
                            ...p,
                            useOrgDefaults: false,
                            companyName: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Company Tagline / Motto
                      </label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={lh.tagline}
                        onChange={(e) =>
                          setLh((p) => ({
                            ...p,
                            useOrgDefaults: false,
                            tagline: e.target.value,
                          }))
                        }
                        placeholder="e.g., Excellence in Operations & Technology"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>

                    {/* Company Name & Tagline Color Settings (Sync from Org or Custom) */}
                    <div className="sm:col-span-2 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-slate-800">
                            Company Name & Tagline Color Styling
                          </div>
                          <p className="text-[10px] text-slate-500">
                            {lh.syncOrgBrandColors
                              ? "Synced automatically with Organization Settings brand colors."
                              : "Custom multi-word / gradient colors configured specifically for this letterhead."}
                          </p>
                        </div>
                        <label className="h-8 inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-700 bg-white border border-indigo-200 px-2.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={isReadOnly}
                            checked={Boolean(lh.syncOrgBrandColors)}
                            onChange={(e) => {
                              const syncOn = e.target.checked;
                              setLh((p) => ({
                                ...p,
                                syncOrgBrandColors: syncOn,
                                companyNameColor: syncOn
                                  ? organization.companyNameColor ||
                                    p.companyNameColor ||
                                    DEFAULT_COMPANY_NAME_COLOR
                                  : p.companyNameColor || DEFAULT_COMPANY_NAME_COLOR,
                                taglineColor: syncOn
                                  ? organization.taglineColor ||
                                    p.taglineColor ||
                                    DEFAULT_TAGLINE_COLOR
                                  : p.taglineColor || DEFAULT_TAGLINE_COLOR,
                              }));
                            }}
                            className="rounded border-slate-300 text-indigo-600"
                          />
                          <span>Sync Colors from Organization</span>
                        </label>
                      </div>

                      {lh.syncOrgBrandColors ? (
                        <div className="rounded-xl bg-white border border-slate-200 px-3 py-2.5 flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div
                              className="text-sm font-extrabold truncate"
                              style={{ color: lh.primaryColor }}
                            >
                              <StyledBrandText
                                text={lh.companyName || "Company Legal Title"}
                                config={lh.companyNameColor}
                              />
                            </div>
                            {lh.tagline && (
                              <div
                                className="text-[11px] font-semibold truncate"
                                style={{ color: lh.secondaryColor }}
                              >
                                <StyledBrandText
                                  text={lh.tagline}
                                  config={lh.taglineColor}
                                />
                              </div>
                            )}
                          </div>
                          {!isReadOnly && (
                            <button
                              type="button"
                              onClick={() =>
                                setLh((p) => ({ ...p, syncOrgBrandColors: false }))
                              }
                              className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-semibold inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Customize Separately
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-3">
                          <BrandTextColorEditor
                            label="Company Name Font Color"
                            sampleText={lh.companyName || "Company Legal Title"}
                            disabled={isReadOnly}
                            value={lh.companyNameColor || DEFAULT_COMPANY_NAME_COLOR}
                            onChange={(nextCfg) =>
                              setLh((p) => ({
                                ...p,
                                syncOrgBrandColors: false,
                                companyNameColor: nextCfg,
                              }))
                            }
                          />
                          <BrandTextColorEditor
                            label="Tagline Font Color"
                            sampleText={
                              lh.tagline || "Excellence in Operations & People"
                            }
                            disabled={isReadOnly}
                            value={lh.taglineColor || DEFAULT_TAGLINE_COLOR}
                            onChange={(nextCfg) =>
                              setLh((p) => ({
                                ...p,
                                syncOrgBrandColors: false,
                                taglineColor: nextCfg,
                              }))
                            }
                          />
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        CIN (Corporate Identity No.)
                      </label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={lh.cin}
                        onChange={(e) =>
                          setLh((p) => ({ ...p, cin: e.target.value }))
                        }
                        placeholder="U72900MH2022PTC..."
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        GSTIN
                      </label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={lh.gstin}
                        onChange={(e) =>
                          setLh((p) => ({ ...p, gstin: e.target.value }))
                        }
                        placeholder="27AABCO1234F1Z5"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        TIN (Tax Identification No.)
                      </label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={lh.tin}
                        onChange={(e) =>
                          setLh((p) => ({ ...p, tin: e.target.value }))
                        }
                        placeholder="Optional TIN"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Company PAN / Reg. No.
                      </label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={lh.pan}
                        onChange={(e) =>
                          setLh((p) => ({ ...p, pan: e.target.value }))
                        }
                        placeholder="AABCO1234F"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Registered Office Address
                      </label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={lh.registeredAddress}
                        onChange={(e) =>
                          setLh((p) => ({
                            ...p,
                            useOrgDefaults: false,
                            registeredAddress: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Branch / Corporate Office Address (Optional)
                      </label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={lh.branchAddress}
                        onChange={(e) =>
                          setLh((p) => ({ ...p, branchAddress: e.target.value }))
                        }
                        placeholder="Optional secondary office address"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Phone Number
                      </label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={lh.phone}
                        onChange={(e) =>
                          setLh((p) => ({
                            ...p,
                            useOrgDefaults: false,
                            phone: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Official Email ID
                      </label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={lh.email}
                        onChange={(e) =>
                          setLh((p) => ({
                            ...p,
                            useOrgDefaults: false,
                            email: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Website
                      </label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={lh.website}
                        onChange={(e) =>
                          setLh((p) => ({
                            ...p,
                            useOrgDefaults: false,
                            website: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Legal Jurisdiction City
                      </label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={lh.jurisdictionCity}
                        onChange={(e) =>
                          setLh((p) => ({
                            ...p,
                            jurisdictionCity: e.target.value,
                          }))
                        }
                        placeholder="Mumbai / Bengaluru / Delhi"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. HEADER (TOP OF PAGE) */}
              <div
                id="lh-sec-header"
                className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs space-y-4 scroll-mt-16"
              >
                <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2.5">
                  2. Header (Top of Page) — Custom Layout or Image Banner
                </h3>

                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { id: "DESIGNED", label: "Create Custom Header" },
                      { id: "IMAGE_BANNER", label: "Header as Image" },
                      { id: "NONE_PREPRINTED", label: "Pre-Printed Blank" },
                    ] as Array<{ id: HeaderMode; label: string }>
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => setLh((p) => ({ ...p, headerMode: m.id }))}
                      className={`flex-1 min-w-fit h-9 px-3 rounded-xl text-xs font-semibold border inline-flex items-center justify-center whitespace-nowrap transition cursor-pointer ${
                        lh.headerMode === m.id
                          ? "bg-indigo-600 text-white border-indigo-600"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {lh.headerMode === "IMAGE_BANNER" ? (
                  <div className="space-y-3 pt-1">
                    <p className="text-xs text-slate-500">
                      Upload a full-width artwork/PNG/JPG header banner for your
                      letterhead:
                    </p>
                    <div className="flex flex-wrap items-center gap-2.5">
                      {!isReadOnly && (
                        <label className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer">
                          <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {lh.headerBannerUrl
                              ? "Change Header Image"
                              : "Upload Header Image"}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) =>
                              handleImageUpload(e, (url, dims) =>
                                setLh((p) => ({
                                  ...p,
                                  headerBannerUrl: url,
                                  headerBannerHeightPx:
                                    dims.width && dims.height
                                      ? computeBannerAutoHeightPx(
                                          dims.width,
                                          dims.height,
                                          p.headerBannerSpan,
                                          p.pageMarginMm,
                                          40,
                                          320
                                        )
                                      : p.headerBannerHeightPx,
                                }))
                              )
                            }
                          />
                        </label>
                      )}
                      {lh.headerBannerUrl && !isReadOnly && (
                        <button
                          type="button"
                          onClick={() =>
                            setLh((p) => ({ ...p, headerBannerUrl: null }))
                          }
                          className="h-9 px-3 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs text-rose-700 font-semibold inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Remove Image
                        </button>
                      )}
                    </div>
                    <BannerImageOptions
                      which="HEADER"
                      imageUrl={lh.headerBannerUrl}
                      fit={lh.headerBannerFit}
                      span={lh.headerBannerSpan}
                      align={lh.headerBannerAlign}
                      heightPx={lh.headerBannerHeightPx}
                      minHeight={40}
                      maxHeight={320}
                      pageMarginMm={lh.pageMarginMm}
                      disabled={isReadOnly}
                      onChange={(n) =>
                        setLh((p) => ({
                          ...p,
                          ...(n.fit ? { headerBannerFit: n.fit } : {}),
                          ...(n.span ? { headerBannerSpan: n.span } : {}),
                          ...(n.align ? { headerBannerAlign: n.align } : {}),
                          ...(n.heightPx !== undefined
                            ? { headerBannerHeightPx: n.heightPx }
                            : {}),
                        }))
                      }
                    />
                  </div>
                ) : lh.headerMode === "NONE_PREPRINTED" ? (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Top Blank Margin for Pre-Printed Stationery (
                      {lh.preprintedTopMarginMm} mm)
                    </label>
                    <input
                      type="range"
                      min={15}
                      max={90}
                      disabled={isReadOnly}
                      value={lh.preprintedTopMarginMm}
                      onChange={(e) =>
                        setLh((p) => ({
                          ...p,
                          preprintedTopMarginMm: Number(e.target.value),
                        }))
                      }
                      className="w-full"
                    />
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Header Layout Style
                        </label>
                        <select
                          disabled={isReadOnly}
                          value={lh.headerLayout}
                          onChange={(e) =>
                            setLh((p) => ({
                              ...p,
                              headerLayout: e.target.value as HeaderLayoutStyle,
                            }))
                          }
                          className="h-9 w-full rounded-xl border border-slate-300 px-3 text-xs bg-white"
                        >
                          <option value="SPLIT_LEFT_LOGO">
                            Classic Left Logo + Right Contact
                          </option>
                          <option value="LOGO_LEFT_TEXT_RIGHT">
                            Logo Left + Company Name Right-Aligned
                          </option>
                          <option value="CENTERED_CREST">
                            Centered Executive Crest
                          </option>
                          <option value="SPLIT_RIGHT_LOGO">
                            Left Company Info + Right Logo
                          </option>
                          <option value="MODERN_RIBBON">
                            Modern Top Gradient Ribbon
                          </option>
                          <option value="EXECUTIVE_BOX">
                            Framed Executive Header Box
                          </option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Logo Source
                        </label>
                        <select
                          disabled={isReadOnly}
                          value={lh.logoSource}
                          onChange={(e) =>
                            setLh((p) => ({
                              ...p,
                              logoSource: e.target.value as
                                | "ORGANIZATION"
                                | "CUSTOM"
                                | "HIDDEN",
                            }))
                          }
                          className="h-9 w-full rounded-xl border border-slate-300 px-3 text-xs bg-white"
                        >
                          <option value="ORGANIZATION">
                            Use Organization Logo
                          </option>
                          <option value="CUSTOM">Upload Custom Logo</option>
                          <option value="HIDDEN">Hide Logo</option>
                        </select>
                      </div>
                    </div>

                    {lh.logoSource === "CUSTOM" && !isReadOnly && (
                      <div className="flex flex-wrap items-center gap-2.5">
                        <label className="h-9 px-3 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer">
                          <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                          <span>Upload Custom Letterhead Logo</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) =>
                              handleImageUpload(e, (url) =>
                                setLh((p) => ({ ...p, customLogoUrl: url }))
                              )
                            }
                          />
                        </label>
                        {lh.customLogoUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setLh((p) => ({ ...p, customLogoUrl: null }))
                            }
                            className="h-9 px-3 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs text-rose-700 font-semibold inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Logo Height ({lh.logoHeightPx}px)
                        </label>
                        <input
                          type="range"
                          min={32}
                          max={105}
                          disabled={isReadOnly}
                          value={lh.logoHeightPx}
                          onChange={(e) =>
                            setLh((p) => ({
                              ...p,
                              logoHeightPx: Number(e.target.value),
                            }))
                          }
                          className="w-full h-8"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Header Font
                        </label>
                        <select
                          disabled={isReadOnly}
                          value={lh.headerFontFamily || "INHERIT"}
                          onChange={(e) =>
                            setLh((p) => ({
                              ...p,
                              headerFontFamily: e.target.value as SectionFontKey,
                            }))
                          }
                          className="h-8 w-full rounded-xl border border-slate-300 px-2.5 text-xs bg-white"
                        >
                          <option value="INHERIT">Same as Body Font</option>
                          {LETTERHEAD_FONT_OPTIONS.map((f) => (
                            <option key={f.key} value={f.key}>
                              {f.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Header Background
                        </label>
                        <input
                          type="color"
                          disabled={isReadOnly}
                          value={lh.headerBgColor}
                          onChange={(e) =>
                            setLh((p) => ({
                              ...p,
                              headerBgColor: e.target.value,
                            }))
                          }
                          className="h-8 w-full rounded-lg border border-slate-200 cursor-pointer"
                        />
                      </div>
                    </div>

                    {/* Header Text Sizes & Colors */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                      <div className="text-xs font-bold text-slate-800">
                        Header Text Sizes & Colors
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {(
                          [
                            { key: "companyNameFontSizePx", label: "Company Name", min: 12, max: 34, step: 1, def: 20 },
                            { key: "taglineFontSizePx", label: "Tagline", min: 8, max: 20, step: 0.5, def: 11 },
                            { key: "regIdsFontSizePx", label: "CIN / GSTIN", min: 7, max: 14, step: 0.5, def: 9.5 },
                            { key: "contactFontSizePx", label: "Address / Contact", min: 7, max: 14, step: 0.5, def: 9.5 },
                          ] as const
                        ).map((f) => (
                          <div key={f.key}>
                            <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                              {f.label} ({Number(lh[f.key]) || f.def}px)
                            </label>
                            <input
                              type="range"
                              min={f.min}
                              max={f.max}
                              step={f.step}
                              disabled={isReadOnly}
                              value={Number(lh[f.key]) || f.def}
                              onChange={(e) =>
                                setLh((p) => ({
                                  ...p,
                                  [f.key]: Number(e.target.value),
                                }))
                              }
                              className="w-full"
                            />
                          </div>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                            CIN / GSTIN / TIN Color
                          </label>
                          <input
                            type="color"
                            disabled={isReadOnly}
                            value={lh.regIdsColor || "#64748b"}
                            onChange={(e) =>
                              setLh((p) => ({ ...p, regIdsColor: e.target.value }))
                            }
                            className="h-7 w-full rounded-md border border-slate-200 cursor-pointer"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                            Address / Contact Text Color
                          </label>
                          <input
                            type="color"
                            disabled={isReadOnly}
                            value={lh.contactTextColor || "#475569"}
                            onChange={(e) =>
                              setLh((p) => ({
                                ...p,
                                contactTextColor: e.target.value,
                              }))
                            }
                            className="h-7 w-full rounded-md border border-slate-200 cursor-pointer"
                          />
                        </div>
                        <p className="text-[10px] text-slate-500 self-end col-span-2 sm:col-span-1">
                          Company Name & Tagline colors are set in the Company
                          Identity card above (synced or custom).
                        </p>
                      </div>
                    </div>

                    <DividerStyleEditor
                      title="Header Line (Divider)"
                      enabled={lh.showHeaderDivider}
                      onEnabledChange={(v) =>
                        setLh((p) => ({ ...p, showHeaderDivider: v }))
                      }
                      style={lh.headerDividerStyle}
                      onStyleChange={(v) =>
                        setLh((p) => ({ ...p, headerDividerStyle: v }))
                      }
                      value={lh.headerDivider}
                      onChange={(v) => setLh((p) => ({ ...p, headerDivider: v }))}
                      lh={lh}
                      disabled={isReadOnly}
                    />

                    <div className="grid grid-cols-2 gap-2 text-xs text-slate-700 pt-1">
                      {[
                        { key: "showTagline", label: "Show Tagline" },
                        {
                          key: "showRegIdsInHeader",
                          label: "Show CIN / GSTIN / TIN",
                        },
                        {
                          key: "showContactInHeader",
                          label: "Show Address & Contact",
                        },
                      ].map((chk) => (
                        <label
                          key={chk.key}
                          className="inline-flex items-center gap-2 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            disabled={isReadOnly}
                            checked={Boolean(
                              lh[chk.key as keyof LetterheadConfig]
                            )}
                            onChange={(e) =>
                              setLh((p) => ({
                                ...p,
                                [chk.key]: e.target.checked,
                              }))
                            }
                            className="rounded border-slate-300 text-indigo-600"
                          />
                          <span>{chk.label}</span>
                        </label>
                      ))}
                    </div>

                    {/* Logo Caption (brand name under logo, like reference letterhead) */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end pt-1">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer sm:pb-2">
                        <input
                          type="checkbox"
                          disabled={isReadOnly}
                          checked={Boolean(lh.showLogoCaption)}
                          onChange={(e) =>
                            setLh((p) => ({
                              ...p,
                              showLogoCaption: e.target.checked,
                              logoCaptionText:
                                p.logoCaptionText || organization.brandName || "",
                            }))
                          }
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        <span>Show Caption Under Logo</span>
                      </label>
                      {lh.showLogoCaption && (
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Logo Caption Text
                          </label>
                          <input
                            type="text"
                            disabled={isReadOnly}
                            value={lh.logoCaptionText}
                            onChange={(e) =>
                              setLh((p) => ({
                                ...p,
                                logoCaptionText: e.target.value,
                              }))
                            }
                            placeholder="e.g., Samanvay Technologies"
                            className="h-8 w-full rounded-xl border border-slate-300 px-3 text-xs"
                          />
                        </div>
                      )}
                    </div>

                    {lh.showLogoCaption && (
                      <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-xs font-bold text-slate-800">
                              Logo Caption Styling
                            </div>
                            <p className="text-[10px] text-slate-500">
                              {lh.logoCaptionUseCompanyColors !== false
                                ? "Uses the same colors as Company Name."
                                : "Custom single / multi-word / split-length / gradient colors for the caption."}
                            </p>
                          </div>
                          <label className="h-8 inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-700 bg-white border border-indigo-200 px-2.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={isReadOnly}
                              checked={lh.logoCaptionUseCompanyColors !== false}
                              onChange={(e) =>
                                setLh((p) => ({
                                  ...p,
                                  logoCaptionUseCompanyColors: e.target.checked,
                                  logoCaptionColor: e.target.checked
                                    ? p.logoCaptionColor
                                    : p.logoCaptionColor ||
                                      p.companyNameColor ||
                                      DEFAULT_COMPANY_NAME_COLOR,
                                }))
                              }
                              className="rounded border-slate-300 text-indigo-600"
                            />
                            <span>Same Colors as Company Name</span>
                          </label>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Caption Font Size ({lh.logoCaptionFontSizePx || 13}
                              px)
                            </label>
                            <input
                              type="range"
                              min={9}
                              max={24}
                              disabled={isReadOnly}
                              value={lh.logoCaptionFontSizePx || 13}
                              onChange={(e) =>
                                setLh((p) => ({
                                  ...p,
                                  logoCaptionFontSizePx: Number(e.target.value),
                                }))
                              }
                              className="w-full h-8"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Caption Font Weight
                            </label>
                            <select
                              disabled={isReadOnly}
                              value={lh.logoCaptionWeight || "SEMIBOLD"}
                              onChange={(e) =>
                                setLh((p) => ({
                                  ...p,
                                  logoCaptionWeight: e.target
                                    .value as LogoCaptionWeight,
                                }))
                              }
                              className="h-8 w-full rounded-xl border border-slate-300 px-2.5 text-xs bg-white"
                            >
                              <option value="NORMAL">Regular</option>
                              <option value="MEDIUM">Medium</option>
                              <option value="SEMIBOLD">Semi-Bold</option>
                              <option value="BOLD">Bold</option>
                            </select>
                          </div>
                        </div>

                        {lh.logoCaptionUseCompanyColors !== false ? (
                          <div className="rounded-xl bg-white border border-slate-200 px-3 py-2.5 flex flex-wrap items-center justify-between gap-3">
                            <div
                              className="truncate flex-1 min-w-0"
                              style={{
                                color: lh.primaryColor,
                                fontSize: `${lh.logoCaptionFontSizePx || 13}px`,
                                fontWeight:
                                  LOGO_CAPTION_WEIGHT_CSS[
                                    lh.logoCaptionWeight || "SEMIBOLD"
                                  ],
                              }}
                            >
                              <StyledBrandText
                                text={lh.logoCaptionText || "Logo Caption"}
                                config={lh.companyNameColor}
                              />
                            </div>
                            {!isReadOnly && (
                              <button
                                type="button"
                                onClick={() =>
                                  setLh((p) => ({
                                    ...p,
                                    logoCaptionUseCompanyColors: false,
                                    logoCaptionColor:
                                      p.companyNameColor ||
                                      DEFAULT_COMPANY_NAME_COLOR,
                                  }))
                                }
                                className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-semibold inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                Customize Separately
                              </button>
                            )}
                          </div>
                        ) : (
                          <BrandTextColorEditor
                            label="Logo Caption Font Color"
                            sampleText={lh.logoCaptionText || "Logo Caption"}
                            disabled={isReadOnly}
                            value={
                              lh.logoCaptionColor || DEFAULT_COMPANY_NAME_COLOR
                            }
                            onChange={(nextCfg) =>
                              setLh((p) => ({
                                ...p,
                                logoCaptionUseCompanyColors: false,
                                logoCaptionColor: nextCfg,
                              }))
                            }
                          />
                        )}
                      </div>
                    )}

                    {/* Address & Contact Line Position + Icon Set */}
                    {lh.showContactInHeader && (
                      <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3.5 space-y-3">
                        <div className="flex items-center gap-2">
                          <MapPin className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          <span className="text-xs font-bold text-slate-800">
                            Address & Contact Line — Position & Icons
                          </span>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
                            Contact Position
                          </label>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                            {(
                              [
                                {
                                  id: "BESIDE_HEADER",
                                  label: "Beside Company (Current)",
                                  hint: "Stacked next to name/logo",
                                },
                                {
                                  id: "ABOVE_DIVIDER",
                                  label: "Single Line Above Header Line",
                                  hint: "Row, then divider",
                                },
                                {
                                  id: "BELOW_DIVIDER",
                                  label: "Single Line Below Header Line",
                                  hint: "Divider, then row",
                                },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={isReadOnly}
                                onClick={() =>
                                  setLh((p) => ({
                                    ...p,
                                    contactPlacement: opt.id,
                                  }))
                                }
                                className={`h-full min-h-[3.25rem] px-2.5 py-2 rounded-lg text-left flex flex-col justify-center transition cursor-pointer border ${
                                  (lh.contactPlacement || "BESIDE_HEADER") ===
                                  opt.id
                                    ? "bg-indigo-600 text-white border-indigo-600"
                                    : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300"
                                }`}
                              >
                                <div className="text-[11px] font-semibold leading-tight">
                                  {opt.label}
                                </div>
                                <div
                                  className={`text-[10px] mt-0.5 ${
                                    (lh.contactPlacement || "BESIDE_HEADER") ===
                                    opt.id
                                      ? "text-indigo-100"
                                      : "text-slate-400"
                                  }`}
                                >
                                  {opt.hint}
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                          {lh.contactPlacement !== "BESIDE_HEADER" && (
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Contact Line Alignment
                              </label>
                              <select
                                disabled={isReadOnly}
                                value={lh.contactStripAlign || "SPREAD"}
                                onChange={(e) =>
                                  setLh((p) => ({
                                    ...p,
                                    contactStripAlign: e.target
                                      .value as ContactStripAlign,
                                  }))
                                }
                                className="h-8 w-full rounded-xl border border-slate-300 px-2.5 text-xs bg-white"
                              >
                                <option value="SPREAD">
                                  Spread Across Full Width
                                </option>
                                <option value="LEFT">Left</option>
                                <option value="CENTER">Center</option>
                                <option value="RIGHT">Right</option>
                              </select>
                            </div>
                          )}
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Contact Text Color
                            </label>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="color"
                                disabled={isReadOnly}
                                value={lh.contactTextColor || "#475569"}
                                onChange={(e) =>
                                  setLh((p) => ({
                                    ...p,
                                    contactTextColor: e.target.value,
                                  }))
                                }
                                className="h-8 w-10 rounded-lg border border-slate-200 cursor-pointer shrink-0"
                              />
                              <span className="text-[10px] font-mono text-slate-500">
                                {lh.contactTextColor || "#475569"}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-indigo-100 space-y-2.5">
                          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={isReadOnly}
                              checked={Boolean(lh.showContactIcons)}
                              onChange={(e) =>
                                setLh((p) => ({
                                  ...p,
                                  showContactIcons: e.target.checked,
                                }))
                              }
                              className="rounded border-slate-300 text-indigo-600"
                            />
                            <span>
                              Show Icons (Address, Phone, Website, Email)
                            </span>
                            <span className="inline-flex items-center gap-1 ml-1 shrink-0">
                              {[MapPin, Phone, Link2, Mail].map((Ic, i) => (
                                <Ic
                                  key={i}
                                  className="w-3 h-3"
                                  style={{ color: resolveContactIconColor(lh) }}
                                />
                              ))}
                            </span>
                          </label>

                          {lh.showContactIcons && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                              <div className="sm:col-span-2">
                                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                  Icon Color
                                </label>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {(
                                    [
                                      {
                                        id: "ACCENT",
                                        label: "Theme Accent",
                                        color: lh.secondaryColor,
                                      },
                                      {
                                        id: "PRIMARY",
                                        label: "Theme Primary",
                                        color: lh.primaryColor,
                                      },
                                      {
                                        id: "CUSTOM",
                                        label: "Custom",
                                        color: lh.contactIconColor || "#0ea5e9",
                                      },
                                    ] as const
                                  ).map((opt) => (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      disabled={isReadOnly}
                                      onClick={() =>
                                        setLh((p) => ({
                                          ...p,
                                          contactIconColorMode: opt.id,
                                        }))
                                      }
                                      className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 border whitespace-nowrap shrink-0 cursor-pointer ${
                                        lh.contactIconColorMode === opt.id
                                          ? "bg-slate-900 text-white border-slate-900"
                                          : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300"
                                      }`}
                                    >
                                      <span
                                        className="w-3 h-3 rounded-full inline-block border border-white/60 shrink-0"
                                        style={{ backgroundColor: opt.color }}
                                      />
                                      <span>{opt.label}</span>
                                    </button>
                                  ))}
                                  {lh.contactIconColorMode === "CUSTOM" && (
                                    <input
                                      type="color"
                                      disabled={isReadOnly}
                                      value={lh.contactIconColor || "#0ea5e9"}
                                      onChange={(e) =>
                                        setLh((p) => ({
                                          ...p,
                                          contactIconColor: e.target.value,
                                        }))
                                      }
                                      className="h-8 w-10 rounded-lg border border-slate-200 cursor-pointer shrink-0"
                                    />
                                  )}
                                </div>
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                  Icon Size ({lh.contactIconSizePx || 12}px)
                                </label>
                                <input
                                  type="range"
                                  min={9}
                                  max={18}
                                  disabled={isReadOnly}
                                  value={lh.contactIconSizePx || 12}
                                  onChange={(e) =>
                                    setLh((p) => ({
                                      ...p,
                                      contactIconSizePx: Number(e.target.value),
                                    }))
                                  }
                                  className="w-full h-8"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 3. BODY, PAGE CANVAS & WATERMARK (MIDDLE OF PAGE) */}
              <div
                id="lh-sec-body"
                className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs space-y-4 scroll-mt-16"
              >
                <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
                  <Type className="w-4 h-4 text-indigo-600 shrink-0" />
                  <h3 className="text-sm font-bold text-slate-900">
                    3. Body, Page Canvas & Watermark (Middle of Page)
                  </h3>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
                    Quick Color Theme Presets
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {LETTERHEAD_COLOR_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={isReadOnly}
                        onClick={() =>
                          setLh((p) => ({
                            ...p,
                            primaryColor: preset.primary,
                            secondaryColor: preset.secondary,
                            headingColor: preset.heading,
                            bodyTextColor: preset.body,
                            footerBgColor: preset.footerBg,
                          }))
                        }
                        className="h-8 px-2.5 rounded-xl border border-slate-200 bg-white hover:border-indigo-300 text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full inline-block shrink-0"
                          style={{ backgroundColor: preset.primary }}
                        />
                        <span>{preset.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {[
                    { key: "primaryColor", label: "Primary Brand Color" },
                    { key: "secondaryColor", label: "Accent / Divider Color" },
                    { key: "headingColor", label: "Heading Text Color" },
                    { key: "bodyTextColor", label: "Body Text Color" },
                  ].map((col) => (
                    <div key={col.key}>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {col.label}
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          disabled={isReadOnly}
                          value={String(lh[col.key as keyof LetterheadConfig])}
                          onChange={(e) =>
                            setLh((p) => ({ ...p, [col.key]: e.target.value }))
                          }
                          className="h-8 w-10 rounded-lg border border-slate-200 cursor-pointer shrink-0"
                        />
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={String(lh[col.key as keyof LetterheadConfig])}
                          onChange={(e) =>
                            setLh((p) => ({ ...p, [col.key]: e.target.value }))
                          }
                          className="h-8 w-full rounded-lg border border-slate-200 px-2 text-[11px] font-mono"
                        />
                      </div>
                    </div>
                  ))}

                  {/* Page / Sheet Background Color */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-slate-600">
                        Page / Sheet Bg
                      </label>
                      {lh.pageBgColor &&
                        lh.pageBgColor.toLowerCase() !== "#ffffff" &&
                        !isReadOnly && (
                          <button
                            type="button"
                            onClick={() =>
                              setLh((p) => ({ ...p, pageBgColor: "#ffffff" }))
                            }
                            className="text-[10px] text-indigo-600 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            White
                          </button>
                        )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        disabled={isReadOnly}
                        value={lh.pageBgColor || "#ffffff"}
                        onChange={(e) =>
                          setLh((p) => ({ ...p, pageBgColor: e.target.value }))
                        }
                        className="h-8 w-10 rounded-lg border border-slate-200 cursor-pointer shrink-0"
                      />
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={lh.pageBgColor || "#ffffff"}
                        onChange={(e) =>
                          setLh((p) => ({ ...p, pageBgColor: e.target.value }))
                        }
                        className="h-8 w-full rounded-lg border border-slate-200 px-2 text-[11px] font-mono"
                      />
                    </div>
                  </div>

                  {/* Body Content Area Background Color */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-slate-600">
                        Body Area Bg
                      </label>
                      {lh.bodyBgColor &&
                        lh.bodyBgColor !== "transparent" &&
                        !isReadOnly && (
                          <button
                            type="button"
                            onClick={() =>
                              setLh((p) => ({
                                ...p,
                                bodyBgColor: "transparent",
                              }))
                            }
                            className="text-[10px] text-rose-600 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        disabled={isReadOnly}
                        value={
                          lh.bodyBgColor && lh.bodyBgColor !== "transparent"
                            ? lh.bodyBgColor
                            : "#f8fafc"
                        }
                        onChange={(e) =>
                          setLh((p) => ({ ...p, bodyBgColor: e.target.value }))
                        }
                        className="h-8 w-10 rounded-lg border border-slate-200 cursor-pointer shrink-0"
                      />
                      <span className="text-[10px] text-slate-500 truncate">
                        {lh.bodyBgColor && lh.bodyBgColor !== "transparent"
                          ? lh.bodyBgColor
                          : "Transparent"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Font Family
                    </label>
                    <select
                      disabled={isReadOnly}
                      value={lh.fontFamily}
                      onChange={(e) =>
                        setLh((p) => ({
                          ...p,
                          fontFamily: e.target.value as LetterheadFontKey,
                        }))
                      }
                      className="h-9 w-full rounded-xl border border-slate-300 px-3 text-xs bg-white"
                    >
                      {LETTERHEAD_FONT_OPTIONS.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Page Border / Frame
                    </label>
                    <select
                      disabled={isReadOnly}
                      value={lh.pageBorderStyle}
                      onChange={(e) =>
                        setLh((p) => ({
                          ...p,
                          pageBorderStyle: e.target.value as PageBorderStyle,
                        }))
                      }
                      className="h-9 w-full rounded-xl border border-slate-300 px-3 text-xs bg-white"
                    >
                      <option value="NONE">Clean Borderless</option>
                      <option value="TOP_BOTTOM_ACCENT">
                        Top & Bottom Accent Bars
                      </option>
                      <option value="SUBTLE">Subtle Single Frame</option>
                      <option value="DOUBLE_FRAME">
                        Certificate Double Frame
                      </option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Font Size ({lh.bodyFontSizePt}pt)
                    </label>
                    <input
                      type="number"
                      step={0.5}
                      min={8.5}
                      max={14}
                      disabled={isReadOnly}
                      value={lh.bodyFontSizePt}
                      onChange={(e) =>
                        setLh((p) => ({
                          ...p,
                          bodyFontSizePt: Number(e.target.value),
                        }))
                      }
                      className="h-8 w-full rounded-xl border border-slate-300 px-2.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Line Spacing ({lh.lineHeight})
                    </label>
                    <input
                      type="number"
                      step={0.05}
                      min={1.2}
                      max={2.1}
                      disabled={isReadOnly}
                      value={lh.lineHeight}
                      onChange={(e) =>
                        setLh((p) => ({
                          ...p,
                          lineHeight: Number(e.target.value),
                        }))
                      }
                      className="h-8 w-full rounded-xl border border-slate-300 px-2.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      A4 Margin ({lh.pageMarginMm}mm)
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={30}
                      disabled={isReadOnly}
                      value={lh.pageMarginMm}
                      onChange={(e) =>
                        setLh((p) => ({
                          ...p,
                          pageMarginMm: Number(e.target.value),
                        }))
                      }
                      className="h-8 w-full rounded-xl border border-slate-300 px-2.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Body Align
                    </label>
                    <select
                      disabled={isReadOnly}
                      value={lh.textAlign}
                      onChange={(e) =>
                        setLh((p) => ({
                          ...p,
                          textAlign: e.target.value as "justify" | "left",
                        }))
                      }
                      className="h-8 w-full rounded-xl border border-slate-300 px-2.5 text-xs bg-white"
                    >
                      <option value="justify">Justified</option>
                      <option value="left">Left Aligned</option>
                    </select>
                  </div>
                </div>
                <div className="text-[11px] text-slate-500 bg-slate-50 rounded-lg px-3 py-1.5 border border-slate-200/70">
                  Paper Standard: <strong>A4 Portrait (210 × 297 mm)</strong> · Inner Printable Width:{" "}
                  <strong>{Math.max(120, 210 - (lh.pageMarginMm || 18) * 2)} mm</strong>
                </div>

                {/* Watermark */}
                <div className="pt-3 border-t border-slate-100 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer whitespace-nowrap">
                      <input
                        type="checkbox"
                        disabled={isReadOnly}
                        checked={lh.showWatermark}
                        onChange={(e) =>
                          setLh((p) => ({
                            ...p,
                            showWatermark: e.target.checked,
                          }))
                        }
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>Enable Center Watermark</span>
                    </label>
                    {lh.showWatermark && (
                      <select
                        disabled={isReadOnly}
                        value={lh.watermarkMode}
                        onChange={(e) =>
                          setLh((p) => ({
                            ...p,
                            watermarkMode: e.target.value as WatermarkMode,
                          }))
                        }
                        className="h-8 rounded-lg border border-slate-300 px-2.5 text-xs bg-white shrink-0"
                      >
                        <option value="ORG_LOGO">Company Logo</option>
                        <option value="CUSTOM_IMAGE">Custom Image</option>
                        <option value="TEXT">Diagonal Text</option>
                      </select>
                    )}
                  </div>

                  {lh.showWatermark && lh.watermarkMode === "TEXT" && (
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={lh.watermarkText}
                      onChange={(e) =>
                        setLh((p) => ({ ...p, watermarkText: e.target.value }))
                      }
                      placeholder="CONFIDENTIAL / OFFICIAL"
                      className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                    />
                  )}

                  {lh.showWatermark &&
                    lh.watermarkMode === "CUSTOM_IMAGE" &&
                    !isReadOnly && (
                      <label className="h-9 px-3 rounded-xl border border-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer">
                        <ImagePlus className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <span>Upload Watermark Image</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) =>
                            handleImageUpload(e, (url) =>
                              setLh((p) => ({ ...p, watermarkImageUrl: url }))
                            )
                          }
                        />
                      </label>
                    )}

                  {lh.showWatermark && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] text-slate-500">
                          Opacity ({Math.round(lh.watermarkOpacity * 100)}%)
                        </label>
                        <input
                          type="range"
                          min={0.02}
                          max={0.25}
                          step={0.01}
                          disabled={isReadOnly}
                          value={lh.watermarkOpacity}
                          onChange={(e) =>
                            setLh((p) => ({
                              ...p,
                              watermarkOpacity: Number(e.target.value),
                            }))
                          }
                          className="w-full"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500">
                          Watermark Size ({lh.watermarkSizePx}px)
                        </label>
                        <input
                          type="range"
                          min={140}
                          max={420}
                          disabled={isReadOnly}
                          value={lh.watermarkSizePx}
                          onChange={(e) =>
                            setLh((p) => ({
                              ...p,
                              watermarkSizePx: Number(e.target.value),
                            }))
                          }
                          className="w-full"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 pt-2 border-t border-slate-100">
                  <label className="inline-flex items-center gap-2 cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      disabled={isReadOnly}
                      checked={resolveRefDateVisibility(lh).showRef}
                      onChange={(e) =>
                        setLh((p) => ({
                          ...p,
                          showRefNumber: e.target.checked,
                          showIssueDate: resolveRefDateVisibility(p).showDate,
                        }))
                      }
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span>Show Reference No.</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      disabled={isReadOnly}
                      checked={resolveRefDateVisibility(lh).showDate}
                      onChange={(e) =>
                        setLh((p) => ({
                          ...p,
                          showIssueDate: e.target.checked,
                          showRefNumber: resolveRefDateVisibility(p).showRef,
                        }))
                      }
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span>Show Issue Date</span>
                  </label>
                </div>
              </div>

              {/* 4. AUTHORIZED SIGNATORY & DIGITAL STAMP (LOWER BODY) */}
              <div
                id="lh-sec-signatory"
                className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs space-y-4 scroll-mt-16"
              >
                <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-2.5">
                  <Stamp className="w-4 h-4 text-indigo-600 shrink-0" />
                  <h3 className="text-sm font-bold text-slate-900 flex-1">
                    4. Authorized Signatory & Digital Stamp (Lower Body)
                  </h3>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap shrink-0">
                    <input
                      type="checkbox"
                      disabled={isReadOnly}
                      checked={lh.showSignatoryBlock !== false}
                      onChange={(e) =>
                        setLh((p) => ({
                          ...p,
                          showSignatoryBlock: e.target.checked,
                        }))
                      }
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span>{lh.showSignatoryBlock !== false ? "Shown" : "Hidden"}</span>
                  </label>
                </div>

                {lh.showSignatoryBlock === false ? (
                  <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                    The company signatory block (For Company line, signature, seal, name &amp; designation)
                    is hidden on all documents. Tick <strong>Shown</strong> to bring it back.
                  </p>
                ) : (
                <>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-slate-700">
                  {[
                    { key: "showForCompanyLine", label: "“For Company,” Line" },
                    { key: "showSignatureImage", label: "Digital Signature" },
                    { key: "showStamp", label: "Official Seal / Stamp" },
                    { key: "showSignatoryName", label: "Signatory Name" },
                    { key: "showSignatoryDesignation", label: "Designation" },
                  ].map((chk) => (
                    <label
                      key={chk.key}
                      className="inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        disabled={isReadOnly}
                        checked={
                          lh[chk.key as keyof LetterheadConfig] !== false
                        }
                        onChange={(e) =>
                          setLh((p) => ({ ...p, [chk.key]: e.target.checked }))
                        }
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>{chk.label}</span>
                    </label>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Signatory Name
                    </label>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={lh.signatoryName}
                      onChange={(e) =>
                        setLh((p) => ({ ...p, signatoryName: e.target.value }))
                      }
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Signatory Designation
                    </label>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={lh.signatoryDesignation}
                      onChange={(e) =>
                        setLh((p) => ({
                          ...p,
                          signatoryDesignation: e.target.value,
                        }))
                      }
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/50 p-3">
                  <SignAssetLibrary
                    title="Signature Library"
                    kind="signature"
                    items={lh.signatureLibrary || []}
                    activeId={lh.activeSignatureId}
                    disabled={isReadOnly}
                    onError={(msg) => setBanner({ type: "error", text: msg })}
                    onChange={(items, activeId) =>
                      setLh((p) => ({
                        ...p,
                        signatureLibrary: items,
                        activeSignatureId: activeId,
                        signatureImageUrl:
                          items.find((x) => x.id === activeId)?.url ||
                          items[0]?.url ||
                          null,
                      }))
                    }
                  />
                  <SignAssetLibrary
                    title="Stamp / Seal Library"
                    kind="stamp"
                    items={lh.stampLibrary || []}
                    activeId={lh.activeStampId}
                    disabled={isReadOnly}
                    onError={(msg) => setBanner({ type: "error", text: msg })}
                    onChange={(items, activeId) =>
                      setLh((p) => ({
                        ...p,
                        stampLibrary: items,
                        activeStampId: activeId,
                        stampImageUrl:
                          items.find((x) => x.id === activeId)?.url ||
                          items[0]?.url ||
                          null,
                      }))
                    }
                  />
                </div>

                {/* Placement: drag in preview, or fine-tune numerically per individual signature/stamp */}
                <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-bold text-indigo-950">
                        Signature &amp; Stamp Position / Size (Saved Per Selected Item)
                      </div>
                      <p className="text-[10.5px] text-slate-500">
                        Each signature &amp; stamp remembers its own X, Y, Width,
                        Height &amp; Rotate°. Switching between uploaded items
                        restores that item&apos;s exact saved placement without
                        overwriting others.
                      </p>
                    </div>
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={() =>
                          setLh((p) => {
                            const ra = resolveSignAssets(p);
                            let next = updateActiveSignAssetPlacement(
                              p,
                              "signature",
                              fitPlacementToRatio(
                                { ...DEFAULT_SIGNATURE_PLACEMENT },
                                ra.signatureRatio
                              )
                            );
                            next = updateActiveSignAssetPlacement(
                              next,
                              "stamp",
                              fitPlacementToRatio(
                                { ...DEFAULT_STAMP_PLACEMENT },
                                ra.stampRatio
                              )
                            );
                            return { ...next, signAreaHeightPx: 60 };
                          })
                        }
                        className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3 shrink-0" />
                        <span>Reset Active Positions</span>
                      </button>
                    )}
                  </div>
                  {(
                    [
                      {
                        which: "signature" as const,
                        label: "Signature",
                        lib: lh.signatureLibrary || [],
                        activeId: lh.activeSignatureId,
                      },
                      {
                        which: "stamp" as const,
                        label: "Stamp",
                        lib: lh.stampLibrary || [],
                        activeId: lh.activeStampId,
                      },
                    ]
                  ).map(({ which, label, lib, activeId }) => {
                    const resolved = resolveSignAssets(lh);
                    const activeAsset =
                      which === "signature"
                        ? resolved.signatureAsset
                        : resolved.stampAsset;
                    const realRatio =
                      which === "signature"
                        ? resolved.signatureRatio
                        : resolved.stampRatio;
                    const pl =
                      which === "signature"
                        ? resolved.signaturePlacement
                        : resolved.stampPlacement;
                    const upd = (patch: Partial<typeof pl>) =>
                      setLh((p) => {
                        const cur = resolveSignAssets(p);
                        const curPl =
                          which === "signature"
                            ? cur.signaturePlacement
                            : cur.stampPlacement;
                        return updateActiveSignAssetPlacement(p, which, {
                          ...curPl,
                          ...patch,
                        });
                      });
                    return (
                      <div
                        key={which}
                        className="rounded-lg bg-white/80 border border-indigo-100/80 p-2 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                          <span className="font-bold text-indigo-950">
                            {label}:{" "}
                            <span className="text-indigo-700">
                              {activeAsset?.label || "Default"}
                            </span>
                          </span>
                          {lib.length > 1 && (
                            <select
                              disabled={isReadOnly}
                              value={activeAsset?.id || activeId || lib[0]?.id || ""}
                              onChange={(e) => {
                                const nextId = e.target.value;
                                setLh((p) =>
                                  which === "signature"
                                    ? {
                                        ...p,
                                        activeSignatureId: nextId,
                                        signatureImageUrl:
                                          (p.signatureLibrary || []).find(
                                            (x) => x.id === nextId
                                          )?.url || p.signatureImageUrl,
                                      }
                                    : {
                                        ...p,
                                        activeStampId: nextId,
                                        stampImageUrl:
                                          (p.stampLibrary || []).find(
                                            (x) => x.id === nextId
                                          )?.url || p.stampImageUrl,
                                      }
                                );
                              }}
                              className="h-7 rounded-md border border-indigo-200 bg-white px-2 text-[10.5px] font-semibold text-indigo-900 whitespace-nowrap shrink-0"
                            >
                              {lib.map((it) => (
                                <option key={it.id} value={it.id}>
                                  Switch {label}: {it.label}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 items-end text-[10.5px]">
                          {(["x", "y", "w", "h"] as const).map((f) => (
                            <label key={f} className="min-w-0">
                              <span className="block text-slate-500 uppercase">
                                {f === "w" ? "Width" : f === "h" ? "Height" : f}
                              </span>
                              <input
                                type="number"
                                disabled={isReadOnly}
                                value={pl[f]}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  if (pl.keepAspect && (f === "w" || f === "h")) {
                                    const ratio =
                                      realRatio || pl.w / Math.max(1, pl.h);
                                    upd(
                                      f === "w"
                                        ? { w: v, h: Math.max(12, Math.round(v / ratio)) }
                                        : { h: v, w: Math.max(16, Math.round(v * ratio)) }
                                    );
                                  } else {
                                    upd({ [f]: v });
                                  }
                                }}
                                className="w-full rounded-md border border-slate-200 px-1.5 py-1 bg-white"
                              />
                            </label>
                          ))}
                          <label className="min-w-0">
                            <span className="block text-slate-500 uppercase">
                              Rotate °
                            </span>
                            <input
                              type="number"
                              min={-180}
                              max={180}
                              disabled={isReadOnly}
                              value={pl.rotation || 0}
                              onChange={(e) => {
                                let r = Math.round(Number(e.target.value) || 0) % 360;
                                if (r > 180) r -= 360;
                                if (r <= -180) r += 360;
                                upd({ rotation: r });
                              }}
                              className="w-full rounded-md border border-slate-200 px-1.5 py-1 bg-white"
                            />
                          </label>
                          <label className="min-w-0 min-h-[28px] inline-flex items-center gap-1.5 cursor-pointer self-end">
                            <input
                              type="checkbox"
                              disabled={isReadOnly}
                              checked={pl.keepAspect}
                              onChange={(e) => {
                                if (e.target.checked && realRatio) {
                                  upd(
                                    fitPlacementToRatio(
                                      { ...pl, keepAspect: true },
                                      realRatio
                                    )
                                  );
                                } else {
                                  upd({ keepAspect: e.target.checked });
                                }
                              }}
                              className="rounded border-slate-300 text-indigo-600 shrink-0"
                            />
                            <span className="truncate">Keep shape</span>
                          </label>
                        </div>
                      </div>
                    );
                  })}
                  <div>
                    <label className="block text-[10.5px] font-semibold text-slate-600 mb-1">
                      Space reserved for signature area ({lh.signAreaHeightPx}px)
                    </label>
                    <input
                      type="range"
                      min={30}
                      max={160}
                      disabled={isReadOnly}
                      value={lh.signAreaHeightPx}
                      onChange={(e) =>
                        setLh((p) => ({
                          ...p,
                          signAreaHeightPx: Number(e.target.value),
                        }))
                      }
                      className="w-full"
                    />
                  </div>
                </div>
                </>
                )}
              </div>

              {/* 5. FOOTER (BOTTOM OF PAGE) */}
              <div
                id="lh-sec-footer"
                className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs space-y-4 scroll-mt-16"
              >
                <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2.5">
                  5. Footer (Bottom of Page) — Custom Layout or Image Banner
                </h3>

                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { id: "DESIGNED", label: "Create Custom Footer" },
                      { id: "IMAGE_BANNER", label: "Footer as Image" },
                      { id: "NONE_PREPRINTED", label: "Pre-Printed Blank" },
                    ] as Array<{ id: FooterMode; label: string }>
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => setLh((p) => ({ ...p, footerMode: m.id }))}
                      className={`flex-1 min-w-fit h-9 px-3 rounded-xl text-xs font-semibold border inline-flex items-center justify-center whitespace-nowrap transition cursor-pointer ${
                        lh.footerMode === m.id
                          ? "bg-indigo-600 text-white border-indigo-600"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {lh.footerMode === "IMAGE_BANNER" ? (
                  <div className="space-y-3 pt-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {!isReadOnly && (
                        <label className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer">
                          <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {lh.footerBannerUrl
                              ? "Change Footer Image"
                              : "Upload Footer Image"}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) =>
                              handleImageUpload(e, (url, dims) =>
                                setLh((p) => ({
                                  ...p,
                                  footerBannerUrl: url,
                                  footerBannerHeightPx:
                                    dims.width && dims.height
                                      ? computeBannerAutoHeightPx(
                                          dims.width,
                                          dims.height,
                                          p.footerBannerSpan,
                                          p.pageMarginMm,
                                          30,
                                          240
                                        )
                                      : p.footerBannerHeightPx,
                                }))
                              )
                            }
                          />
                        </label>
                      )}
                      {lh.footerBannerUrl && !isReadOnly && (
                        <button
                          type="button"
                          onClick={() =>
                            setLh((p) => ({ ...p, footerBannerUrl: null }))
                          }
                          className="h-9 px-3 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs text-rose-700 font-semibold inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Remove Image
                        </button>
                      )}
                    </div>
                    <BannerImageOptions
                      which="FOOTER"
                      imageUrl={lh.footerBannerUrl}
                      fit={lh.footerBannerFit}
                      span={lh.footerBannerSpan}
                      align={lh.footerBannerAlign}
                      heightPx={lh.footerBannerHeightPx}
                      minHeight={30}
                      maxHeight={240}
                      pageMarginMm={lh.pageMarginMm}
                      disabled={isReadOnly}
                      onChange={(n) =>
                        setLh((p) => ({
                          ...p,
                          ...(n.fit ? { footerBannerFit: n.fit } : {}),
                          ...(n.span ? { footerBannerSpan: n.span } : {}),
                          ...(n.align ? { footerBannerAlign: n.align } : {}),
                          ...(n.heightPx !== undefined
                            ? { footerBannerHeightPx: n.heightPx }
                            : {}),
                        }))
                      }
                    />
                  </div>
                ) : lh.footerMode === "NONE_PREPRINTED" ? (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Bottom Blank Margin ({lh.preprintedBottomMarginMm} mm)
                    </label>
                    <input
                      type="range"
                      min={10}
                      max={70}
                      disabled={isReadOnly}
                      value={lh.preprintedBottomMarginMm}
                      onChange={(e) =>
                        setLh((p) => ({
                          ...p,
                          preprintedBottomMarginMm: Number(e.target.value),
                        }))
                      }
                      className="w-full"
                    />
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Footer Layout
                        </label>
                        <select
                          disabled={isReadOnly}
                          value={lh.footerLayout}
                          onChange={(e) =>
                            setLh((p) => ({
                              ...p,
                              footerLayout: e.target.value as FooterLayoutStyle,
                            }))
                          }
                          className="h-9 w-full rounded-xl border border-slate-300 px-3 text-xs bg-white"
                        >
                          <option value="SPLIT_TWO_COL">
                            Two-Column Corporate Split
                          </option>
                          <option value="THREE_COL_GRID">
                            Three-Column Contact Icons
                          </option>
                          <option value="CENTERED_STACK">
                            Centered Classic Stack
                          </option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Footer Background Tint
                        </label>
                        <input
                          type="color"
                          disabled={isReadOnly}
                          value={lh.footerBgColor}
                          onChange={(e) =>
                            setLh((p) => ({
                              ...p,
                              footerBgColor: e.target.value,
                            }))
                          }
                          className="h-9 w-full rounded-lg border border-slate-200 cursor-pointer"
                        />
                      </div>
                    </div>

                    {/* Footer Fonts & Colors */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                      <div className="text-xs font-bold text-slate-800">
                        Footer Font & Colors
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-end">
                        <div className="col-span-2">
                          <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                            Footer Font
                          </label>
                          <select
                            disabled={isReadOnly}
                            value={lh.footerFontFamily || "INHERIT"}
                            onChange={(e) =>
                              setLh((p) => ({
                                ...p,
                                footerFontFamily: e.target.value as SectionFontKey,
                              }))
                            }
                            className="h-8 w-full rounded-lg border border-slate-300 px-2 text-xs bg-white"
                          >
                            <option value="INHERIT">Same as Body Font</option>
                            {LETTERHEAD_FONT_OPTIONS.map((f) => (
                              <option key={f.key} value={f.key}>
                                {f.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="col-span-2">
                          <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                            Font Size ({lh.footerFontSizePx || 9}px)
                          </label>
                          <input
                            type="range"
                            min={7}
                            max={13}
                            step={0.5}
                            disabled={isReadOnly}
                            value={lh.footerFontSizePx || 9}
                            onChange={(e) =>
                              setLh((p) => ({
                                ...p,
                                footerFontSizePx: Number(e.target.value),
                              }))
                            }
                            className="w-full h-8"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                            Footer Text Color
                          </label>
                          <input
                            type="color"
                            disabled={isReadOnly}
                            value={lh.footerTextColor || "#475569"}
                            onChange={(e) =>
                              setLh((p) => ({
                                ...p,
                                footerTextColor: e.target.value,
                              }))
                            }
                            className="h-7 w-full rounded-md border border-slate-200 cursor-pointer"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                            Labels / Highlight Color
                          </label>
                          <input
                            type="color"
                            disabled={isReadOnly}
                            value={lh.footerLabelColor || "#334155"}
                            onChange={(e) =>
                              setLh((p) => ({
                                ...p,
                                footerLabelColor: e.target.value,
                              }))
                            }
                            className="h-7 w-full rounded-md border border-slate-200 cursor-pointer"
                          />
                        </div>
                      </div>
                    </div>

                    <DividerStyleEditor
                      title="Footer Top Line (Divider)"
                      enabled={lh.showFooterDivider}
                      onEnabledChange={(v) =>
                        setLh((p) => ({ ...p, showFooterDivider: v }))
                      }
                      style={lh.footerDividerStyle || "SOLID"}
                      onStyleChange={(v) =>
                        setLh((p) => ({ ...p, footerDividerStyle: v }))
                      }
                      value={lh.footerDivider}
                      onChange={(v) => setLh((p) => ({ ...p, footerDivider: v }))}
                      lh={lh}
                      disabled={isReadOnly}
                    />

                    {/* Footer Note / Disclaimer */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={isReadOnly}
                          checked={lh.showFooterNote !== false}
                          onChange={(e) =>
                            setLh((p) => ({
                              ...p,
                              showFooterNote: e.target.checked,
                            }))
                          }
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        <span>Show Custom Footer Note / Disclaimer</span>
                      </label>
                      {lh.showFooterNote !== false && (
                        <>
                          <input
                            type="text"
                            disabled={isReadOnly}
                            value={lh.customFooterNote}
                            onChange={(e) =>
                              setLh((p) => ({
                                ...p,
                                customFooterNote: e.target.value,
                              }))
                            }
                            placeholder="e.g., This is a computer-generated document."
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white"
                          />
                          <div className="flex flex-wrap items-center gap-4">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-semibold text-slate-500">
                                Note Color
                              </span>
                              <input
                                type="color"
                                disabled={isReadOnly}
                                value={lh.footerNoteColor || "#94a3b8"}
                                onChange={(e) =>
                                  setLh((p) => ({
                                    ...p,
                                    footerNoteColor: e.target.value,
                                  }))
                                }
                                className="h-7 w-10 rounded-md border border-slate-200 cursor-pointer"
                              />
                            </div>
                            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                disabled={isReadOnly}
                                checked={lh.footerNoteItalic !== false}
                                onChange={(e) =>
                                  setLh((p) => ({
                                    ...p,
                                    footerNoteItalic: e.target.checked,
                                  }))
                                }
                                className="rounded border-slate-300 text-indigo-600"
                              />
                              <span>Italic</span>
                            </label>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-slate-700">
                      {[
                        { key: "showAddressInFooter", label: "Show Address" },
                        { key: "showContactInFooter", label: "Show Phone/Email" },
                        { key: "showWebsiteInFooter", label: "Show Website" },
                        {
                          key: "showRegIdsInFooter",
                          label: "Show CIN/GSTIN/TIN",
                        },
                        { key: "showPageNumbers", label: "Page Numbering" },
                      ].map((chk) => (
                        <label
                          key={chk.key}
                          className="inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            disabled={isReadOnly}
                            checked={Boolean(
                              lh[chk.key as keyof LetterheadConfig]
                            )}
                            onChange={(e) =>
                              setLh((p) => ({
                                ...p,
                                [chk.key]: e.target.checked,
                              }))
                            }
                            className="rounded border-slate-300 text-indigo-600"
                          />
                          <span>{chk.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

          {/* LIVE LETTERHEAD PREVIEW — scrolls with the whole page */}
          <div className="xl:col-span-6 space-y-2.5 xl:pb-6">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Live A4 Letterhead Preview
                </span>
                <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[10px] font-bold text-indigo-700">
                  210 × 297 mm
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    downloadLetterheadSheetAsPdf(
                      lhPreviewSheetRef.current,
                      `${lh.companyName || "Letterhead"}_A4_Sample`
                    );
                  }}
                  className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>Download Sample PDF</span>
                </button>
                {!isReadOnly && (
                  <button
                    type="button"
                    disabled={savingLh}
                    onClick={() => handleSaveLetterhead()}
                    className="h-8 px-2.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 disabled:opacity-50 text-xs font-bold text-indigo-700 inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {savingLh ? "Saving..." : "Save Changes →"}
                  </button>
                )}
              </div>
            </div>
            <A4ScaledPreview>
              <DocumentLetterheadSheet
                sheetRef={lhPreviewSheetRef}
                editableSignPlacement={!isReadOnly}
                onSignPlacementChange={(which, next) =>
                  setLh((p) => updateActiveSignAssetPlacement(p, which, next))
                }
                letterhead={lh}
                orgLogoUrl={organization.companyLogo}
                documentTitle="SAMPLE EXPERIENCE & CONFIRMATION LETTER"
                subjectLine="Confirmation of Role & Services — EMP001"
                refNumber="HR/LTR/2026/EMP001"
                issueDate={new Date().toISOString().slice(0, 10)}
                recipient={{
                  name: "Aarav Sharma",
                  empCode: "EMP001",
                  roleLabel: "Employee",
                  designation: "Senior Software Engineer",
                  department: "Engineering",
                  address: "402 Palm Residency, Mumbai",
                }}
                honorific="Mr."
                showRecipientBlock
                showCandidateAcceptance
                renderedBody={`Dear **Mr. Aarav Sharma**,\n\nThis live preview demonstrates how your customized header, logo, CIN/GSTIN/TIN identifiers, typography, colors, watermark, authorized signature, company seal, and footer appear across every generated A4 document.\n\nDuring his tenure in the **Engineering** department, he has consistently demonstrated exemplary ownership and technical excellence.`}
              />
            </A4ScaledPreview>
          </div>
        </div>
        </div>
      ) : (
        /* =====================================================================
           SECTION 2: DOCUMENT TEMPLATES MANAGER (CREATE / EDIT / UPDATE / DELETE)
           ===================================================================== */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Template List Sidebar */}
          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Templates ({templates.length})
              </h3>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={startNewTemplate}
                  className="h-8 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
                  <span>New Template</span>
                </button>
              )}
            </div>

            {hasDeletedBuiltIns && !isReadOnly && (
              <button
                type="button"
                onClick={handleRestoreBuiltIns}
                className="w-full h-8 px-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3 h-3 shrink-0" />
                <span>Restore Deleted Built-In Templates</span>
              </button>
            )}

            <div className="space-y-1.5 max-h-[620px] overflow-y-auto pr-1">
              {isCreatingNewTpl && (
                <div className="p-3 rounded-xl border-2 border-indigo-500 bg-indigo-50/50">
                  <div className="text-xs font-bold text-indigo-950">
                    {tplDraft.name || "Untitled New Template"}
                  </div>
                  <div className="text-[10px] font-semibold text-indigo-600 mt-0.5">
                    Creating New Template...
                  </div>
                </div>
              )}

              {templates.map((tpl) => {
                const active = !isCreatingNewTpl && selectedTplId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => selectTemplateForEdit(tpl)}
                    className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                      active
                        ? "border-indigo-600 bg-indigo-50/60"
                        : "border-slate-200/80 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {tpl.name}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-bold shrink-0 ${
                          tpl.isSystem
                            ? "bg-slate-100 text-slate-600"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {tpl.isSystem ? "System" : "Custom"}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 flex items-center justify-between">
                      <span>{tpl.badge}</span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {tpl.refPrefix}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Template Form & Smart Token Editor */}
          <form
            onSubmit={handleSaveTemplate}
            className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {isCreatingNewTpl
                    ? "Create New Document Template"
                    : `Edit Template: ${tplDraft.name}`}
                </h3>
                <p className="text-xs text-slate-500">
                  Use smart placeholders (`{"{{full_name}}"}`,{" "}
                  `{"{{designation}}"}`) and gender tokens (`{"{{he_she}}"}`,{" "}
                  `{"{{his_her}}"}`, `{"{{He_Is}}"}`) for automatic adaptation.
                </p>
              </div>

              {!isReadOnly && (
                <div className="flex flex-wrap items-center gap-2">
                  {!isCreatingNewTpl && (
                    <>
                      <button
                        type="button"
                        onClick={handleDuplicateTemplate}
                        className="h-9 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        <span>Duplicate</span>
                      </button>
                      {tplDraft.isSystem && (
                        <button
                          type="button"
                          onClick={() => handleDeleteOrResetTemplate("reset")}
                          className="h-9 px-3 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                          <span>Reset Default</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteOrResetTemplate("delete")}
                        className="h-9 px-3 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Delete</span>
                      </button>
                    </>
                  )}
                  <button
                    type="submit"
                    disabled={savingTpl}
                    className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-indigo-600 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {savingTpl
                        ? "Saving..."
                        : isCreatingNewTpl
                        ? "Create Template"
                        : "Save Template"}
                    </span>
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Template Name *
                </label>
                <input
                  type="text"
                  required
                  disabled={isReadOnly}
                  value={tplDraft.name}
                  onChange={(e) =>
                    setTplDraft((p) => ({ ...p, name: e.target.value }))
                  }
                  placeholder="e.g., Internship Completion Certificate"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Category Group / Badge
                </label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={tplDraft.badge}
                  onChange={(e) =>
                    setTplDraft((p) => ({ ...p, badge: e.target.value }))
                  }
                  placeholder="Offer & Joining / Legal & NDA"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Letterhead Document Heading *
                </label>
                <input
                  type="text"
                  required
                  disabled={isReadOnly}
                  value={tplDraft.documentTitle}
                  onChange={(e) =>
                    setTplDraft((p) => ({
                      ...p,
                      documentTitle: e.target.value,
                    }))
                  }
                  placeholder="EXPERIENCE CERTIFICATE"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Ref No. Prefix
                </label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={tplDraft.refPrefix}
                  onChange={(e) =>
                    setTplDraft((p) => ({ ...p, refPrefix: e.target.value }))
                  }
                  placeholder="HR/EXP"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <HeadingStyleEditor
              value={tplDraft.headingStyle}
              onChange={(next) =>
                setTplDraft((p) => ({ ...p, headingStyle: next }))
              }
              letterhead={lh}
              sampleTitle={tplPreviewData.title}
              disabled={isReadOnly}
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Subject Line (Supports Placeholders)
                </label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={tplDraft.subjectLine}
                  onChange={(e) =>
                    setTplDraft((p) => ({ ...p, subjectLine: e.target.value }))
                  }
                  placeholder="Offer for {{designation}} — {{department}}"
                  className="h-9 w-full rounded-xl border border-slate-300 px-3 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Target Vault Category
                </label>
                <select
                  disabled={isReadOnly}
                  value={tplDraft.vaultCategory}
                  onChange={(e) =>
                    setTplDraft((p) => ({
                      ...p,
                      vaultCategory: e.target.value as DocumentCategoryKey,
                    }))
                  }
                  className="h-9 w-full rounded-xl border border-slate-300 px-3 text-xs bg-white"
                >
                  {DOCUMENT_CATEGORIES.filter(
                    (c) => c.key !== "TDS_CERTIFICATE"
                  ).map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={tplDraft.showRecipientBlock}
                  onChange={(e) =>
                    setTplDraft((p) => ({
                      ...p,
                      showRecipientBlock: e.target.checked,
                    }))
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Show &ldquo;To, Recipient&rdquo; Block</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={Boolean(
                    tplDraft.showCandidateAcceptance ||
                      tplDraft.allowRecipientESign
                  )}
                  onChange={(e) =>
                    setTplDraft((p) => ({
                      ...p,
                      showCandidateAcceptance: e.target.checked,
                      allowRecipientESign: e.target.checked
                        ? p.allowRecipientESign
                        : false,
                    }))
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Show &ldquo;Accepted &amp; Signed By Recipient&rdquo; Block</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={tplDraft.showSignatoryBlock !== false}
                  onChange={(e) =>
                    setTplDraft((p) => ({
                      ...p,
                      showSignatoryBlock: e.target.checked,
                    }))
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Show Company Authorized Signatory &amp; Seal Block</span>
              </label>
            </div>

            {/* Recipient E-Sign & Role Access Configuration */}
            <div className="rounded-xl border border-emerald-200/90 bg-emerald-50/40 p-3.5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <label className="inline-flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isReadOnly}
                    checked={Boolean(tplDraft.allowRecipientESign)}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setTplDraft((p) => ({
                        ...p,
                        allowRecipientESign: checked,
                        showCandidateAcceptance: checked
                          ? true
                          : p.showCandidateAcceptance,
                        acceptanceLabel:
                          p.acceptanceLabel || "Accepted & Signed By Recipient",
                      }));
                    }}
                    className="mt-0.5 rounded border-emerald-400 text-emerald-600"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Allow Recipient E-Signature in Employee Vault (&ldquo;Accepted &amp; Signed By Recipient&rdquo;)
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      When issued &amp; saved to Employee Vault, the recipient sees an{" "}
                      <strong>E-Sign Now</strong> button in{" "}
                      <em>My Documents &amp; NDA</em> to draw, type, or upload their signature directly onto the document.
                    </p>
                  </div>
                </label>
              </div>

              {(tplDraft.showCandidateAcceptance ||
                tplDraft.allowRecipientESign) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-emerald-200/60">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Recipient Signature Block Heading
                    </label>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={
                        tplDraft.acceptanceLabel ??
                        "Accepted & Signed By Recipient"
                      }
                      onChange={(e) =>
                        setTplDraft((p) => ({
                          ...p,
                          acceptanceLabel: e.target.value,
                        }))
                      }
                      placeholder="Accepted & Signed By Recipient"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>

                  {tplDraft.allowRecipientESign && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Allowed Roles for E-Sign
                      </label>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() =>
                            setTplDraft((p) => ({
                              ...p,
                              allowedESignRoles: [],
                            }))
                          }
                          className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold border inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer ${
                            !tplDraft.allowedESignRoles ||
                            tplDraft.allowedESignRoles.length === 0
                              ? "bg-emerald-600 text-white border-emerald-600"
                              : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                          }`}
                        >
                          Any Role (All Roles)
                        </button>
                        {(roles.length > 0
                          ? roles
                          : [
                              { roleName: "ADMIN", label: "Admin" },
                              { roleName: "MANAGER", label: "Manager" },
                              { roleName: "EMPLOYEE", label: "Employee" },
                            ]
                        ).map((r) => {
                          const cur = tplDraft.allowedESignRoles || [];
                          const selected = cur.includes(r.roleName);
                          return (
                            <button
                              key={r.roleName}
                              type="button"
                              disabled={isReadOnly}
                              onClick={() =>
                                setTplDraft((p) => {
                                  const list = p.allowedESignRoles || [];
                                  const next = list.includes(r.roleName)
                                    ? list.filter((x) => x !== r.roleName)
                                    : [...list, r.roleName];
                                  return { ...p, allowedESignRoles: next };
                                })
                              }
                              className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold border inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer ${
                                selected
                                  ? "bg-indigo-600 text-white border-indigo-600"
                                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                              }`}
                            >
                              {r.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 mb-1">
                <span>Preferred Letterhead Design (Optional)</span>
                <InfoTooltip text="Bind a specific saved letterhead template to this Document Template, or leave on Organization Default so it automatically follows whichever letterhead is marked Default." />
              </label>
              <select
                disabled={isReadOnly}
                value={tplDraft.letterheadId || ""}
                onChange={(e) =>
                  setTplDraft((p) => ({ ...p, letterheadId: e.target.value }))
                }
                className="h-9 w-full rounded-xl border border-slate-300 px-3 text-xs bg-white"
              >
                <option value="">Organization Default Letterhead</option>
                {lhList.map((lt) => {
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
                  return (
                    <option key={lt.id} value={lt.id}>
                      {lt.name} [{scopeLabel}]
                      {isActDef
                        ? " ★ Active Org Default"
                        : lt.isDefault
                          ? " ★ Org Default"
                          : " • One-Time"}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(
                [
                  {
                    key: "signatureId",
                    label: "Signature for this template",
                    lib: tplPreviewLetterhead.signatureLibrary || [],
                  },
                  {
                    key: "stampId",
                    label: "Stamp for this template",
                    lib: tplPreviewLetterhead.stampLibrary || [],
                  },
                ] as const
              ).map(({ key, label, lib }) => (
                <div key={key}>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    {label}
                  </label>
                  <select
                    disabled={isReadOnly}
                    value={tplDraft[key] || ""}
                    onChange={(e) =>
                      setTplDraft((p) => ({ ...p, [key]: e.target.value }))
                    }
                    className="h-9 w-full rounded-xl border border-slate-300 px-3 text-xs bg-white"
                  >
                    <option value="">Letterhead default</option>
                    {lib.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                    <option value="__NONE__">None (don&apos;t print)</option>
                  </select>
                </div>
              ))}
            </div>

            {/* Dynamic Custom Prompt Fields */}
            <div className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/60 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    Template-Specific Prompt Fields (
                    {tplDraft.customFields.length})
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Extra inputs shown in Document Studio when this template is
                    selected (use `{"{{field_key}}"}` in body).
                  </p>
                </div>
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={addCustomFieldRow}
                    className="h-8 px-2.5 rounded-lg bg-white border border-slate-200 hover:border-indigo-300 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3 h-3 shrink-0" />
                    <span>Add Prompt Field</span>
                  </button>
                )}
              </div>

              {tplDraft.customFields.length > 0 && (
                <div className="space-y-2">
                  {tplDraft.customFields.map((cf, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-white p-2.5 sm:p-2 rounded-lg border border-slate-200"
                    >
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={cf.key}
                        onChange={(e) => {
                          const cleanKey = e.target.value
                            .toLowerCase()
                            .replace(/[^a-z0-9_]/g, "_");
                          setTplDraft((p) => ({
                            ...p,
                            customFields: p.customFields.map((item, i) =>
                              i === idx ? { ...item, key: cleanKey } : item
                            ),
                          }));
                        }}
                        placeholder="field_key"
                        className="w-full sm:col-span-3 rounded border border-slate-200 px-2 py-1.5 sm:py-1 text-[11px] font-mono"
                      />
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={cf.label}
                        onChange={(e) =>
                          setTplDraft((p) => ({
                            ...p,
                            customFields: p.customFields.map((item, i) =>
                              i === idx
                                ? { ...item, label: e.target.value }
                                : item
                            ),
                          }))
                        }
                        placeholder="Field Label"
                        className="w-full sm:col-span-4 rounded border border-slate-200 px-2 py-1.5 sm:py-1 text-[11px]"
                      />
                      <select
                        disabled={isReadOnly}
                        value={cf.type || "text"}
                        onChange={(e) =>
                          setTplDraft((p) => ({
                            ...p,
                            customFields: p.customFields.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    type: e.target.value as
                                      | "text"
                                      | "date"
                                      | "number",
                                  }
                                : item
                            ),
                          }))
                        }
                        className="w-full sm:col-span-2 h-8 sm:h-7 rounded border border-slate-200 px-2 sm:px-1.5 text-[11px] bg-white"
                      >
                        <option value="text">Text</option>
                        <option value="date">Date</option>
                        <option value="number">Number</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => insertTokenAtCursor(`{{${cf.key}}}`)}
                        className="w-full sm:col-span-2 h-8 sm:h-7 px-2 sm:px-1.5 rounded bg-indigo-50 text-indigo-700 text-[11px] sm:text-[10px] font-semibold hover:bg-indigo-100 inline-flex items-center justify-center whitespace-nowrap cursor-pointer"
                        title="Insert into body"
                      >
                        + Insert
                      </button>
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() =>
                            setTplDraft((p) => ({
                              ...p,
                              customFields: p.customFields.filter(
                                (_, i) => i !== idx
                              ),
                            }))
                          }
                          aria-label={`Remove prompt field ${cf.label || cf.key}`}
                          className="w-full sm:col-span-1 h-8 sm:h-7 rounded border border-rose-200 sm:border-transparent text-rose-600 sm:text-rose-500 hover:bg-rose-50 hover:text-rose-700 inline-flex items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="sm:hidden">Remove</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Smart Placeholder Click-to-Insert Palette */}
            {!isReadOnly && (
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3 space-y-2">
                <div className="text-[11px] font-bold text-indigo-950">
                  Click to Insert Profile, Role & Gender-Smart Placeholders at
                  Cursor:
                </div>
                <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
                  {TEMPLATE_PLACEHOLDER_GROUPS.map((grp) => (
                    <div key={grp.group} className="space-y-1">
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        {grp.group}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {grp.tokens.map((t) => (
                          <button
                            key={t.token}
                            type="button"
                            onClick={() => insertTokenAtCursor(t.token)}
                            title={t.desc}
                            className="px-2 py-0.5 rounded-md bg-white border border-indigo-200 hover:border-indigo-500 text-[10px] font-mono text-indigo-800 cursor-pointer"
                          >
                            {t.token}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Template Body Textarea + Rich Color & Table Toolbar */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Template Body * (Supports `**bold**`, colored lines/paragraphs,
                  and styled tables)
                </label>
                <button
                  type="button"
                  onClick={() => setShowTplA4Preview((v) => !v)}
                  className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    showTplA4Preview
                      ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <Eye className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {showTplA4Preview
                      ? "Hide Live A4 Paper Preview"
                      : "Show Live A4 Paper Preview"}
                  </span>
                </button>
              </div>
              <RichBodyFormatToolbar
                value={tplDraft.body}
                onChange={(next) => setTplDraft((p) => ({ ...p, body: next }))}
                textareaRef={bodyTextareaRef}
                disabled={isReadOnly}
                includePlaceholdersInSampleTable
              />
              <textarea
                ref={bodyTextareaRef}
                required
                rows={14}
                disabled={isReadOnly}
                value={tplDraft.body}
                onChange={(e) =>
                  setTplDraft((p) => ({ ...p, body: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-300 p-3 text-xs font-mono leading-relaxed focus:outline-hidden focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>

            {/* Live A4 Paper Preview inside Template Editor */}
            {showTplA4Preview && (
              <div className="pt-4 border-t border-slate-200/80 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                      Live A4 Template + Letterhead Preview
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[10px] font-bold text-indigo-700">
                      A4 · 210 × 297 mm
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      downloadLetterheadSheetAsPdf(
                        tplPreviewSheetRef.current,
                        `${tplDraft.name || "Template"}_A4_Sample`
                      );
                    }}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>Download Sample PDF</span>
                  </button>
                </div>

                <div className="rounded-2xl bg-slate-100/70 border border-slate-200/80 p-3 sm:p-4">
                  <A4ScaledPreview>
                    <DocumentLetterheadSheet
                      compactPreview
                      sheetRef={tplPreviewSheetRef}
                      letterhead={tplPreviewLetterhead}
                      orgLogoUrl={organization.companyLogo}
                      documentTitle={tplPreviewData.title}
                      subjectLine={tplPreviewData.subject}
                      refNumber={tplPreviewData.refNumber}
                      issueDate={tplPreviewData.issueDate}
                      recipient={sampleRecipient}
                      honorific="Mr."
                      showRecipientBlock={tplDraft.showRecipientBlock}
                      showCandidateAcceptance={tplDraft.showCandidateAcceptance}
                      allowRecipientESign={tplDraft.allowRecipientESign}
                      acceptanceLabel={tplDraft.acceptanceLabel}
                      renderedBody={tplPreviewData.body}
                      headingStyle={tplDraft.headingStyle}
                      showSignatoryBlock={tplDraft.showSignatoryBlock}
                      signatureId={tplDraft.signatureId}
                      stampId={tplDraft.stampId}
                    />
                  </A4ScaledPreview>
                </div>
              </div>
            )}
          </form>
        </div>
      )}

      {/* Styled Confirmation Modal for Letterhead / Template Delete & Reset */}
      <ResponsiveModal
        open={Boolean(confirmDialog)}
        onClose={() => {
          if (!confirmBusy) setConfirmDialog(null);
        }}
        title={confirmDialog?.title || "Confirm Action"}
        size="sm"
        footer={
          <>
            <button
              type="button"
              disabled={confirmBusy}
              onClick={() => setConfirmDialog(null)}
              className="h-9 px-4 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={confirmBusy}
              onClick={handleConfirmDialogAction}
              className={`h-9 px-4 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5 ${
                confirmDialog?.kind === "DELETE_OR_RESET_TEMPLATE" &&
                confirmDialog.mode === "reset"
                  ? "bg-amber-600 hover:bg-amber-700"
                  : "bg-rose-600 hover:bg-rose-700"
              }`}
            >
              {confirmDialog?.kind === "DELETE_OR_RESET_TEMPLATE" &&
              confirmDialog.mode === "reset" ? (
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>
                {confirmBusy
                  ? "Working..."
                  : confirmDialog?.confirmLabel || "Confirm"}
              </span>
            </button>
          </>
        }
      >
        <p className="text-xs text-slate-600 leading-relaxed">
          {confirmDialog?.message}
        </p>
      </ResponsiveModal>
    </div>
  );
}

export type LifecyclePhase = "ONBOARDING" | "OFFBOARDING";
export type LifecycleDocStatus =
  | "PENDING"
  | "UPLOADED"
  | "VERIFIED"
  | "REUPLOAD_REQUIRED";
export type LifecycleDocSourceType = "EMPLOYEE_UPLOAD" | "COMPANY_LETTERHEAD";

export interface LifecycleDocTemplateItem {
  id: string;
  title: string;
  description: string;
  required: boolean;
  category: string; // e.g. "Identity & KYC", "Banking", "Employment History", "Exit & Clearance", "Company Letterhead"
  sourceType: LifecycleDocSourceType;
  studioTemplateId?: string;
  requireEsign?: boolean;
}

export interface LifecycleDocSubmission {
  id: string; // HrRecord id
  employeeId: string;
  phase: LifecyclePhase;
  docKey: string;
  docTitle: string;
  status: Exclude<LifecycleDocStatus, "PENDING">;
  fileName: string;
  mimeType: string;
  fileDataUrl: string;
  uploadedAt: string;
  uploadedBy: string;
  reviewerNote: string;
  verifiedAt: string;
  verifiedBy: string;
  sourceType?: LifecycleDocSourceType;
  issuedDocumentId?: string;
  refNumber?: string;
  sentAt?: string;
  sentBy?: string;
}

export interface LifecycleDocReminder {
  id: string;
  employeeId: string;
  phase: LifecyclePhase;
  docKeys: string[];
  docTitles: string[];
  message: string;
  sentBy: string;
  sentByRole: string;
  sentAt: string;
}

export const LIFECYCLE_DOCS_MODULE = "LIFECYCLE_DOCS";
export const LIFECYCLE_DOCS_TEMPLATE_CATEGORY = "TEMPLATE";
export const LIFECYCLE_DOCS_SUBMISSION_CATEGORY = "SUBMISSION";
export const LIFECYCLE_DOCS_REMINDER_CATEGORY = "REMINDER";
export const LIFECYCLE_DOC_MAX_BYTES = 4 * 1024 * 1024; // 4 MB

export const DEFAULT_ONBOARDING_DOC_TEMPLATES: LifecycleDocTemplateItem[] = [
  {
    id: "aadhaar-card",
    title: "Aadhaar Card",
    description:
      "Clear front & back copy of Aadhaar Card (or e-Aadhaar PDF) for identity and address verification.",
    required: true,
    category: "Identity & KYC",
    sourceType: "EMPLOYEE_UPLOAD",
  },
  {
    id: "pan-card",
    title: "PAN Card",
    description:
      "Clear copy of Permanent Account Number (PAN) card for payroll & statutory TDS compliance.",
    required: true,
    category: "Identity & KYC",
    sourceType: "EMPLOYEE_UPLOAD",
  },
  {
    id: "bank-passbook-cheque",
    title: "Bank Passbook / Cancelled Cheque",
    description:
      "Front page of bank passbook or a cancelled cheque clearly showing account holder name, account number, and IFSC code.",
    required: true,
    category: "Banking",
    sourceType: "EMPLOYEE_UPLOAD",
  },
  {
    id: "previous-salary-slips",
    title: "Last 3–6 Months Salary Slips",
    description:
      "Recent payslips from your previous employer (applicable for experienced hires).",
    required: false,
    category: "Employment History",
    sourceType: "EMPLOYEE_UPLOAD",
  },
  {
    id: "previous-relieving-letter",
    title: "Previous Relieving / Experience Letter",
    description:
      "Formal relieving letter or service/experience certificate from your last organization.",
    required: false,
    category: "Employment History",
    sourceType: "EMPLOYEE_UPLOAD",
  },
  {
    id: "passport-size-photo",
    title: "Passport-Size Photograph",
    description:
      "Recent formal passport-size color photograph for employee ID card and HR records.",
    required: true,
    category: "Identity & KYC",
    sourceType: "EMPLOYEE_UPLOAD",
  },
  {
    id: "educational-certificates",
    title: "Educational Certificates / Marksheets",
    description:
      "Highest degree certificate, provisional certificate, or consolidated marksheets.",
    required: true,
    category: "Education & Qualifications",
    sourceType: "EMPLOYEE_UPLOAD",
  },
  {
    id: "offer-letter",
    title: "Offer Letter",
    description:
      "Official company employment offer letter issued on company letterhead for candidate acceptance and E-Sign.",
    required: true,
    category: "Company Letterhead",
    sourceType: "COMPANY_LETTERHEAD",
    studioTemplateId: "tpl_offer",
    requireEsign: true,
  },
  {
    id: "nda-agreement",
    title: "Non-Disclosure Agreement (NDA)",
    description:
      "Official company confidentiality, intellectual property, and data protection undertaking issued for employee E-Sign.",
    required: true,
    category: "Company Letterhead",
    sourceType: "COMPANY_LETTERHEAD",
    studioTemplateId: "tpl_nda",
    requireEsign: true,
  },
];

export const DEFAULT_OFFBOARDING_DOC_TEMPLATES: LifecycleDocTemplateItem[] = [
  {
    id: "formal-resignation-letter",
    title: "Formal Resignation Letter",
    description:
      "Signed resignation letter specifying submission date, notice period, and proposed last working day.",
    required: true,
    category: "Exit & Clearance",
    sourceType: "EMPLOYEE_UPLOAD",
  },
  {
    id: "kt-handover-signoff",
    title: "Knowledge Transfer (KT) & Handover Sign-Off",
    description:
      "Completed knowledge transfer checklist and project handover sign-off approved by reporting manager.",
    required: true,
    category: "Exit & Clearance",
    sourceType: "EMPLOYEE_UPLOAD",
  },
  {
    id: "asset-return-noc",
    title: "Company Asset Return & No-Dues Clearance",
    description:
      "IT & Operations clearance confirming return of laptop, charger, peripherals, and settlement of dues.",
    required: true,
    category: "Exit & Clearance",
    sourceType: "EMPLOYEE_UPLOAD",
  },
  {
    id: "id-badge-surrender",
    title: "ID Card & Access Badge Surrender",
    description:
      "Acknowledgement of physical employee ID card, office access badge, and keys surrendered to Admin/Security.",
    required: true,
    category: "Exit & Clearance",
    sourceType: "EMPLOYEE_UPLOAD",
  },
  {
    id: "exit-interview-feedback",
    title: "Exit Interview Feedback Form",
    description:
      "Completed HR exit interview feedback form capturing experience and improvement suggestions.",
    required: false,
    category: "Exit & Clearance",
    sourceType: "EMPLOYEE_UPLOAD",
  },
  {
    id: "relieving-experience-letter",
    title: "Relieving & Experience Letter",
    description:
      "Official company relieving letter and experience certificate issued on company letterhead upon exit completion.",
    required: true,
    category: "Company Letterhead",
    sourceType: "COMPANY_LETTERHEAD",
    studioTemplateId: "tpl_relieving",
    requireEsign: false,
  },
  {
    id: "fnf-settlement-statement",
    title: "Full & Final (FnF) Settlement Statement",
    description:
      "Signed Full & Final settlement sheet detailing final salary, leave encashment, reimbursements, and deductions.",
    required: true,
    category: "Finance & Payroll",
    sourceType: "EMPLOYEE_UPLOAD",
  },
];

export function normalizeLifecyclePhase(raw: unknown): LifecyclePhase | null {
  if (typeof raw !== "string") return null;
  const upper = raw.trim().toUpperCase();
  if (upper === "ONBOARDING" || upper === "OFFBOARDING") {
    return upper;
  }
  return null;
}

export function getDefaultLifecycleDocTemplates(
  phase: LifecyclePhase
): LifecycleDocTemplateItem[] {
  const source =
    phase === "OFFBOARDING"
      ? DEFAULT_OFFBOARDING_DOC_TEMPLATES
      : DEFAULT_ONBOARDING_DOC_TEMPLATES;
  return source.map((item) => ({ ...item }));
}

function slugifyDocKey(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function sanitizeDocTemplates(
  raw: unknown,
  fallbackPhase?: LifecyclePhase
): LifecycleDocTemplateItem[] {
  let list: unknown = raw;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      list = parsed;
    } catch {
      return fallbackPhase ? getDefaultLifecycleDocTemplates(fallbackPhase) : [];
    }
  }
  if (
    list &&
    typeof list === "object" &&
    !Array.isArray(list) &&
    Array.isArray((list as { items?: unknown }).items)
  ) {
    list = (list as { items: unknown[] }).items;
  }
  if (!Array.isArray(list)) {
    return fallbackPhase ? getDefaultLifecycleDocTemplates(fallbackPhase) : [];
  }

  const seenIds = new Set<string>();
  const sanitized: LifecycleDocTemplateItem[] = [];

  for (let i = 0; i < list.length; i++) {
    const entry = list[i];
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const title = typeof obj.title === "string" ? obj.title.trim() : "";
    if (!title) continue;

    const rawId = typeof obj.id === "string" ? obj.id.trim() : "";
    let baseId = slugifyDocKey(rawId || title);
    if (!baseId) baseId = `doc-${i + 1}`;
    let finalId = baseId;
    let suffix = 2;
    while (seenIds.has(finalId)) {
      finalId = `${baseId}-${suffix++}`;
    }
    seenIds.add(finalId);

    const description =
      typeof obj.description === "string" ? obj.description.trim() : "";
    const required = Boolean(obj.required);
    const category =
      typeof obj.category === "string" && obj.category.trim()
        ? obj.category.trim()
        : "General";
    const rawSourceType =
      typeof obj.sourceType === "string"
        ? obj.sourceType.trim().toUpperCase()
        : "";
    const sourceType: LifecycleDocSourceType =
      rawSourceType === "COMPANY_LETTERHEAD"
        ? "COMPANY_LETTERHEAD"
        : "EMPLOYEE_UPLOAD";
    const studioTemplateId =
      typeof obj.studioTemplateId === "string" && obj.studioTemplateId.trim()
        ? obj.studioTemplateId.trim()
        : undefined;
    const requireEsign =
      typeof obj.requireEsign === "boolean" ? obj.requireEsign : undefined;

    const item: LifecycleDocTemplateItem = {
      id: finalId,
      title,
      description,
      required,
      category,
      sourceType,
    };
    if (studioTemplateId) {
      item.studioTemplateId = studioTemplateId;
    }
    if (requireEsign !== undefined) {
      item.requireEsign = requireEsign;
    }

    sanitized.push(item);
  }

  return sanitized;
}

export interface HrRecordSubmissionLike {
  id: string;
  employeeId?: string | null;
  title?: string | null;
  subtitle?: string | null;
  status?: string | null;
  metaJson?: string | null;
  createdAt?: Date | string | null;
  updatedAt?: Date | string | null;
}

function normalizeSubmissionStatus(
  raw: unknown
): Exclude<LifecycleDocStatus, "PENDING"> {
  const upper = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (upper === "VERIFIED") return "VERIFIED";
  if (upper === "REUPLOAD_REQUIRED") return "REUPLOAD_REQUIRED";
  return "UPLOADED";
}

export function parseDocSubmission(
  record: HrRecordSubmissionLike
): LifecycleDocSubmission | null {
  if (!record || !record.id) return null;

  let meta: Record<string, unknown> = {};
  if (typeof record.metaJson === "string" && record.metaJson.trim()) {
    try {
      const parsed = JSON.parse(record.metaJson);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        meta = parsed as Record<string, unknown>;
      }
    } catch {
      meta = {};
    }
  }

  const rawTitle = typeof record.title === "string" ? record.title.trim() : "";
  const colonIdx = rawTitle.indexOf(":");
  const titlePhase =
    colonIdx > 0 ? normalizeLifecyclePhase(rawTitle.slice(0, colonIdx)) : null;
  const titleDocKey = colonIdx > 0 ? rawTitle.slice(colonIdx + 1).trim() : "";

  const phase = normalizeLifecyclePhase(meta.phase) || titlePhase;
  const docKey =
    (typeof meta.docKey === "string" && meta.docKey.trim()) || titleDocKey;
  const employeeId =
    (typeof record.employeeId === "string" && record.employeeId.trim()) ||
    (typeof meta.employeeId === "string" && meta.employeeId.trim()) ||
    "";

  if (!phase || !docKey || !employeeId) {
    return null;
  }

  const docTitle =
    (typeof meta.docTitle === "string" && meta.docTitle.trim()) ||
    (typeof record.subtitle === "string" && record.subtitle.trim()) ||
    docKey;

  const fallbackIso =
    record.updatedAt instanceof Date
      ? record.updatedAt.toISOString()
      : typeof record.updatedAt === "string" && record.updatedAt
      ? record.updatedAt
      : record.createdAt instanceof Date
      ? record.createdAt.toISOString()
      : typeof record.createdAt === "string" && record.createdAt
      ? record.createdAt
      : "";

  const rawSourceType =
    typeof meta.sourceType === "string"
      ? meta.sourceType.trim().toUpperCase()
      : "";
  const sourceType: LifecycleDocSourceType | undefined =
    rawSourceType === "COMPANY_LETTERHEAD"
      ? "COMPANY_LETTERHEAD"
      : rawSourceType === "EMPLOYEE_UPLOAD"
      ? "EMPLOYEE_UPLOAD"
      : undefined;
  const issuedDocumentId =
    typeof meta.issuedDocumentId === "string" && meta.issuedDocumentId.trim()
      ? meta.issuedDocumentId.trim()
      : undefined;
  const refNumber =
    typeof meta.refNumber === "string" && meta.refNumber.trim()
      ? meta.refNumber.trim()
      : undefined;
  const sentAt =
    typeof meta.sentAt === "string" && meta.sentAt.trim()
      ? meta.sentAt.trim()
      : undefined;
  const sentBy =
    typeof meta.sentBy === "string" && meta.sentBy.trim()
      ? meta.sentBy.trim()
      : undefined;

  const submission: LifecycleDocSubmission = {
    id: record.id,
    employeeId,
    phase,
    docKey,
    docTitle,
    status: normalizeSubmissionStatus(record.status ?? meta.status),
    fileName: typeof meta.fileName === "string" ? meta.fileName : "",
    mimeType:
      typeof meta.mimeType === "string" && meta.mimeType
        ? meta.mimeType
        : "application/octet-stream",
    fileDataUrl: typeof meta.fileDataUrl === "string" ? meta.fileDataUrl : "",
    uploadedAt:
      typeof meta.uploadedAt === "string" && meta.uploadedAt
        ? meta.uploadedAt
        : fallbackIso,
    uploadedBy: typeof meta.uploadedBy === "string" ? meta.uploadedBy : "",
    reviewerNote:
      typeof meta.reviewerNote === "string" ? meta.reviewerNote : "",
    verifiedAt: typeof meta.verifiedAt === "string" ? meta.verifiedAt : "",
    verifiedBy: typeof meta.verifiedBy === "string" ? meta.verifiedBy : "",
  };
  if (sourceType) submission.sourceType = sourceType;
  if (issuedDocumentId) submission.issuedDocumentId = issuedDocumentId;
  if (refNumber) submission.refNumber = refNumber;
  if (sentAt) submission.sentAt = sentAt;
  if (sentBy) submission.sentBy = sentBy;

  return submission;
}

export function parseDocReminder(
  record: HrRecordSubmissionLike
): LifecycleDocReminder | null {
  if (!record || !record.id) return null;

  let meta: Record<string, unknown> = {};
  if (typeof record.metaJson === "string" && record.metaJson.trim()) {
    try {
      const parsed = JSON.parse(record.metaJson);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        meta = parsed as Record<string, unknown>;
      }
    } catch {
      meta = {};
    }
  }

  const phase =
    normalizeLifecyclePhase(meta.phase) ||
    normalizeLifecyclePhase(record.title);
  const employeeId =
    (typeof record.employeeId === "string" && record.employeeId.trim()) ||
    (typeof meta.employeeId === "string" && meta.employeeId.trim()) ||
    "";

  if (!phase || !employeeId) {
    return null;
  }

  const docKeys = Array.isArray(meta.docKeys)
    ? meta.docKeys
        .filter((k): k is string => typeof k === "string" && k.trim().length > 0)
        .map((k) => k.trim())
    : [];
  const docTitles = Array.isArray(meta.docTitles)
    ? meta.docTitles
        .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
        .map((t) => t.trim())
    : [];

  const fallbackIso =
    record.createdAt instanceof Date
      ? record.createdAt.toISOString()
      : typeof record.createdAt === "string" && record.createdAt
      ? record.createdAt
      : record.updatedAt instanceof Date
      ? record.updatedAt.toISOString()
      : typeof record.updatedAt === "string" && record.updatedAt
      ? record.updatedAt
      : "";

  return {
    id: record.id,
    employeeId,
    phase,
    docKeys,
    docTitles,
    message: typeof meta.message === "string" ? meta.message.trim() : "",
    sentBy: typeof meta.sentBy === "string" ? meta.sentBy.trim() : "",
    sentByRole:
      typeof meta.sentByRole === "string" ? meta.sentByRole.trim() : "",
    sentAt:
      typeof meta.sentAt === "string" && meta.sentAt.trim()
        ? meta.sentAt.trim()
        : fallbackIso,
  };
}

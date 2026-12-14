import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import {
  getAccessContext,
  resolveScopedEmployeeIds,
  type ServerAccessContext,
} from "@/lib/server-access";
import {
  canWriteOnRoute,
  DOCUMENT_CATEGORIES,
  resolveCurrentRouteAccess,
} from "@/lib/rbac";
import { serializeESignMeta } from "@/lib/pdf-esign-stamper";
import {
  getDefaultLifecycleDocTemplates,
  LIFECYCLE_DOC_MAX_BYTES,
  LIFECYCLE_DOCS_MODULE,
  LIFECYCLE_DOCS_REMINDER_CATEGORY,
  LIFECYCLE_DOCS_SUBMISSION_CATEGORY,
  LIFECYCLE_DOCS_TEMPLATE_CATEGORY,
  normalizeLifecyclePhase,
  parseDocReminder,
  parseDocSubmission,
  sanitizeDocTemplates,
  type LifecycleDocReminder,
  type LifecycleDocSubmission,
  type LifecycleDocTemplateItem,
  type LifecyclePhase,
} from "@/lib/lifecycle-docs";

function canManagePhase(
  ctx: ServerAccessContext,
  phase: LifecyclePhase
): boolean {
  if (ctx.isFullAccess) return true;
  const route = resolveCurrentRouteAccess(
    phase === "ONBOARDING" ? "/onboarding" : "/offboarding",
    "documents",
    ctx.moduleAccess,
    ctx.role
  );
  return canWriteOnRoute(route.access);
}

const VALID_VAULT_CATEGORIES = new Set<string>(
  DOCUMENT_CATEGORIES.map((c) => c.key)
);

function resolveVaultCategory(
  rawCategory: unknown,
  docKey: string
): string {
  const candidate =
    typeof rawCategory === "string" ? rawCategory.trim().toUpperCase() : "";
  if (candidate && VALID_VAULT_CATEGORIES.has(candidate)) {
    return candidate;
  }
  const lowerKey = docKey.toLowerCase();
  if (lowerKey.includes("nda")) return "NDA_AGREEMENT";
  if (
    lowerKey.includes("offer") ||
    lowerKey.includes("joining") ||
    lowerKey.includes("appointment") ||
    lowerKey.includes("confirm")
  ) {
    return "OFFER_CONTRACT";
  }
  if (
    lowerKey.includes("reliev") ||
    lowerKey.includes("experienc") ||
    lowerKey.includes("recommend") ||
    lowerKey.includes("training")
  ) {
    return "ACADEMIC_EXP";
  }
  return "OTHER_DOC";
}

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx !== -1 && dataUrl.slice(0, commaIdx).includes(";base64")) {
    const b64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, "");
    const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
    return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
  }
  return Buffer.byteLength(dataUrl, "utf8");
}

async function loadTemplatesForOrgPhase(
  orgId: string,
  phase: LifecyclePhase
): Promise<LifecycleDocTemplateItem[]> {
  const rec = await prisma.hrRecord.findFirst({
    where: {
      module: LIFECYCLE_DOCS_MODULE,
      category: LIFECYCLE_DOCS_TEMPLATE_CATEGORY,
      title: `${orgId}:${phase}`,
    },
    orderBy: { updatedAt: "desc" },
  });

  if (!rec) {
    return getDefaultLifecycleDocTemplates(phase);
  }

  try {
    const parsed = JSON.parse(rec.metaJson || "{}");
    if (parsed && Array.isArray(parsed.items)) {
      return sanitizeDocTemplates(parsed.items);
    }
  } catch {
    // fall back to default templates
  }

  return getDefaultLifecycleDocTemplates(phase);
}

async function checkHasActiveOffboarding(
  employeeId: string | null
): Promise<boolean> {
  if (!employeeId) return false;
  const exitRec = await prisma.hrRecord.findFirst({
    where: {
      employeeId,
      OR: [{ module: "OFFBOARDING" }, { category: "EXIT_PROCESS" }],
    },
    select: { id: true },
  });
  return Boolean(exitRec);
}

export async function GET(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rawPhase = req.nextUrl.searchParams.get("phase");
    const phase: LifecyclePhase | null = rawPhase
      ? normalizeLifecyclePhase(rawPhase)
      : "ONBOARDING";
    if (!phase) {
      return NextResponse.json(
        { error: "Invalid phase. Expected ONBOARDING or OFFBOARDING." },
        { status: 400 }
      );
    }

    const orgIdParam = req.nextUrl.searchParams.get("orgId");
    const employeeIdParam = req.nextUrl.searchParams.get("employeeId")?.trim() || null;
    const canManage = canManagePhase(ctx, phase);

    const scope = await resolveScopedEmployeeIds(ctx, orgIdParam);
    if (canManage && scope.forbiddenOrg) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const orgId = scope.orgCtx.activeOrganization?.id || "default";
    const [templates, hasActiveOffboarding] = await Promise.all([
      loadTemplatesForOrgPhase(orgId, phase),
      checkHasActiveOffboarding(ctx.selfEmployeeId),
    ]);

    if (!canManage) {
      // Regular Employee: strictly scoped to own selfEmployeeId; ignore employeeIdParam
      let submissions: LifecycleDocSubmission[] = [];
      let reminders: LifecycleDocReminder[] = [];
      if (ctx.selfEmployeeId) {
        const [rows, reminderRows] = await Promise.all([
          prisma.hrRecord.findMany({
            where: {
              module: LIFECYCLE_DOCS_MODULE,
              category: LIFECYCLE_DOCS_SUBMISSION_CATEGORY,
              employeeId: ctx.selfEmployeeId,
              title: { startsWith: `${phase}:` },
            },
            orderBy: { updatedAt: "desc" },
          }),
          prisma.hrRecord.findMany({
            where: {
              module: LIFECYCLE_DOCS_MODULE,
              category: LIFECYCLE_DOCS_REMINDER_CATEGORY,
              employeeId: ctx.selfEmployeeId,
            },
            orderBy: { createdAt: "desc" },
          }),
        ]);
        submissions = rows
          .map((r) => parseDocSubmission(r))
          .filter((s): s is LifecycleDocSubmission => s !== null);
        reminders = reminderRows
          .map((r) => parseDocReminder(r))
          .filter(
            (r): r is LifecycleDocReminder => r !== null && r.phase === phase
          )
          .sort((a, b) => b.sentAt.localeCompare(a.sentAt));
      }

      return NextResponse.json({
        phase,
        templates,
        submissions,
        reminders,
        employees: [],
        canManageTemplates: false,
        canReviewAll: false,
        selfEmployeeId: ctx.selfEmployeeId,
        hasActiveOffboarding,
      });
    }

    // Manager / Admin / HR with write access to the phase
    if (
      employeeIdParam &&
      !scope.isAdmin &&
      !scope.allowedOrgEmployeeIds.has(employeeIdParam)
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const allowedEmpIds = Array.from(scope.allowedOrgEmployeeIds);
    const useUnrestrictedAdminScope =
      scope.isAdmin && (!orgIdParam || orgIdParam === "ALL");

    const employeeWhere = useUnrestrictedAdminScope
      ? {}
      : { id: { in: allowedEmpIds } };

    const submissionEmpWhere = employeeIdParam
      ? { employeeId: employeeIdParam }
      : useUnrestrictedAdminScope
      ? { employeeId: { not: null } }
      : { employeeId: { in: allowedEmpIds } };

    const [employees, submissionRows, reminderRows] = await Promise.all([
      prisma.employee.findMany({
        where: employeeWhere,
        select: {
          id: true,
          empCode: true,
          name: true,
          email: true,
          workEmail: true,
          department: true,
          designation: true,
          joinDate: true,
          isActive: true,
          organizationId: true,
          company: true,
        },
        orderBy: [{ name: "asc" }],
      }),
      prisma.hrRecord.findMany({
        where: {
          module: LIFECYCLE_DOCS_MODULE,
          category: LIFECYCLE_DOCS_SUBMISSION_CATEGORY,
          title: { startsWith: `${phase}:` },
          ...submissionEmpWhere,
        },
        orderBy: { updatedAt: "desc" },
      }),
      prisma.hrRecord.findMany({
        where: {
          module: LIFECYCLE_DOCS_MODULE,
          category: LIFECYCLE_DOCS_REMINDER_CATEGORY,
          ...submissionEmpWhere,
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const submissions = submissionRows
      .map((r) => parseDocSubmission(r))
      .filter((s): s is LifecycleDocSubmission => s !== null);

    const reminders = reminderRows
      .map((r) => parseDocReminder(r))
      .filter(
        (r): r is LifecycleDocReminder => r !== null && r.phase === phase
      )
      .sort((a, b) => b.sentAt.localeCompare(a.sentAt));

    return NextResponse.json({
      phase,
      templates,
      submissions,
      reminders,
      employees,
      canManageTemplates: true,
      canReviewAll: true,
      selfEmployeeId: ctx.selfEmployeeId,
      hasActiveOffboarding,
    });
  } catch (err) {
    console.error("GET /api/lifecycle-docs error:", err);
    return NextResponse.json(
      { error: "Failed to load lifecycle documents." },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const phase = normalizeLifecyclePhase(body?.phase);
    if (!phase) {
      return NextResponse.json(
        { error: "Valid phase (ONBOARDING or OFFBOARDING) is required." },
        { status: 400 }
      );
    }

    if (!canManagePhase(ctx, phase)) {
      return NextResponse.json(
        { error: "Forbidden: you do not have permission to edit templates for this phase." },
        { status: 403 }
      );
    }

    if (!Array.isArray(body?.items)) {
      return NextResponse.json(
        { error: "items array is required." },
        { status: 400 }
      );
    }

    const orgIdParam =
      typeof body?.orgId === "string" && body.orgId.trim()
        ? body.orgId.trim()
        : null;
    const scope = await resolveScopedEmployeeIds(ctx, orgIdParam);
    if (scope.forbiddenOrg) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const orgId = scope.orgCtx.activeOrganization?.id || "default";
    const items = sanitizeDocTemplates(body.items);
    const titleKey = `${orgId}:${phase}`;
    const metaJson = JSON.stringify({
      items,
      updatedBy: ctx.userName || ctx.userEmail,
      updatedAt: new Date().toISOString(),
    });

    const existing = await prisma.hrRecord.findFirst({
      where: {
        module: LIFECYCLE_DOCS_MODULE,
        category: LIFECYCLE_DOCS_TEMPLATE_CATEGORY,
        title: titleKey,
      },
      orderBy: { updatedAt: "desc" },
    });

    if (existing) {
      await prisma.hrRecord.update({
        where: { id: existing.id },
        data: {
          status: "ACTIVE",
          metaJson,
        },
      });
    } else {
      await prisma.hrRecord.create({
        data: {
          module: LIFECYCLE_DOCS_MODULE,
          category: LIFECYCLE_DOCS_TEMPLATE_CATEGORY,
          title: titleKey,
          subtitle: `${phase} Document Checklist Template`,
          status: "ACTIVE",
          metaJson,
        },
      });
    }

    return NextResponse.json({ phase, templates: items });
  } catch (err) {
    console.error("PUT /api/lifecycle-docs error:", err);
    return NextResponse.json(
      { error: "Failed to save lifecycle document templates." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const action =
      typeof body?.action === "string" ? body.action.trim().toUpperCase() : "";

    const phase = normalizeLifecyclePhase(body?.phase);
    if (!phase) {
      return NextResponse.json(
        { error: "Valid phase (ONBOARDING or OFFBOARDING) is required." },
        { status: 400 }
      );
    }

    const canManage = canManagePhase(ctx, phase);

    if (action === "SEND_REMINDER") {
      if (!canManage) {
        return NextResponse.json(
          {
            error:
              "Forbidden: you do not have permission to send document reminders for this phase.",
          },
          { status: 403 }
        );
      }

      const targetEmployeeId =
        typeof body?.employeeId === "string" ? body.employeeId.trim() : "";
      if (!targetEmployeeId) {
        return NextResponse.json(
          { error: "employeeId is required." },
          { status: 400 }
        );
      }

      const scope = await resolveScopedEmployeeIds(ctx);
      if (!scope.isAdmin && !scope.allowedOrgEmployeeIds.has(targetEmployeeId)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      const employeeExists = await prisma.employee.findUnique({
        where: { id: targetEmployeeId },
        select: { id: true },
      });
      if (!employeeExists) {
        return NextResponse.json(
          { error: "Employee not found." },
          { status: 404 }
        );
      }

      const docKeys = Array.isArray(body?.docKeys)
        ? body.docKeys
            .filter(
              (k: unknown): k is string =>
                typeof k === "string" && k.trim().length > 0
            )
            .map((k: string) => k.trim())
        : [];
      const docTitles = Array.isArray(body?.docTitles)
        ? body.docTitles
            .filter(
              (t: unknown): t is string =>
                typeof t === "string" && t.trim().length > 0
            )
            .map((t: string) => t.trim())
        : [];
      const message =
        typeof body?.message === "string" ? body.message.trim() : "";

      const nowIso = new Date().toISOString();
      const sentBy = ctx.userName || ctx.userEmail;
      const sentByRole = ctx.role;

      const created = await prisma.hrRecord.create({
        data: {
          module: LIFECYCLE_DOCS_MODULE,
          category: LIFECYCLE_DOCS_REMINDER_CATEGORY,
          employeeId: targetEmployeeId,
          title: phase,
          subtitle:
            docTitles.length > 0
              ? `Reminder: ${docTitles.slice(0, 3).join(", ")}${
                  docTitles.length > 3 ? ` +${docTitles.length - 3} more` : ""
                }`
              : `${
                  phase === "OFFBOARDING" ? "Offboarding" : "Onboarding"
                } Document Reminder`,
          status: "ACTIVE",
          date: nowIso.slice(0, 10),
          metaJson: JSON.stringify({
            phase,
            docKeys,
            docTitles,
            message,
            sentBy,
            sentByRole,
            sentAt: nowIso,
          }),
        },
      });

      const reminder = parseDocReminder(created);
      return NextResponse.json({ reminder }, { status: 201 });
    }

    if (action === "ISSUE_LETTERHEAD") {
      if (!canManage) {
        return NextResponse.json(
          {
            error:
              "Forbidden: you do not have permission to issue company letterhead documents for this phase.",
          },
          { status: 403 }
        );
      }

      const docKey = typeof body?.docKey === "string" ? body.docKey.trim() : "";
      const docTitle =
        typeof body?.docTitle === "string" && body.docTitle.trim()
          ? body.docTitle.trim()
          : docKey;
      const targetEmployeeId =
        typeof body?.employeeId === "string" ? body.employeeId.trim() : "";
      const refNumber =
        typeof body?.refNumber === "string" ? body.refNumber.trim() : "";
      const fileName =
        typeof body?.fileName === "string" ? body.fileName.trim() : "";
      const mimeType =
        typeof body?.mimeType === "string" && body.mimeType.trim()
          ? body.mimeType.trim()
          : "text/html";
      const fileDataUrl =
        typeof body?.fileDataUrl === "string" ? body.fileDataUrl.trim() : "";
      const requireEsign = Boolean(body?.requireEsign);
      const description =
        typeof body?.description === "string" && body.description.trim()
          ? body.description.trim()
          : refNumber
          ? `Issued via ${phase === "OFFBOARDING" ? "Offboarding" : "Onboarding"} Checklist — Ref: ${refNumber}`
          : `Issued via ${phase === "OFFBOARDING" ? "Offboarding" : "Onboarding"} Checklist`;

      if (!docKey || !targetEmployeeId || !fileName || !fileDataUrl) {
        return NextResponse.json(
          {
            error:
              "docKey, employeeId, fileName, and fileDataUrl are required.",
          },
          { status: 400 }
        );
      }

      const fileSize = estimateDataUrlBytes(fileDataUrl);
      if (fileSize > LIFECYCLE_DOC_MAX_BYTES) {
        return NextResponse.json(
          { error: "Issued document exceeds the maximum 4 MB limit." },
          { status: 400 }
        );
      }

      const scope = await resolveScopedEmployeeIds(ctx);
      if (!scope.isAdmin && !scope.allowedOrgEmployeeIds.has(targetEmployeeId)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      const employeeExists = await prisma.employee.findUnique({
        where: { id: targetEmployeeId },
        select: { id: true },
      });
      if (!employeeExists) {
        return NextResponse.json(
          { error: "Employee not found." },
          { status: 404 }
        );
      }

      const vaultCategory = resolveVaultCategory(body?.vaultCategory, docKey);
      const actorName = ctx.userName || ctx.userEmail;
      const nowIso = new Date().toISOString();

      const createdDoc = await prisma.employeeDocument.create({
        data: {
          employeeId: targetEmployeeId,
          category: vaultCategory,
          title: docTitle,
          description,
          fileName,
          mimeType,
          fileSize,
          fileDataUrl,
          allowDownload: true,
          requiresESign: requireEsign,
          eSignAllowedRoles: requireEsign
            ? serializeESignMeta([], null)
            : null,
          eSignStatus: requireEsign ? "PENDING" : "NONE",
          eSignLabel: requireEsign ? "Accepted & Signed By Recipient" : null,
          uploadedByName: actorName,
          uploadedByRole: ctx.role,
          status: "APPROVED",
        },
      });

      const titleKey = `${phase}:${docKey}`;
      const metaJson = JSON.stringify({
        phase,
        docKey,
        docTitle,
        sourceType: "COMPANY_LETTERHEAD",
        issuedDocumentId: createdDoc.id,
        refNumber,
        sentAt: nowIso,
        sentBy: actorName,
        fileName,
        mimeType,
        fileDataUrl,
        uploadedAt: nowIso,
        uploadedBy: actorName,
        reviewerNote: "",
        verifiedAt: nowIso,
        verifiedBy: actorName,
      });

      const existing = await prisma.hrRecord.findFirst({
        where: {
          module: LIFECYCLE_DOCS_MODULE,
          category: LIFECYCLE_DOCS_SUBMISSION_CATEGORY,
          employeeId: targetEmployeeId,
          title: titleKey,
        },
        orderBy: { updatedAt: "desc" },
      });

      const saved = existing
        ? await prisma.hrRecord.update({
            where: { id: existing.id },
            data: {
              subtitle: docTitle,
              status: "VERIFIED",
              date: nowIso.slice(0, 10),
              metaJson,
            },
          })
        : await prisma.hrRecord.create({
            data: {
              module: LIFECYCLE_DOCS_MODULE,
              category: LIFECYCLE_DOCS_SUBMISSION_CATEGORY,
              employeeId: targetEmployeeId,
              title: titleKey,
              subtitle: docTitle,
              status: "VERIFIED",
              date: nowIso.slice(0, 10),
              metaJson,
            },
          });

      const submission = parseDocSubmission(saved);
      return NextResponse.json(
        {
          submission,
          issuedDocument: { id: createdDoc.id },
        },
        { status: 201 }
      );
    }

    const docKey = typeof body?.docKey === "string" ? body.docKey.trim() : "";
    const docTitle =
      typeof body?.docTitle === "string" && body.docTitle.trim()
        ? body.docTitle.trim()
        : docKey;
    const fileName =
      typeof body?.fileName === "string" ? body.fileName.trim() : "";
    const mimeType =
      typeof body?.mimeType === "string" && body.mimeType.trim()
        ? body.mimeType.trim()
        : "application/octet-stream";
    const fileDataUrl =
      typeof body?.fileDataUrl === "string" ? body.fileDataUrl.trim() : "";

    if (!docKey || !fileName || !fileDataUrl) {
      return NextResponse.json(
        { error: "docKey, fileName, and fileDataUrl are required." },
        { status: 400 }
      );
    }

    if (estimateDataUrlBytes(fileDataUrl) > LIFECYCLE_DOC_MAX_BYTES) {
      return NextResponse.json(
        { error: "Uploaded file exceeds the maximum 4 MB limit." },
        { status: 400 }
      );
    }

    const requestedEmployeeId =
      typeof body?.employeeId === "string" && body.employeeId.trim()
        ? body.employeeId.trim()
        : null;

    let targetEmployeeId: string | null = null;
    if (!canManage) {
      if (!ctx.selfEmployeeId) {
        return NextResponse.json(
          { error: "Forbidden: no employee profile is linked to your account." },
          { status: 403 }
        );
      }
      if (requestedEmployeeId && requestedEmployeeId !== ctx.selfEmployeeId) {
        return NextResponse.json(
          { error: "Forbidden: you can only upload documents for your own profile." },
          { status: 403 }
        );
      }
      targetEmployeeId = ctx.selfEmployeeId;
    } else {
      targetEmployeeId = requestedEmployeeId || ctx.selfEmployeeId;
      if (!targetEmployeeId) {
        return NextResponse.json(
          { error: "employeeId is required." },
          { status: 400 }
        );
      }
      const scope = await resolveScopedEmployeeIds(ctx);
      if (!scope.isAdmin && !scope.allowedOrgEmployeeIds.has(targetEmployeeId)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    const employeeExists = await prisma.employee.findUnique({
      where: { id: targetEmployeeId },
      select: { id: true },
    });
    if (!employeeExists) {
      return NextResponse.json(
        { error: "Employee not found." },
        { status: 404 }
      );
    }

    const titleKey = `${phase}:${docKey}`;
    const nowIso = new Date().toISOString();
    const metaJson = JSON.stringify({
      phase,
      docKey,
      docTitle,
      fileName,
      mimeType,
      fileDataUrl,
      uploadedAt: nowIso,
      uploadedBy: ctx.userName || ctx.userEmail,
      reviewerNote: "",
      verifiedAt: "",
      verifiedBy: "",
    });

    const existing = await prisma.hrRecord.findFirst({
      where: {
        module: LIFECYCLE_DOCS_MODULE,
        category: LIFECYCLE_DOCS_SUBMISSION_CATEGORY,
        employeeId: targetEmployeeId,
        title: titleKey,
      },
      orderBy: { updatedAt: "desc" },
    });

    const saved = existing
      ? await prisma.hrRecord.update({
          where: { id: existing.id },
          data: {
            subtitle: docTitle,
            status: "UPLOADED",
            date: nowIso.slice(0, 10),
            metaJson,
          },
        })
      : await prisma.hrRecord.create({
          data: {
            module: LIFECYCLE_DOCS_MODULE,
            category: LIFECYCLE_DOCS_SUBMISSION_CATEGORY,
            employeeId: targetEmployeeId,
            title: titleKey,
            subtitle: docTitle,
            status: "UPLOADED",
            date: nowIso.slice(0, 10),
            metaJson,
          },
        });

    const submission = parseDocSubmission(saved);
    return NextResponse.json({ submission });
  } catch (err) {
    console.error("POST /api/lifecycle-docs error:", err);
    return NextResponse.json(
      { error: "Failed to upload lifecycle document." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    const status =
      typeof body?.status === "string" ? body.status.trim().toUpperCase() : "";

    if (!id) {
      return NextResponse.json(
        { error: "Submission id is required." },
        { status: 400 }
      );
    }
    if (status !== "VERIFIED" && status !== "REUPLOAD_REQUIRED") {
      return NextResponse.json(
        { error: "Status must be VERIFIED or REUPLOAD_REQUIRED." },
        { status: 400 }
      );
    }

    const existing = await prisma.hrRecord.findFirst({
      where: {
        id,
        module: LIFECYCLE_DOCS_MODULE,
        category: LIFECYCLE_DOCS_SUBMISSION_CATEGORY,
      },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Document submission not found." },
        { status: 404 }
      );
    }

    const parsed = parseDocSubmission(existing);
    if (!parsed) {
      return NextResponse.json(
        { error: "Corrupted submission record." },
        { status: 400 }
      );
    }

    if (!canManagePhase(ctx, parsed.phase)) {
      return NextResponse.json(
        { error: "Forbidden: you do not have permission to review this submission." },
        { status: 403 }
      );
    }

    const scope = await resolveScopedEmployeeIds(ctx);
    if (!scope.isAdmin && !scope.allowedOrgEmployeeIds.has(parsed.employeeId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const reviewerNote =
      typeof body?.reviewerNote === "string"
        ? body.reviewerNote.trim()
        : parsed.reviewerNote;
    const nowIso = new Date().toISOString();

    const nextMeta = {
      phase: parsed.phase,
      docKey: parsed.docKey,
      docTitle: parsed.docTitle,
      ...(parsed.sourceType ? { sourceType: parsed.sourceType } : {}),
      ...(parsed.issuedDocumentId
        ? { issuedDocumentId: parsed.issuedDocumentId }
        : {}),
      ...(parsed.refNumber ? { refNumber: parsed.refNumber } : {}),
      ...(parsed.sentAt ? { sentAt: parsed.sentAt } : {}),
      ...(parsed.sentBy ? { sentBy: parsed.sentBy } : {}),
      fileName: parsed.fileName,
      mimeType: parsed.mimeType,
      fileDataUrl: parsed.fileDataUrl,
      uploadedAt: parsed.uploadedAt,
      uploadedBy: parsed.uploadedBy,
      reviewerNote,
      verifiedAt: status === "VERIFIED" ? nowIso : "",
      verifiedBy:
        status === "VERIFIED" ? ctx.userName || ctx.userEmail : "",
    };

    const updated = await prisma.hrRecord.update({
      where: { id: existing.id },
      data: {
        status,
        metaJson: JSON.stringify(nextMeta),
      },
    });

    return NextResponse.json({ submission: parseDocSubmission(updated) });
  } catch (err) {
    console.error("PATCH /api/lifecycle-docs error:", err);
    return NextResponse.json(
      { error: "Failed to review lifecycle document." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let id = req.nextUrl.searchParams.get("id")?.trim() || "";
    if (!id) {
      try {
        const body = await req.json();
        if (typeof body?.id === "string") {
          id = body.id.trim();
        }
      } catch {
        // ignore missing body
      }
    }

    if (!id) {
      return NextResponse.json(
        { error: "Submission id is required." },
        { status: 400 }
      );
    }

    const existing = await prisma.hrRecord.findFirst({
      where: {
        id,
        module: LIFECYCLE_DOCS_MODULE,
        category: LIFECYCLE_DOCS_SUBMISSION_CATEGORY,
      },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Document submission not found." },
        { status: 404 }
      );
    }

    const parsed = parseDocSubmission(existing);
    if (!parsed) {
      return NextResponse.json(
        { error: "Corrupted submission record." },
        { status: 400 }
      );
    }

    const canManage = canManagePhase(ctx, parsed.phase);
    if (canManage) {
      const scope = await resolveScopedEmployeeIds(ctx);
      if (!scope.isAdmin && !scope.allowedOrgEmployeeIds.has(parsed.employeeId)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    } else {
      const isOwner = Boolean(
        ctx.selfEmployeeId && parsed.employeeId === ctx.selfEmployeeId
      );
      if (!isOwner || parsed.status === "VERIFIED") {
        return NextResponse.json(
          {
            error:
              "Forbidden: you can only delete your own unverified document submissions.",
          },
          { status: 403 }
        );
      }
    }

    await prisma.hrRecord.delete({ where: { id: existing.id } });
    return NextResponse.json({ ok: true, id: existing.id });
  } catch (err) {
    console.error("DELETE /api/lifecycle-docs error:", err);
    return NextResponse.json(
      { error: "Failed to delete lifecycle document." },
      { status: 500 }
    );
  }
}

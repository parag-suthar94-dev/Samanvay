import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import {
  CANONICAL_POLICY_CATEGORIES,
  normalizePolicyCategory,
} from "@/lib/policy-categories";
import {
  createChangeApprovalRequest,
  getAccessContext,
} from "@/lib/server-access";

const DEFAULT_POLICY_CATEGORIES: string[] = [...CANONICAL_POLICY_CATEGORIES];

async function loadPolicyCategories(
  policyRows?: Array<{ category: string }>
): Promise<{
  categories: string[];
  customCategories: Array<{ id: string; name: string }>;
}> {
  const customRows = await prisma.hrRecord.findMany({
    where: { module: "POLICIES", category: "POLICY_CATEGORY" },
    orderBy: { createdAt: "asc" },
  });

  const seen = new Set<string>();
  const categories: string[] = [];
  const pushUnique = (raw: string) => {
    const trimmed = normalizePolicyCategory(raw);
    if (!raw.trim()) return;
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    categories.push(trimmed);
  };

  for (const defCat of DEFAULT_POLICY_CATEGORIES) {
    pushUnique(defCat);
  }
  for (const row of customRows) {
    pushUnique(row.title);
  }
  if (policyRows) {
    for (const p of policyRows) {
      if (p.category) pushUnique(p.category);
    }
  }

  return {
    categories,
    customCategories: customRows.map((r) => ({
      id: r.id,
      name: r.title.trim(),
    })),
  };
}

async function ensureCustomCategorySaved(rawCategory: string) {
  if (!rawCategory.trim()) return;
  const clean = normalizePolicyCategory(rawCategory);
  const { categories } = await loadPolicyCategories();
  const exists = categories.some(
    (c) => c.toLowerCase() === clean.toLowerCase()
  );
  if (!exists) {
    await prisma.hrRecord.create({
      data: {
        module: "POLICIES",
        category: "POLICY_CATEGORY",
        title: clean,
        status: "ACTIVE",
      },
    });
  }
}

export async function GET() {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (ctx.policyAccess === "HIDDEN" && !ctx.isFullAccess) {
    return NextResponse.json(
      { error: "Organization Policies are hidden for your role." },
      { status: 403 }
    );
  }

  const rows = await prisma.organizationPolicy.findMany({
    where: ctx.isFullAccess ? {} : { isPublished: true },
    orderBy: [{ updatedAt: "desc" }],
  });

  const { categories, customCategories } = await loadPolicyCategories(rows);

  const policies = rows.map((p) => {
    let acks: Array<{ userId: string; name: string; at: string }> = [];
    try {
      acks = JSON.parse(p.acknowledgedByJson || "[]");
    } catch {}
    return {
      id: p.id,
      title: p.title,
      category: normalizePolicyCategory(p.category),
      version: p.version,
      effectiveDate: p.effectiveDate,
      summary: p.summary,
      content: p.content,
      fileName: p.fileName,
      hasAttachment: Boolean(p.fileDataUrl),
      fileDataUrl: p.fileDataUrl,
      isPublished: p.isPublished,
      acknowledged: acks.some((a) => a.userId === ctx.userId),
      acknowledgedCount: acks.length,
      updatedBy: p.updatedBy,
      updatedAt: p.updatedAt,
    };
  });

  return NextResponse.json({
    policyAccess: ctx.isFullAccess ? "WRITE" : ctx.policyAccess,
    isFullAccess: ctx.isFullAccess,
    categories,
    customCategories,
    policies,
  });
}

export async function POST(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();

  // Acknowledge Policy action (allowed for READ and WRITE)
  if (body.action === "ACKNOWLEDGE") {
    if (ctx.policyAccess === "HIDDEN" && !ctx.isFullAccess) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const id = String(body.id || "");
    const existing = await prisma.organizationPolicy.findUnique({
      where: { id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Policy not found" }, { status: 404 });
    }
    let acks: Array<{ userId: string; name: string; at: string }> = [];
    try {
      acks = JSON.parse(existing.acknowledgedByJson || "[]");
    } catch {}
    if (!acks.some((a) => a.userId === ctx.userId)) {
      acks.push({
        userId: ctx.userId,
        name: ctx.userName,
        at: new Date().toISOString(),
      });
      await prisma.organizationPolicy.update({
        where: { id },
        data: { acknowledgedByJson: JSON.stringify(acks) },
      });
    }
    return NextResponse.json({ ok: true });
  }

  // Create or Update Organization Policy / Category (requires WRITE)
  if (ctx.policyAccess !== "WRITE" && !ctx.isFullAccess) {
    return NextResponse.json(
      { error: "Your role has Read-Only access to Organization Policies." },
      { status: 403 }
    );
  }

  if (body.action === "ADD_CATEGORY") {
    const rawName = String(body.name || "").trim();
    const name = rawName ? normalizePolicyCategory(rawName) : "";
    if (!name) {
      return NextResponse.json(
        { error: "Category name is required." },
        { status: 400 }
      );
    }
    const existingRows = await prisma.organizationPolicy.findMany({
      select: { category: true },
    });
    const { categories } = await loadPolicyCategories(existingRows);
    if (categories.some((c) => c.toLowerCase() === name.toLowerCase())) {
      return NextResponse.json(
        { error: `Category "${name}" already exists.` },
        { status: 400 }
      );
    }

    if (!ctx.isFullAccess) {
      const approval = await createChangeApprovalRequest({
        ctx,
        module: "POLICIES",
        actionType: "ADD_POLICY_CATEGORY",
        title: `Add Policy Category: ${name}`,
        proposedData: { name },
      });
      return NextResponse.json(
        {
          pendingApproval: true,
          approvalId: approval.id,
          message: `New category "${name}" submitted for Admin/Manager approval.`,
        },
        { status: 202 }
      );
    }

    const createdCat = await prisma.hrRecord.create({
      data: {
        module: "POLICIES",
        category: "POLICY_CATEGORY",
        title: name,
        status: "ACTIVE",
      },
    });
    const refreshed = await loadPolicyCategories(existingRows);
    return NextResponse.json(
      {
        ok: true,
        category: createdCat.title,
        categories: refreshed.categories,
        customCategories: refreshed.customCategories,
      },
      { status: 201 }
    );
  }

  const id = body.id ? String(body.id) : null;
  const title = String(body.title || "").trim();
  const category = normalizePolicyCategory(
    String(body.category || "HR Handbook")
  );
  const version = String(body.version || "v1.0").trim();
  const effectiveDate = body.effectiveDate ? String(body.effectiveDate) : null;
  const summary = body.summary ? String(body.summary).trim() : null;
  const content = String(body.content || "").trim();
  const fileName = body.fileName ? String(body.fileName) : null;
  const fileDataUrl = body.fileDataUrl ? String(body.fileDataUrl) : null;

  if (!title || !content) {
    return NextResponse.json(
      { error: "Policy title and policy content are required." },
      { status: 400 }
    );
  }

  // Non-Admin / Non-Manager role with WRITE policy access -> queues Approval Request!
  if (!ctx.isFullAccess) {
    const beforeRow = id
      ? await prisma.organizationPolicy.findUnique({ where: { id } })
      : null;
    const approval = await createChangeApprovalRequest({
      ctx,
      module: "POLICIES",
      actionType: "SAVE_POLICY",
      targetId: id,
      title: `${id ? "Update" : "New"} Organization Policy: ${title}`,
      beforeData: beforeRow
        ? {
            title: beforeRow.title,
            version: beforeRow.version,
            summary: beforeRow.summary,
          }
        : {},
      proposedData: {
        title,
        category,
        version,
        effectiveDate,
        summary,
        content,
        fileName,
        fileDataUrl,
      },
    });
    return NextResponse.json(
      {
        pendingApproval: true,
        approvalId: approval.id,
        message:
          "Your policy update has been submitted for Admin/Manager approval. It will become visible once approved.",
      },
      { status: 202 }
    );
  }

  await ensureCustomCategorySaved(category);

  if (id) {
    const updated = await prisma.organizationPolicy.update({
      where: { id },
      data: {
        title,
        category,
        version,
        effectiveDate,
        summary,
        content,
        ...(body.fileDataUrl !== undefined ? { fileName, fileDataUrl } : {}),
        updatedBy: ctx.userName,
      },
    });
    return NextResponse.json({ policy: updated });
  }

  const created = await prisma.organizationPolicy.create({
    data: {
      title,
      category,
      version,
      effectiveDate,
      summary,
      content,
      fileName,
      fileDataUrl,
      isPublished: true,
      updatedBy: ctx.userName,
    },
  });
  return NextResponse.json({ policy: created }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const ctx = await getAccessContext();
  if (!ctx || !ctx.isFullAccess) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const categoryId = req.nextUrl.searchParams.get("categoryId");
  if (categoryId) {
    const catRecord = await prisma.hrRecord.findUnique({
      where: { id: categoryId },
    });
    if (!catRecord || catRecord.category !== "POLICY_CATEGORY") {
      return NextResponse.json(
        { error: "Custom category not found." },
        { status: 404 }
      );
    }
    const allPolicies = await prisma.organizationPolicy.findMany({
      select: { category: true },
    });
    const inUseCount = allPolicies.filter(
      (p) =>
        normalizePolicyCategory(p.category).toLowerCase() ===
        normalizePolicyCategory(catRecord.title).toLowerCase()
    ).length;
    if (inUseCount > 0) {
      return NextResponse.json(
        {
          error: `Cannot remove "${catRecord.title}" because ${inUseCount} policy(s) currently use it.`,
        },
        { status: 400 }
      );
    }
    await prisma.hrRecord.delete({ where: { id: categoryId } });
    return NextResponse.json({ ok: true });
  }

  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Policy ID required" }, { status: 400 });
  }
  await prisma.organizationPolicy.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}

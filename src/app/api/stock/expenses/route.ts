import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { getAccessContext } from "@/lib/server-access";
import { getActiveOrganizationContext } from "@/lib/organization-store";
import { canWriteOnRoute, resolveCurrentRouteAccess } from "@/lib/rbac";
import {
  computeExpenseSummary,
  getScopedExpenseWhere,
  isValidExpenseEntryType,
  isValidExpenseStatus,
  isValidPaymentMode,
  normalizeExpenseCategory,
  normalizeExpenseEntryType,
  normalizeExpenseStatus,
  normalizePaymentMode,
  parseSpendItems,
  parseTopUps,
} from "@/lib/stock-expenses";

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const expenseAccess = resolveCurrentRouteAccess(
    "/stock",
    "expenses",
    ctx.moduleAccess,
    ctx.role
  ).access;
  if (!ctx.isFullAccess && expenseAccess === "NONE") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const explicitOrgId = sp.get("organizationId");
  const orgCtx = await getActiveOrganizationContext({
    explicitOrgId:
      explicitOrgId && explicitOrgId !== "ALL" ? explicitOrgId : undefined,
    userId: ctx.userId,
  });

  if (
    explicitOrgId &&
    explicitOrgId !== "ALL" &&
    !orgCtx.explicitOrgAllowed
  ) {
    return NextResponse.json(
      { error: "You do not have access to this organization." },
      { status: 403 }
    );
  }

  const activeOrg = {
    id: orgCtx.activePolicy.id,
    isDefault: Boolean(orgCtx.activePolicy.isDefault),
  };

  const entryTypeParam = sp.get("entryType")?.trim().toUpperCase();
  const paymentModeParam = sp.get("paymentMode")?.trim().toUpperCase();
  const categoryParam = sp.get("category")?.trim().toUpperCase();
  const statusParam = sp.get("status")?.trim().toUpperCase();
  const monthParam = sp.get("month")?.trim();
  const qParam = sp.get("q")?.trim().toLowerCase() || "";

  const where: Record<string, unknown> = {
    ...getScopedExpenseWhere(activeOrg),
  };

  if (
    entryTypeParam &&
    entryTypeParam !== "ALL" &&
    isValidExpenseEntryType(entryTypeParam)
  ) {
    where.entryType = entryTypeParam;
  }
  if (
    paymentModeParam &&
    paymentModeParam !== "ALL" &&
    isValidPaymentMode(paymentModeParam)
  ) {
    where.paymentMode = paymentModeParam;
  }
  if (categoryParam && categoryParam !== "ALL") {
    where.category = normalizeExpenseCategory(categoryParam, "MISC");
  }
  if (statusParam && statusParam !== "ALL" && isValidExpenseStatus(statusParam)) {
    where.status = statusParam;
  }
  if (monthParam && /^\d{4}-\d{2}$/.test(monthParam)) {
    where.date = { startsWith: `${monthParam}-` };
  }

  const rawExpenses = await prisma.stockExpense.findMany({
    where,
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });

  const expenses = qParam
    ? rawExpenses.filter((exp) => {
        const spendItemsText = parseSpendItems(exp.spentItemsJson)
          .map((s) => `${s.item} ${s.where} ${s.notes || ""}`)
          .join(" ");
        const hay = [
          exp.title,
          exp.paidTo,
          exp.recipientRole || "",
          exp.purpose,
          exp.paymentRef || "",
          exp.billNumber || "",
          exp.notes || "",
          spendItemsText,
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(qParam);
      })
    : rawExpenses;

  const summary = computeExpenseSummary(expenses);

  return NextResponse.json({
    expenses,
    summary,
    activeOrganizationId: activeOrg.id,
    canWrite: ctx.isFullAccess || canWriteOnRoute(expenseAccess),
  });
}

export async function POST(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const expenseAccess = resolveCurrentRouteAccess(
    "/stock",
    "expenses",
    ctx.moduleAccess,
    ctx.role
  ).access;
  if (!ctx.isFullAccess && !canWriteOnRoute(expenseAccess)) {
    return NextResponse.json(
      { error: "You do not have write permission to record stock expenses." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();

    const rawEntryType =
      body.entryType !== undefined
        ? String(body.entryType || "").trim().toUpperCase()
        : "DIRECT";
    if (!isValidExpenseEntryType(rawEntryType)) {
      return NextResponse.json(
        { error: "Entry type must be DIRECT or ADVANCE." },
        { status: 400 }
      );
    }
    const entryType = normalizeExpenseEntryType(rawEntryType, "DIRECT");

    const title = String(body.title || "").trim();
    const paidTo = String(body.paidTo || "").trim();
    const purpose = String(body.purpose || "").trim();
    const date = String(body.date || "").trim();
    const amount = Number(body.amount);
    const rawPaymentMode = String(body.paymentMode || "").trim().toUpperCase();

    if (!title) {
      return NextResponse.json(
        { error: "Expense title is required." },
        { status: 400 }
      );
    }
    if (!paidTo) {
      return NextResponse.json(
        { error: "Paid To (person or vendor name) is required." },
        { status: 400 }
      );
    }
    if (!purpose) {
      return NextResponse.json(
        { error: "Why / Purpose explanation is required." },
        { status: 400 }
      );
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { error: "Amount must be greater than 0." },
        { status: 400 }
      );
    }
    if (!isValidPaymentMode(rawPaymentMode)) {
      return NextResponse.json(
        { error: "Payment mode must be CASH, UPI, CARD, or BANK_TRANSFER." },
        { status: 400 }
      );
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json(
        { error: "Date must be in YYYY-MM-DD format." },
        { status: 400 }
      );
    }

    const explicitOrgId = body.organizationId
      ? String(body.organizationId).trim()
      : undefined;
    const orgCtx = await getActiveOrganizationContext({
      explicitOrgId:
        explicitOrgId && explicitOrgId !== "ALL" ? explicitOrgId : undefined,
      userId: ctx.userId,
    });
    if (
      explicitOrgId &&
      explicitOrgId !== "ALL" &&
      !orgCtx.explicitOrgAllowed
    ) {
      return NextResponse.json(
        { error: "You do not have access to this organization." },
        { status: 403 }
      );
    }

    const activeOrgId = orgCtx.activePolicy.id;
    const category = normalizeExpenseCategory(
      body.category,
      entryType === "ADVANCE" ? "PANTRY" : "HOUSEKEEPING"
    );
    const paymentMode = normalizePaymentMode(rawPaymentMode);
    const defaultStatus = entryType === "ADVANCE" ? "OPEN" : "RECORDED";
    const status = normalizeExpenseStatus(body.status, defaultStatus);

    const rawSpentInput = body.spentItems ?? body.spentItemsJson;
    const normalizedSpentItems = rawSpentInput
      ? parseSpendItems(
          typeof rawSpentInput === "string"
            ? rawSpentInput
            : JSON.stringify(rawSpentInput)
        ).map((item) => ({
          ...item,
          id: item.id && !item.id.startsWith("spend-") ? item.id : randomUUID(),
          createdAt: item.createdAt || new Date().toISOString(),
        }))
      : [];

    const rawTopUpsInput = body.topUps ?? body.topUpsJson;
    const normalizedTopUps = rawTopUpsInput
      ? parseTopUps(
          typeof rawTopUpsInput === "string"
            ? rawTopUpsInput
            : JSON.stringify(rawTopUpsInput)
        ).map((t) => ({
          ...t,
          id: t.id && !t.id.startsWith("topup-") ? t.id : randomUUID(),
          addedBy: t.addedBy || ctx.userName || ctx.userEmail || undefined,
          createdAt: t.createdAt || new Date().toISOString(),
        }))
      : [];

    const returnedAmountRaw = Number(body.returnedAmount ?? 0);
    const returnedAmount =
      Number.isFinite(returnedAmountRaw) && returnedAmountRaw >= 0
        ? Math.round((returnedAmountRaw + Number.EPSILON) * 100) / 100
        : 0;

    const expense = await prisma.stockExpense.create({
      data: {
        organizationId: activeOrgId,
        entryType,
        date,
        title,
        category,
        paidTo,
        recipientRole: body.recipientRole
          ? String(body.recipientRole).trim() || null
          : null,
        purpose,
        amount: Math.round((amount + Number.EPSILON) * 100) / 100,
        paymentMode,
        paymentRef: body.paymentRef
          ? String(body.paymentRef).trim() || null
          : null,
        paidBy: body.paidBy
          ? String(body.paidBy).trim() || null
          : ctx.userName || null,
        billNumber: body.billNumber
          ? String(body.billNumber).trim() || null
          : null,
        notes: body.notes ? String(body.notes).trim() || null : null,
        status,
        spentItemsJson: JSON.stringify(normalizedSpentItems),
        topUpsJson: JSON.stringify(normalizedTopUps),
        returnedAmount,
        settledAt: status === "SETTLED" ? new Date() : null,
        createdByEmail: ctx.userEmail,
      },
    });

    return NextResponse.json({ expense }, { status: 201 });
  } catch (err) {
    console.error("POST /api/stock/expenses error:", err);
    return NextResponse.json(
      { error: "Failed to record stock expense." },
      { status: 500 }
    );
  }
}

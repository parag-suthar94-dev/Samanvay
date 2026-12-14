import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { getAccessContext } from "@/lib/server-access";
import { getActiveOrganizationContext } from "@/lib/organization-store";
import { canWriteOnRoute, resolveCurrentRouteAccess } from "@/lib/rbac";
import {
  computeAdvanceBalance,
  isExpenseOrgMatch,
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

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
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
      { error: "You do not have write permission to modify stock expenses." },
      { status: 403 }
    );
  }

  try {
    const { id } = await context.params;
    const orgCtx = await getActiveOrganizationContext({ userId: ctx.userId });
    const activeOrg = {
      id: orgCtx.activePolicy.id,
      isDefault: Boolean(orgCtx.activePolicy.isDefault),
    };

    const existing = await prisma.stockExpense.findUnique({ where: { id } });
    if (!existing || !isExpenseOrgMatch(existing.organizationId, activeOrg)) {
      return NextResponse.json(
        { error: "Stock expense record not found." },
        { status: 404 }
      );
    }

    const body = await req.json();
    const action = body.action ? String(body.action).trim().toUpperCase() : "";

    if (action) {
      if (normalizeExpenseEntryType(existing.entryType) !== "ADVANCE") {
        return NextResponse.json(
          { error: "This action is only supported on petty cash / advance floats." },
          { status: 400 }
        );
      }

      if (action === "ADD_SPEND_ITEM") {
        const item = String(body.item || "").trim();
        const where = String(body.where || "").trim();
        const amount = Number(body.amount);
        const date = body.date
          ? String(body.date).trim()
          : new Date().toISOString().slice(0, 10);

        if (!item) {
          return NextResponse.json(
            { error: "Item / what was used is required." },
            { status: 400 }
          );
        }
        if (!where) {
          return NextResponse.json(
            { error: "Where / shop name is required." },
            { status: 400 }
          );
        }
        if (!Number.isFinite(amount) || amount <= 0) {
          return NextResponse.json(
            { error: "Spend amount must be greater than 0." },
            { status: 400 }
          );
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          return NextResponse.json(
            { error: "Date must be in YYYY-MM-DD format." },
            { status: 400 }
          );
        }

        const rawMode = body.paymentMode
          ? String(body.paymentMode).trim().toUpperCase()
          : "CASH";
        if (!isValidPaymentMode(rawMode)) {
          return NextResponse.json(
            { error: "Payment mode must be CASH, UPI, CARD, or BANK_TRANSFER." },
            { status: 400 }
          );
        }

        const items = parseSpendItems(existing.spentItemsJson);
        const notes = body.notes ? String(body.notes).trim() : "";
        items.push({
          id: randomUUID(),
          date,
          item,
          where,
          amount: round2(amount),
          paymentMode: normalizePaymentMode(rawMode, "CASH"),
          ...(notes ? { notes } : {}),
          createdAt: new Date().toISOString(),
        });

        const expense = await prisma.stockExpense.update({
          where: { id },
          data: { spentItemsJson: JSON.stringify(items) },
        });
        return NextResponse.json({ expense });
      }

      if (action === "UPDATE_SPEND_ITEM") {
        const itemId = String(body.itemId || body.id || "").trim();
        if (!itemId) {
          return NextResponse.json(
            { error: "Spend item ID is required." },
            { status: 400 }
          );
        }

        const items = parseSpendItems(existing.spentItemsJson);
        const idx = items.findIndex((entry) => entry.id === itemId);
        if (idx === -1) {
          return NextResponse.json(
            { error: "Spend item not found." },
            { status: 404 }
          );
        }

        const current = items[idx];
        const date =
          body.date !== undefined ? String(body.date || "").trim() : current.date;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          return NextResponse.json(
            { error: "Date must be in YYYY-MM-DD format." },
            { status: 400 }
          );
        }

        const item =
          body.item !== undefined ? String(body.item || "").trim() : current.item;
        if (!item) {
          return NextResponse.json(
            { error: "Item / what was used is required." },
            { status: 400 }
          );
        }

        const where =
          body.where !== undefined ? String(body.where || "").trim() : current.where;
        if (!where) {
          return NextResponse.json(
            { error: "Where / shop name is required." },
            { status: 400 }
          );
        }

        const amount =
          body.amount !== undefined ? Number(body.amount) : current.amount;
        if (!Number.isFinite(amount) || amount <= 0) {
          return NextResponse.json(
            { error: "Spend amount must be greater than 0." },
            { status: 400 }
          );
        }

        let paymentMode = current.paymentMode;
        if (body.paymentMode !== undefined) {
          const rawMode = String(body.paymentMode || "").trim().toUpperCase();
          if (!isValidPaymentMode(rawMode)) {
            return NextResponse.json(
              { error: "Payment mode must be CASH, UPI, CARD, or BANK_TRANSFER." },
              { status: 400 }
            );
          }
          paymentMode = normalizePaymentMode(rawMode, current.paymentMode);
        }

        const nextNotes =
          body.notes !== undefined
            ? String(body.notes || "").trim()
            : current.notes || "";

        items[idx] = {
          ...current,
          date,
          item,
          where,
          amount: round2(amount),
          paymentMode,
          ...(nextNotes ? { notes: nextNotes } : { notes: undefined }),
        };
        if (!nextNotes) {
          delete items[idx].notes;
        }

        const expense = await prisma.stockExpense.update({
          where: { id },
          data: { spentItemsJson: JSON.stringify(items) },
        });
        return NextResponse.json({ expense });
      }

      if (action === "DELETE_SPEND_ITEM") {
        const itemId = String(body.itemId || body.id || "").trim();
        if (!itemId) {
          return NextResponse.json(
            { error: "Spend item ID is required." },
            { status: 400 }
          );
        }

        const items = parseSpendItems(existing.spentItemsJson);
        const filtered = items.filter((entry) => entry.id !== itemId);
        if (filtered.length === items.length) {
          return NextResponse.json(
            { error: "Spend item not found." },
            { status: 404 }
          );
        }

        const expense = await prisma.stockExpense.update({
          where: { id },
          data: { spentItemsJson: JSON.stringify(filtered) },
        });
        return NextResponse.json({ expense });
      }

      if (action === "ADD_TOP_UP") {
        const amount = Number(body.amount);
        if (!Number.isFinite(amount) || amount <= 0) {
          return NextResponse.json(
            { error: "Top-up amount must be greater than 0." },
            { status: 400 }
          );
        }

        const date = body.date
          ? String(body.date).trim()
          : new Date().toISOString().slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          return NextResponse.json(
            { error: "Date must be in YYYY-MM-DD format." },
            { status: 400 }
          );
        }

        const rawMode = body.paymentMode
          ? String(body.paymentMode).trim().toUpperCase()
          : "CASH";
        if (!isValidPaymentMode(rawMode)) {
          return NextResponse.json(
            { error: "Payment mode must be CASH, UPI, CARD, or BANK_TRANSFER." },
            { status: 400 }
          );
        }

        const topUps = parseTopUps(existing.topUpsJson);
        const paymentRef = body.paymentRef
          ? String(body.paymentRef).trim()
          : "";
        const notes = body.notes ? String(body.notes).trim() : "";

        topUps.push({
          id: randomUUID(),
          date,
          amount: round2(amount),
          paymentMode: normalizePaymentMode(rawMode, "CASH"),
          ...(paymentRef ? { paymentRef } : {}),
          ...(notes ? { notes } : {}),
          addedBy: ctx.userName || ctx.userEmail || undefined,
          createdAt: new Date().toISOString(),
        });

        const expense = await prisma.stockExpense.update({
          where: { id },
          data: {
            topUpsJson: JSON.stringify(topUps),
            status: "OPEN",
            settledAt: null,
          },
        });
        return NextResponse.json({ expense });
      }

      if (action === "DELETE_TOP_UP") {
        const topUpId = String(body.topUpId || body.id || "").trim();
        if (!topUpId) {
          return NextResponse.json(
            { error: "Top-up ID is required." },
            { status: 400 }
          );
        }

        const topUps = parseTopUps(existing.topUpsJson);
        const filtered = topUps.filter((entry) => entry.id !== topUpId);
        if (filtered.length === topUps.length) {
          return NextResponse.json(
            { error: "Top-up record not found." },
            { status: 404 }
          );
        }

        const expense = await prisma.stockExpense.update({
          where: { id },
          data: { topUpsJson: JSON.stringify(filtered) },
        });
        return NextResponse.json({ expense });
      }

      if (action === "SETTLE") {
        const bal = computeAdvanceBalance(existing);
        let returnedAmount = bal.balanceInHand;
        if (
          body.returnedAmount !== undefined &&
          body.returnedAmount !== null &&
          body.returnedAmount !== ""
        ) {
          const parsedReturned = Number(body.returnedAmount);
          if (!Number.isFinite(parsedReturned) || parsedReturned < 0) {
            return NextResponse.json(
              { error: "Returned amount must be 0 or greater." },
              { status: 400 }
            );
          }
          returnedAmount = round2(parsedReturned);
        }

        const data: Record<string, unknown> = {
          returnedAmount,
          status: "SETTLED",
          settledAt: new Date(),
        };
        if (body.notes !== undefined) {
          data.notes = body.notes ? String(body.notes).trim() || null : null;
        }

        const expense = await prisma.stockExpense.update({
          where: { id },
          data,
        });
        return NextResponse.json({ expense });
      }

      if (action === "REOPEN") {
        const expense = await prisma.stockExpense.update({
          where: { id },
          data: {
            status: "OPEN",
            settledAt: null,
          },
        });
        return NextResponse.json({ expense });
      }

      return NextResponse.json(
        { error: `Unsupported action: ${action}` },
        { status: 400 }
      );
    }

    const updateData: Record<string, unknown> = {};

    if (body.entryType !== undefined) {
      const rawEntryType = String(body.entryType || "").trim().toUpperCase();
      if (!isValidExpenseEntryType(rawEntryType)) {
        return NextResponse.json(
          { error: "Entry type must be DIRECT or ADVANCE." },
          { status: 400 }
        );
      }
      updateData.entryType = normalizeExpenseEntryType(rawEntryType);
    }

    if (body.date !== undefined) {
      const date = String(body.date || "").trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return NextResponse.json(
          { error: "Date must be in YYYY-MM-DD format." },
          { status: 400 }
        );
      }
      updateData.date = date;
    }

    if (body.title !== undefined) {
      const title = String(body.title || "").trim();
      if (!title) {
        return NextResponse.json(
          { error: "Expense title is required." },
          { status: 400 }
        );
      }
      updateData.title = title;
    }

    if (body.category !== undefined) {
      updateData.category = normalizeExpenseCategory(body.category, "MISC");
    }

    if (body.paidTo !== undefined) {
      const paidTo = String(body.paidTo || "").trim();
      if (!paidTo) {
        return NextResponse.json(
          { error: "Paid To (person or vendor name) is required." },
          { status: 400 }
        );
      }
      updateData.paidTo = paidTo;
    }

    if (body.recipientRole !== undefined) {
      updateData.recipientRole = body.recipientRole
        ? String(body.recipientRole).trim() || null
        : null;
    }

    if (body.purpose !== undefined) {
      const purpose = String(body.purpose || "").trim();
      if (!purpose) {
        return NextResponse.json(
          { error: "Why / Purpose explanation is required." },
          { status: 400 }
        );
      }
      updateData.purpose = purpose;
    }

    if (body.amount !== undefined) {
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        return NextResponse.json(
          { error: "Amount must be greater than 0." },
          { status: 400 }
        );
      }
      updateData.amount = round2(amount);
    }

    if (body.paymentMode !== undefined) {
      const rawMode = String(body.paymentMode || "").trim().toUpperCase();
      if (!isValidPaymentMode(rawMode)) {
        return NextResponse.json(
          { error: "Payment mode must be CASH, UPI, CARD, or BANK_TRANSFER." },
          { status: 400 }
        );
      }
      updateData.paymentMode = normalizePaymentMode(rawMode);
    }

    if (body.paymentRef !== undefined) {
      updateData.paymentRef = body.paymentRef
        ? String(body.paymentRef).trim() || null
        : null;
    }

    if (body.paidBy !== undefined) {
      updateData.paidBy = body.paidBy
        ? String(body.paidBy).trim() || null
        : null;
    }

    if (body.billNumber !== undefined) {
      updateData.billNumber = body.billNumber
        ? String(body.billNumber).trim() || null
        : null;
    }

    if (body.notes !== undefined) {
      updateData.notes = body.notes ? String(body.notes).trim() || null : null;
    }

    if (body.returnedAmount !== undefined) {
      const returnedAmount = Number(body.returnedAmount);
      if (!Number.isFinite(returnedAmount) || returnedAmount < 0) {
        return NextResponse.json(
          { error: "Returned amount must be 0 or greater." },
          { status: 400 }
        );
      }
      updateData.returnedAmount = round2(returnedAmount);
    }

    if (body.status !== undefined) {
      const rawStatus = String(body.status || "").trim().toUpperCase();
      if (!isValidExpenseStatus(rawStatus)) {
        return NextResponse.json(
          {
            error:
              "Status must be RECORDED, APPROVED, REIMBURSED, OPEN, or SETTLED.",
          },
          { status: 400 }
        );
      }
      const normalizedStatus = normalizeExpenseStatus(rawStatus);
      updateData.status = normalizedStatus;
      if (normalizedStatus === "SETTLED") {
        updateData.settledAt = existing.settledAt || new Date();
      } else if (normalizedStatus === "OPEN") {
        updateData.settledAt = null;
      }
    }

    const expense = await prisma.stockExpense.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json({ expense });
  } catch (err) {
    console.error("PATCH /api/stock/expenses/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to update stock expense." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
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
      { error: "You do not have write permission to delete stock expenses." },
      { status: 403 }
    );
  }

  try {
    const { id } = await context.params;
    const orgCtx = await getActiveOrganizationContext({ userId: ctx.userId });
    const activeOrg = {
      id: orgCtx.activePolicy.id,
      isDefault: Boolean(orgCtx.activePolicy.isDefault),
    };

    const existing = await prisma.stockExpense.findUnique({ where: { id } });
    if (!existing || !isExpenseOrgMatch(existing.organizationId, activeOrg)) {
      return NextResponse.json(
        { error: "Stock expense record not found." },
        { status: 404 }
      );
    }

    await prisma.stockExpense.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/stock/expenses/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to delete stock expense." },
      { status: 500 }
    );
  }
}

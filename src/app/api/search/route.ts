import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import {
  getAccessContext,
  resolveScopedEmployeeIds,
} from "@/lib/server-access";
import { getActiveOrganizationContext } from "@/lib/organization-store";
import { getScopedExpenseWhere } from "@/lib/stock-expenses";
import {
  isAllDataAccess,
  getSubItemAccess,
  resolveCurrentRouteAccess,
} from "@/lib/rbac";

const MAX_Q = 80;
const LIMIT = 5;

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const q = (req.nextUrl.searchParams.get("q") || "").trim().slice(0, MAX_Q);
  const empty = { employees: [], invoices: [], expenses: [], stock: [] };
  if (q.length < 2) {
    return NextResponse.json({ q, ...empty });
  }

  const acc = (path: string, tab: string) =>
    resolveCurrentRouteAccess(path, tab, ctx.moduleAccess, ctx.role).access;

  // ---- Employees ----
  const empAccess = getSubItemAccess(ctx.moduleAccess, "employee", "employees", ctx.role);
  const canSeeAllEmployees =
    ctx.isFullAccess ||
    isAllDataAccess(empAccess);

  const employeesP = (async () => {
    let allowedIds: string[] | null = null;
    let where: Record<string, unknown>;
    if (canSeeAllEmployees) {
      const scope = await resolveScopedEmployeeIds(ctx);
      if (scope.forbiddenOrg) return [];
      allowedIds = Array.from(scope.allowedOrgEmployeeIds);
      where = { id: { in: allowedIds } };
    } else if (ctx.selfEmployeeId) {
      where = { id: ctx.selfEmployeeId };
    } else {
      return [];
    }
    const rows = await prisma.employee.findMany({
      where: {
        AND: [
          where,
          {
            OR: [
              { name: { contains: q } },
              { empCode: { contains: q } },
              { email: { contains: q } },
              { workEmail: { contains: q } },
            ],
          },
        ],
      },
      select: {
        id: true,
        name: true,
        empCode: true,
        email: true,
        designation: true,
      },
      orderBy: { name: "asc" },
      take: LIMIT * 4,
    });
    const lq = q.toLowerCase();
    return rows
      .filter((r) =>
        [r.name, r.empCode, r.email || ""].some((v) =>
          v.toLowerCase().includes(lq)
        )
      )
      .slice(0, LIMIT)
      .map((r) => ({
        id: r.id,
        title: r.name,
        subtitle: [r.empCode, r.designation].filter(Boolean).join(" · "),
        href: `/my-profile?employeeId=${encodeURIComponent(r.id)}`,
      }));
  })();

  // ---- Invoices ----
  const invoicesP = (async () => {
    const genAcc = acc("/invoices", "generator");
    const raisedAcc = acc("/invoices", "raise-invoice");
    const canGen = ctx.isFullAccess || genAcc !== "NONE";
    const canRaised = ctx.isFullAccess || raisedAcc !== "NONE";
    if (!canGen && !canRaised) return [];
    const kinds: Record<string, unknown>[] = [];
    if (canGen) kinds.push({ kind: "GENERATED" });
    if (canRaised) {
      if (ctx.isFullAccess || isAllDataAccess(raisedAcc)) {
        kinds.push({ kind: "RAISED" });
      } else {
        kinds.push({
          kind: "RAISED",
          OR: [{ createdByUserId: ctx.userId }, { createdByEmail: ctx.userEmail }],
        });
      }
    }
    const rows = await prisma.workspaceInvoice.findMany({
      where: {
        AND: [
          { OR: kinds },
          {
            OR: [
              { invoiceNumber: { contains: q } },
              { recipientName: { contains: q } },
              { recipientCompany: { contains: q } },
            ],
          },
        ],
      },
      select: {
        id: true,
        kind: true,
        invoiceNumber: true,
        recipientName: true,
        grandTotal: true,
        status: true,
      },
      orderBy: { createdAt: "desc" },
      take: LIMIT,
    });
    return rows.map((r) => ({
      id: r.id,
      title: r.invoiceNumber,
      subtitle: `${r.recipientName} · ${r.status} · ${Math.round(r.grandTotal)}`,
      href:
        r.kind === "RAISED"
          ? `/invoices?tab=raise-invoice&q=${encodeURIComponent(r.invoiceNumber)}`
          : `/invoices?tab=generator&q=${encodeURIComponent(r.invoiceNumber)}`,
    }));
  })();

  // ---- Expenses ----
  const expensesP = (async () => {
    const a = acc("/stock", "expenses");
    if (!ctx.isFullAccess && a === "NONE") return [];
    const orgCtx = await getActiveOrganizationContext({ userId: ctx.userId });
    const activeOrg = {
      id: orgCtx.activePolicy.id,
      isDefault: Boolean(orgCtx.activePolicy.isDefault),
    };
    const rows = await prisma.stockExpense.findMany({
      where: {
        AND: [
          getScopedExpenseWhere(activeOrg),
          {
            OR: [
              { title: { contains: q } },
              { paidTo: { contains: q } },
              { billNumber: { contains: q } },
            ],
          },
        ],
      },
      select: { id: true, title: true, paidTo: true, amount: true, date: true },
      orderBy: [{ date: "desc" }],
      take: LIMIT,
    });
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      subtitle: `${r.paidTo} · ${r.date} · ${Math.round(r.amount)}`,
      href: `/stock?tab=expenses&q=${encodeURIComponent(r.title)}`,
    }));
  })();

  // ---- Stock items ----
  const stockP = (async () => {
    const a = acc("/stock", "inventory");
    if (!ctx.isFullAccess && a === "NONE") return [];
    const rows = await prisma.stockItem.findMany({
      where: {
        OR: [{ name: { contains: q } }, { sku: { contains: q } }],
      },
      select: { id: true, name: true, sku: true, quantity: true, unit: true },
      orderBy: { name: "asc" },
      take: LIMIT,
    });
    return rows.map((r) => ({
      id: r.id,
      title: r.name,
      subtitle: `${r.sku ? r.sku + " · " : ""}${r.quantity} ${r.unit}`,
      href: `/stock?tab=inventory&q=${encodeURIComponent(r.name)}`,
    }));
  })();

  const [employees, invoices, expenses, stock] = await Promise.all([
    employeesP,
    invoicesP,
    expensesP,
    stockP,
  ]);
  return NextResponse.json({ q, employees, invoices, expenses, stock });
}

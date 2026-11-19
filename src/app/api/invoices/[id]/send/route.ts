import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { getAccessContext } from "@/lib/server-access";
import { formatInvoiceMoney } from "@/lib/invoice-studio";
import {
  canRequestOnRoute,
  canWriteAllOnRoute,
  canWriteOnRoute,
  resolveCurrentRouteAccess,
} from "@/lib/rbac";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const existing = await prisma.workspaceInvoice.findUnique({
      where: { id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
    }

    const subTab =
      existing.kind === "RAISED" ? "raise-invoice" : "generator";
    const access = resolveCurrentRouteAccess(
      "/invoices",
      subTab,
      ctx.moduleAccess,
      ctx.role
    ).access;
    const isOwner =
      existing.createdByUserId === ctx.userId ||
      existing.createdByEmail === ctx.userEmail;
    const canSend =
      ctx.isFullAccess ||
      (existing.kind === "RAISED"
        ? canWriteAllOnRoute(access) || (canRequestOnRoute(access) && isOwner)
        : canWriteOnRoute(access));
    if (!canSend) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json();
    const mode =
      String(body.mode || "SEND").toUpperCase() === "REMINDER"
        ? "REMINDER"
        : "SEND";
    const recipientEmail = String(
      body.recipientEmail || existing.recipientEmail || ""
    ).trim();

    if (!recipientEmail) {
      return NextResponse.json(
        { error: "Recipient email address is required." },
        { status: 400 }
      );
    }

    const billerTitle = existing.billerCompany || existing.billerName;
    const recipientTitle =
      body.recipientName || existing.recipientCompany || existing.recipientName;
    const formattedTotal = formatInvoiceMoney(
      existing.grandTotal,
      existing.currency
    );

    const defaultSubject =
      mode === "REMINDER"
        ? `Payment / Action Reminder: Invoice ${existing.invoiceNumber} from ${billerTitle} (${formattedTotal})`
        : `Invoice ${existing.invoiceNumber} from ${billerTitle} — ${formattedTotal}`;

    const subject = String(body.subject || defaultSubject).trim();
    const defaultMessage =
      mode === "REMINDER"
        ? [
            `Hello ${recipientTitle},`,
            ``,
            `This is a gentle reminder regarding Invoice #${existing.invoiceNumber} issued on ${existing.issueDate} by ${billerTitle}.`,
            `Amount Total: ${formattedTotal}`,
            existing.dueDate ? `Due Date: ${existing.dueDate}` : "",
            `Current Status: ${existing.status}`,
            ``,
            `Please process payment or share confirmation at your earliest convenience.`,
            ``,
            `Regards,`,
            `${billerTitle}`,
          ]
            .filter(Boolean)
            .join("\n")
        : [
            `Hello ${recipientTitle},`,
            ``,
            `Please find attached Invoice #${existing.invoiceNumber} dated ${existing.issueDate} from ${billerTitle}.`,
            `Invoice Total: ${formattedTotal}`,
            existing.dueDate ? `Due Date: ${existing.dueDate}` : "",
            existing.subject ? `Subject: ${existing.subject}` : "",
            ``,
            `Thank you for your business.`,
            ``,
            `Regards,`,
            `${billerTitle}`,
          ]
            .filter(Boolean)
            .join("\n");

    const textBody = String(body.customMessage || defaultMessage).trim();
    const mailtoUrl = `mailto:${encodeURIComponent(
      recipientEmail
    )}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(
      textBody
    )}`;

    let sent = false;
    let provider = "MAILTO_AND_LOG";
    const resendKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.INVITE_FROM_EMAIL || "onboarding@resend.dev";
    if (resendKey) {
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: `${billerTitle} <${fromEmail}>`,
            to: [recipientEmail],
            subject,
            text: textBody,
          }),
        });
        if (res.ok) {
          sent = true;
          provider = "RESEND";
        }
      } catch (err) {
        console.warn("Resend invoice mail fallback:", err);
      }
    }

    let prevLog: Array<Record<string, unknown>> = [];
    try {
      prevLog = JSON.parse(existing.activityLogJson || "[]");
    } catch {
      prevLog = [];
    }
    prevLog.unshift({
      at: new Date().toISOString(),
      actor: ctx.userName,
      role: ctx.role,
      action: mode === "REMINDER" ? "SENT_REMINDER" : "SENT_ON_MAIL",
      note: `${
        mode === "REMINDER" ? "Reminder" : "Invoice"
      } dispatched to ${recipientEmail} (${provider})`,
    });

    const updated = await prisma.workspaceInvoice.update({
      where: { id },
      data: {
        lastSentAt:
          mode === "SEND" ? new Date() : existing.lastSentAt || new Date(),
        ...(mode === "REMINDER"
          ? {
              lastReminderAt: new Date(),
              reminderCount: existing.reminderCount + 1,
            }
          : {}),
        ...(existing.status === "DRAFT" && mode === "SEND"
          ? { status: "SENT" }
          : {}),
        activityLogJson: JSON.stringify(prevLog.slice(0, 30)),
      },
      include: {
        client: { select: { logoUrl: true } },
      },
    });

    return NextResponse.json({
      ok: true,
      sent,
      provider,
      mailtoUrl,
      subject,
      body: textBody,
      invoice: {
        ...updated,
        recipientLogo: updated.client?.logoUrl || null,
      },
    });
  } catch (err) {
    console.error("POST /api/invoices/[id]/send error:", err);
    return NextResponse.json(
      { error: "Failed to dispatch invoice notification." },
      { status: 500 }
    );
  }
}

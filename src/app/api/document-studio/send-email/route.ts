import { NextRequest, NextResponse } from "next/server";
import { ensureBootstrapped } from "@/lib/prisma";
import { getAccessContext } from "@/lib/server-access";
import { canWriteOnRoute, getSubItemAccess } from "@/lib/rbac";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function decodeHtmlDataUrl(raw: string): {
  html: string;
  base64: string;
  byteLength: number;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { html: "", base64: "", byteLength: 0 };
  }

  if (trimmed.startsWith("data:")) {
    const commaIdx = trimmed.indexOf(",");
    if (commaIdx !== -1) {
      const header = trimmed.slice(0, commaIdx);
      const payload = trimmed.slice(commaIdx + 1);
      if (/;base64/i.test(header)) {
        const buf = Buffer.from(payload, "base64");
        return {
          html: buf.toString("utf8"),
          base64: buf.toString("base64"),
          byteLength: buf.byteLength,
        };
      }
      let decoded = payload;
      try {
        decoded = decodeURIComponent(payload);
      } catch {
        decoded = payload;
      }
      const buf = Buffer.from(decoded, "utf8");
      return {
        html: decoded,
        base64: buf.toString("base64"),
        byteLength: buf.byteLength,
      };
    }
  }

  const buf = Buffer.from(trimmed, "utf8");
  return {
    html: trimmed,
    base64: buf.toString("base64"),
    byteLength: buf.byteLength,
  };
}

function parseCcList(rawCc: unknown): { emails: string[]; invalid: string[] } {
  if (!rawCc) return { emails: [], invalid: [] };
  const parts = Array.isArray(rawCc)
    ? rawCc.map((v) => String(v || "").trim()).filter(Boolean)
    : String(rawCc)
        .split(/[,;]+/)
        .map((v) => v.trim())
        .filter(Boolean);

  const emails: string[] = [];
  const invalid: string[] = [];
  for (const addr of parts) {
    if (EMAIL_RE.test(addr)) {
      emails.push(addr);
    } else {
      invalid.push(addr);
    }
  }
  return { emails, invalid };
}

export async function POST(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const studioAccess = getSubItemAccess(
    ctx.moduleAccess,
    "documents",
    "document-studio",
    ctx.role
  );
  const vaultAccess = getSubItemAccess(
    ctx.moduleAccess,
    "documents",
    "vault",
    ctx.role
  );
  const canSend =
    ctx.isFullAccess ||
    canWriteOnRoute(studioAccess) ||
    canWriteOnRoute(vaultAccess);

  if (!canSend) {
    return NextResponse.json(
      {
        error:
          "Your role does not have permission to send Document Studio emails.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const to = String(body.to || "").trim();
    const subject = String(body.subject || "").trim();
    const message = String(body.message || "").trim();
    const rawFileName = String(body.fileName || "document.html").trim();
    const fileName = rawFileName.replace(/[\r\n/\\]+/g, "_") || "document.html";
    const htmlDataUrl = String(body.htmlDataUrl || "");

    if (!to || !EMAIL_RE.test(to)) {
      return NextResponse.json(
        { error: "Please enter a valid recipient email address." },
        { status: 400 }
      );
    }

    const { emails: ccList, invalid: invalidCc } = parseCcList(body.cc);
    if (invalidCc.length > 0) {
      return NextResponse.json(
        {
          error: `Invalid CC email address: ${invalidCc.join(", ")}`,
        },
        { status: 400 }
      );
    }

    if (!subject) {
      return NextResponse.json(
        { error: "Email subject is required." },
        { status: 400 }
      );
    }

    const attachment = decodeHtmlDataUrl(htmlDataUrl);
    const textBody = message || `Please find attached ${fileName}.`;
    const htmlEmailBody = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; color: #0f172a;">
        <div style="border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px; background: #ffffff;">
          <p style="margin: 0; font-size: 14px; line-height: 1.65; color: #334155; white-space: pre-line;">${escapeHtml(
            textBody
          )}</p>
          <div style="margin-top: 20px; padding-top: 14px; border-top: 1px solid #f1f5f9; font-size: 12px; color: #64748b;">
            Attachment: <strong>${escapeHtml(fileName)}</strong>
          </div>
        </div>
      </div>
    `.trim();

    const mailtoParams = new URLSearchParams();
    if (ccList.length > 0) mailtoParams.set("cc", ccList.join(","));
    mailtoParams.set("subject", subject);
    mailtoParams.set("body", textBody);
    const mailtoUrl = `mailto:${encodeURIComponent(
      to
    )}?${mailtoParams.toString()}`;

    const resendKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.INVITE_FROM_EMAIL || "onboarding@resend.dev";
    const senderLabel = ctx.userName || "Document Studio";

    if (resendKey) {
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: `${senderLabel} <${fromEmail}>`,
            to: [to],
            ...(ccList.length > 0 ? { cc: ccList } : {}),
            subject,
            text: textBody,
            html: htmlEmailBody,
            ...(attachment.byteLength > 0
              ? {
                  attachments: [
                    {
                      filename: fileName,
                      content: attachment.base64,
                    },
                  ],
                }
              : {}),
          }),
        });

        if (res.ok) {
          return NextResponse.json({
            sent: true,
            mode: "smtp",
            message: `Email delivered to ${to}${
              ccList.length > 0 ? ` (CC: ${ccList.join(", ")})` : ""
            } with ${fileName} attached.`,
            mailtoUrl,
          });
        }
        console.warn(
          "Resend document-studio email returned non-OK status:",
          res.status
        );
      } catch (err) {
        console.warn("Resend document-studio email fallback to preview:", err);
      }
    }

    const sizeKb = Math.max(1, Math.round(attachment.byteLength / 1024));
    return NextResponse.json({
      sent: true,
      mode: "preview",
      message: `Prepared in preview mode for ${to}${
        ccList.length > 0 ? ` (CC: ${ccList.join(", ")})` : ""
      } with ${fileName} (${sizeKb} KB). Configure RESEND_API_KEY to send live emails directly, or open in your mail client.`,
      mailtoUrl,
    });
  } catch (err) {
    console.error("POST /api/document-studio/send-email error:", err);
    return NextResponse.json(
      { error: "Failed to process document email request." },
      { status: 500 }
    );
  }
}

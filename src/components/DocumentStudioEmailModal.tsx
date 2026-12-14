"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Mail,
  Paperclip,
  Send,
} from "lucide-react";
import ResponsiveModal from "@/components/ResponsiveModal";

export interface DocumentStudioEmailModalProps {
  open: boolean;
  onClose: () => void;
  defaultToEmail: string;
  recipientName: string;
  documentTitle: string;
  refNumber: string;
  organizationName: string;
  fileName: string;
  htmlDataUrl: string; // data:text/html;... or raw HTML
}

interface SendEmailResult {
  sent: boolean;
  mode: "smtp" | "preview";
  message: string;
  mailtoUrl?: string;
}

export function DocumentStudioEmailModal({
  open,
  onClose,
  defaultToEmail,
  recipientName,
  documentTitle,
  refNumber,
  organizationName,
  fileName,
  htmlDataUrl,
}: DocumentStudioEmailModalProps) {
  const [to, setTo] = useState("");
  const [cc, setCc] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<SendEmailResult | null>(null);

  useEffect(() => {
    if (!open) return;

    const cleanOrg = organizationName.trim() || "Organization";
    const cleanTitle = documentTitle.trim() || "Official Document";
    const cleanRef = refNumber.trim();
    const cleanRecipient = recipientName.trim() || "Team Member";

    setTo(defaultToEmail.trim());
    setCc("");
    setSubject(
      cleanRef
        ? `${cleanTitle} (${cleanRef}) — ${cleanOrg}`
        : `${cleanTitle} — ${cleanOrg}`
    );
    setMessage(
      [
        `Hello ${cleanRecipient},`,
        ``,
        `Please find attached "${cleanTitle}"${
          cleanRef ? ` (Ref: ${cleanRef})` : ""
        } issued by ${cleanOrg}.`,
        ``,
        `Please review the attached document and let us know if you have any questions.`,
        ``,
        `Best regards,`,
        `${cleanOrg}`,
      ].join("\n")
    );
    setError("");
    setResult(null);
  }, [
    open,
    defaultToEmail,
    recipientName,
    documentTitle,
    refNumber,
    organizationName,
  ]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setError("");
    setResult(null);

    try {
      const res = await fetch("/api/document-studio/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: to.trim(),
          cc: cc.trim() || undefined,
          subject: subject.trim(),
          message: message.trim(),
          fileName: fileName.trim() || "document.html",
          htmlDataUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to send document email.");
        return;
      }

      setResult({
        sent: Boolean(data.sent),
        mode: data.mode === "smtp" ? "smtp" : "preview",
        message: data.message || "Email dispatched successfully.",
        mailtoUrl: typeof data.mailtoUrl === "string" ? data.mailtoUrl : undefined,
      });
    } catch {
      setError("Network error while sending email. Please try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      size="md"
      title={
        <span className="inline-flex items-center gap-2">
          <Mail className="w-4 h-4 text-indigo-600" />
          <span>Send Document via Email</span>
        </span>
      }
      subtitle={
        [documentTitle, refNumber ? `Ref: ${refNumber}` : ""]
          .filter(Boolean)
          .join(" • ") || undefined
      }
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            {result ? "Done" : "Cancel"}
          </button>
          <button
            type="submit"
            form="document-studio-email-form"
            disabled={sending}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{sending ? "Sending..." : "Send Email"}</span>
          </button>
        </>
      }
    >
      <form
        id="document-studio-email-form"
        onSubmit={handleSubmit}
        className="space-y-4"
      >
        <div>
          <label
            htmlFor="doc-studio-email-to"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Recipient Email *
          </label>
          <input
            id="doc-studio-email-to"
            type="email"
            required
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="recipient@company.com"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>

        <div>
          <label
            htmlFor="doc-studio-email-cc"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            CC (Optional)
          </label>
          <input
            id="doc-studio-email-cc"
            type="text"
            value={cc}
            onChange={(e) => setCc(e.target.value)}
            placeholder="hr@company.com, manager@company.com"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>

        <div>
          <label
            htmlFor="doc-studio-email-subject"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Subject *
          </label>
          <input
            id="doc-studio-email-subject"
            type="text"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Document subject"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>

        <div>
          <label
            htmlFor="doc-studio-email-message"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Email Message
          </label>
          <textarea
            id="doc-studio-email-message"
            rows={5}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs leading-relaxed text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>

        <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 shrink-0">
              <Paperclip className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500">
                Attached Document
              </div>
              <div className="text-xs font-semibold text-slate-800 truncate">
                {fileName || "document.html"}
              </div>
            </div>
          </div>
          <span className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white border border-slate-200 text-slate-600">
            HTML Attachment
          </span>
        </div>

        {error && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {result && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs space-y-2">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="flex items-center gap-2 font-semibold">
                  <span>
                    {result.mode === "smtp"
                      ? "Email Sent Successfully"
                      : "Email Ready (Preview Mode)"}
                  </span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide bg-emerald-100 text-emerald-800">
                    {result.mode}
                  </span>
                </div>
                <p className="text-emerald-800 leading-relaxed">
                  {result.message}
                </p>
              </div>
            </div>

            {result.mode === "preview" && result.mailtoUrl && (
              <div className="pt-1">
                <a
                  href={result.mailtoUrl}
                  data-ro-keep="true"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-900 font-semibold hover:bg-emerald-100 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open in Email App</span>
                </a>
              </div>
            )}
          </div>
        )}
      </form>
    </ResponsiveModal>
  );
}

export default DocumentStudioEmailModal;

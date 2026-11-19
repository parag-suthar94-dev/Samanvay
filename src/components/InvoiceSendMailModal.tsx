"use client";

import React, { useEffect, useState } from "react";
import {
  Bell,
  CheckCircle2,
  Download,
  ExternalLink,
  Mail,
  Send,
  X,
} from "lucide-react";
import {
  formatInvoiceMoney,
  type InvoiceRecordData,
} from "@/lib/invoice-studio";
import { downloadWorkspaceInvoiceAsPdf } from "@/components/InvoiceSheetPreview";
import InfoTooltip from "@/components/InfoTooltip";

interface InvoiceSendMailModalProps {
  invoice: InvoiceRecordData | null;
  mode: "SEND" | "REMINDER";
  onClose: () => void;
  onDispatched: (updated: InvoiceRecordData) => void;
}

export default function InvoiceSendMailModal({
  invoice,
  mode,
  onClose,
  onDispatched,
}: InvoiceSendMailModalProps) {
  const [recipientEmail, setRecipientEmail] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [subject, setSubject] = useState("");
  const [customMessage, setCustomMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    sent: boolean;
    provider: string;
    mailtoUrl: string;
  } | null>(null);

  useEffect(() => {
    if (!invoice) return;
    setError("");
    setResult(null);
    const rEmail = invoice.recipientEmail || "";
    const rName = invoice.recipientCompany || invoice.recipientName || "";
    const bTitle = invoice.billerCompany || invoice.billerName;
    const totalStr = formatInvoiceMoney(invoice.grandTotal, invoice.currency);

    setRecipientEmail(rEmail);
    setRecipientName(rName);
    setSubject(
      mode === "REMINDER"
        ? `Payment / Action Reminder: Invoice ${invoice.invoiceNumber} from ${bTitle} (${totalStr})`
        : `Invoice ${invoice.invoiceNumber} from ${bTitle} — ${totalStr}`
    );
    setCustomMessage(
      mode === "REMINDER"
        ? [
            `Hello ${rName},`,
            ``,
            `This is a gentle reminder regarding Invoice #${invoice.invoiceNumber} dated ${invoice.issueDate} from ${bTitle}.`,
            `Amount Total: ${totalStr}`,
            invoice.dueDate ? `Due Date: ${invoice.dueDate}` : "",
            `Current Status: ${invoice.status}`,
            ``,
            `Please process payment or update the status at your earliest convenience.`,
            ``,
            `Regards,`,
            `${bTitle}`,
          ]
            .filter(Boolean)
            .join("\n")
        : [
            `Hello ${rName},`,
            ``,
            `Please find attached Invoice #${invoice.invoiceNumber} issued on ${invoice.issueDate} by ${bTitle}.`,
            `Total Amount: ${totalStr}`,
            invoice.dueDate ? `Due Date: ${invoice.dueDate}` : "",
            ``,
            `Thank you for your business.`,
            ``,
            `Regards,`,
            `${bTitle}`,
          ]
            .filter(Boolean)
            .join("\n")
    );
  }, [invoice, mode]);

  if (!invoice || !invoice.id) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!invoice?.id) return;
    setSending(true);
    setError("");
    try {
      const res = await fetch(`/api/invoices/${invoice.id}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          recipientEmail,
          recipientName,
          subject,
          customMessage,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to send notification.");
        return;
      }
      setResult({
        sent: Boolean(data.sent),
        provider: data.provider || "MAILTO_AND_LOG",
        mailtoUrl: data.mailtoUrl,
      });
      if (data.invoice) onDispatched(data.invoice);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            {mode === "REMINDER" ? (
              <Bell className="w-5 h-5 text-amber-600" />
            ) : (
              <Mail className="w-5 h-5 text-indigo-600" />
            )}
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="text-base font-bold text-slate-900">
                  {mode === "REMINDER"
                    ? "Send Invoice Reminder"
                    : "Send Invoice on Mail"}
                </h3>
                <InfoTooltip content="Dispatches an email notification (via Resend if configured or mailto client) and logs the timestamp & reminder count in invoice history." />
              </div>
              <p className="text-xs text-slate-500">
                #{invoice.invoiceNumber} •{" "}
                {formatInvoiceMoney(invoice.grandTotal, invoice.currency)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Recipient Email *
              </label>
              <input
                required
                type="email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="accounts@recipient.com"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Recipient Name
              </label>
              <input
                type="text"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Email Subject
            </label>
            <input
              required
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-medium"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Message Body
            </label>
            <textarea
              rows={6}
              required
              value={customMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs leading-relaxed"
            />
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {error}
            </div>
          )}

          {result && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs space-y-2">
              <div className="flex items-center gap-2 font-bold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {result.sent
                    ? "Email sent directly & recorded in invoice history!"
                    : "Notification logged in invoice history! Open your email client below if attaching PDF manually."}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={result.mailtoUrl}
                  data-ro-keep="true"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-900 font-bold hover:bg-emerald-100"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open in Email App</span>
                </a>
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={() => downloadWorkspaceInvoiceAsPdf(invoice)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold hover:bg-indigo-700 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF to Attach</span>
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              data-ro-keep="true"
              onClick={() => downloadWorkspaceInvoiceAsPdf(invoice)}
              className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-indigo-600" />
              <span>Download Invoice PDF</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={sending}
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                  mode === "REMINDER"
                    ? "bg-amber-600 hover:bg-amber-700"
                    : "bg-indigo-600 hover:bg-indigo-700"
                }`}
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {sending
                    ? "Sending..."
                    : mode === "REMINDER"
                    ? "Send Reminder Now"
                    : "Send Email"}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

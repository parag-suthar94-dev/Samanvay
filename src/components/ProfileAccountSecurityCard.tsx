"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Send,
  ShieldCheck,
  XCircle,
} from "lucide-react";

interface AccountSummary {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  lastLoginAt: string | null;
  employeeId: string | null;
  workEmail: string | null;
  personalEmail: string | null;
}

interface PendingEmailReq {
  id: string;
  currentEmail: string;
  requestedEmail: string;
  syncWorkEmail: boolean;
  syncPersonalEmail: boolean;
  reason: string;
  createdAt: string;
}

interface RecentEmailDecision {
  id: string;
  title: string;
  status: string;
  previousEmail: string;
  requestedEmail: string;
  reviewedBy: string | null;
  reviewedByRole: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export function ProfileAccountSecurityCard({
  focusTarget,
  onFocusHandled,
  isInspectingOtherEmployee = false,
  onAfterChange,
}: {
  focusTarget?: "email" | "password" | null;
  onFocusHandled?: () => void;
  isInspectingOtherEmployee?: boolean;
  onAfterChange?: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [pendingEmailRequest, setPendingEmailRequest] =
    useState<PendingEmailReq | null>(null);
  const [recentDecisions, setRecentDecisions] = useState<RecentEmailDecision[]>(
    []
  );

  // Email change form state
  const [newEmail, setNewEmail] = useState("");
  const [emailCurrentPassword, setEmailCurrentPassword] = useState("");
  const [showEmailPw, setShowEmailPw] = useState(false);
  const [syncWorkEmail, setSyncWorkEmail] = useState(true);
  const [syncPersonalEmail, setSyncPersonalEmail] = useState(false);
  const [emailReason, setEmailReason] = useState("");
  const [emailSubmitting, setEmailSubmitting] = useState(false);
  const [emailMsg, setEmailMsg] = useState("");
  const [emailErr, setEmailErr] = useState("");

  // Password change form state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurPw, setShowCurPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfPw, setShowConfPw] = useState(false);
  const [pwSubmitting, setPwSubmitting] = useState(false);
  const [pwMsg, setPwMsg] = useState("");
  const [pwErr, setPwErr] = useState("");

  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const passwordInputRef = useRef<HTMLInputElement | null>(null);

  const loadSecurityInfo = useCallback(async () => {
    try {
      const res = await fetch("/api/my-profile/security", {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setAccount(data.account || null);
        setPendingEmailRequest(data.pendingEmailRequest || null);
        setRecentDecisions(
          Array.isArray(data.recentEmailDecisions)
            ? data.recentEmailDecisions
            : []
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSecurityInfo();
    const onRefresh = () => {
      loadSecurityInfo();
    };
    window.addEventListener("opspulse:session-refresh", onRefresh);
    return () => {
      window.removeEventListener("opspulse:session-refresh", onRefresh);
    };
  }, [loadSecurityInfo]);

  useEffect(() => {
    if (!focusTarget) return;
    const t = setTimeout(() => {
      if (focusTarget === "email") {
        emailInputRef.current?.focus();
      } else if (focusTarget === "password") {
        passwordInputRef.current?.focus();
      }
      onFocusHandled?.();
    }, 120);
    return () => clearTimeout(t);
  }, [focusTarget, onFocusHandled]);

  const pwChecks = useMemo(() => {
    const minLen = newPassword.length >= 8;
    const hasLetterAndNum =
      /[A-Za-z]/.test(newPassword) && /[0-9]/.test(newPassword);
    const hasUpperLower =
      /[A-Z]/.test(newPassword) && /[a-z]/.test(newPassword);
    const hasSymbolOrLong =
      /[^A-Za-z0-9]/.test(newPassword) || newPassword.length >= 12;
    const matches = Boolean(newPassword) && newPassword === confirmPassword;

    let score = 0;
    if (minLen) score += 1;
    if (hasLetterAndNum) score += 1;
    if (hasUpperLower) score += 1;
    if (hasSymbolOrLong) score += 1;

    const label =
      !newPassword
        ? ""
        : score <= 1
        ? "Weak"
        : score === 2
        ? "Fair"
        : score === 3
        ? "Good"
        : "Strong";

    return {
      minLen,
      hasLetterAndNum,
      matches,
      score,
      label,
    };
  }, [newPassword, confirmPassword]);

  async function handleEmailChangeSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isInspectingOtherEmployee) return;
    setEmailErr("");
    setEmailMsg("");
    setEmailSubmitting(true);
    try {
      const res = await fetch("/api/my-profile/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REQUEST_EMAIL_CHANGE",
          newEmail: newEmail.trim().toLowerCase(),
          currentPassword: emailCurrentPassword,
          syncWorkEmail,
          syncPersonalEmail,
          reason: emailReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEmailErr(data.error || "Could not submit email change request.");
      } else {
        setEmailMsg(
          data.message ||
            "Login email change request submitted for Admin/Manager approval."
        );
        setNewEmail("");
        setEmailCurrentPassword("");
        setEmailReason("");
        await loadSecurityInfo();
        window.dispatchEvent(new Event("opspulse:session-refresh"));
        onAfterChange?.();
      }
    } catch {
      setEmailErr("Network error while submitting email change request.");
    } finally {
      setEmailSubmitting(false);
    }
  }

  async function handleCancelPendingEmail() {
    if (!pendingEmailRequest || isInspectingOtherEmployee) return;
    setEmailErr("");
    setEmailMsg("");
    setEmailSubmitting(true);
    try {
      const res = await fetch("/api/my-profile/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CANCEL_EMAIL_CHANGE",
          requestId: pendingEmailRequest.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEmailErr(data.error || "Failed to cancel pending email request.");
      } else {
        setEmailMsg(data.message || "Pending email change request cancelled.");
        await loadSecurityInfo();
        window.dispatchEvent(new Event("opspulse:session-refresh"));
        onAfterChange?.();
      }
    } catch {
      setEmailErr("Network error while cancelling email change request.");
    } finally {
      setEmailSubmitting(false);
    }
  }

  async function handlePasswordChangeSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isInspectingOtherEmployee) return;
    setPwErr("");
    setPwMsg("");
    setPwSubmitting(true);
    try {
      const res = await fetch("/api/my-profile/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CHANGE_PASSWORD",
          currentPassword,
          newPassword,
          confirmPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPwErr(data.error || "Failed to update password.");
      } else {
        setPwMsg(data.message || "Your password has been updated securely.");
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        onAfterChange?.();
      }
    } catch {
      setPwErr("Network error while updating password.");
    } finally {
      setPwSubmitting(false);
    }
  }

  return (
    <div
      id="account-security"
      className="bg-white rounded-2xl border border-indigo-200/80 shadow-2xs overflow-hidden"
    >
      <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-indigo-600" />
            <span>Login Email &amp; Password Security</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Request a portal login email change (requires Admin, Manager, or authorized approver) or update your own password securely.
          </p>
        </div>

        {account && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-full bg-white border border-slate-200 font-semibold text-slate-700 font-mono whitespace-nowrap">
              {account.email}
            </span>
            <span className="px-2 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold uppercase text-[10px] whitespace-nowrap">
              {account.role}
            </span>
          </div>
        )}
      </div>

      {isInspectingOtherEmployee && (
        <div className="mx-6 mt-5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            <b>Admin Preview Mode Active:</b> You are currently previewing another employee&apos;s profile above. Login Email &amp; Password actions here apply strictly to your own signed-in account (<b>{account?.email}</b>). Switch the preview bar back to your own employee record to edit your login email or password.
          </span>
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500">
          Loading account security settings...
        </div>
      ) : (
        <div className="p-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* PANEL 1: REQUEST LOGIN EMAIL CHANGE */}
          <div className="min-w-0 rounded-2xl border border-slate-200 bg-slate-50/50 p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Mail className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>Change Login Email</span>
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Submitting a new email raises an approval request to Admin, Manager, or an authorized approver.
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold uppercase whitespace-nowrap shrink-0">
                Requires Approval
              </span>
            </div>

            {emailErr && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{emailErr}</span>
              </div>
            )}

            {emailMsg && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{emailMsg}</span>
              </div>
            )}

            {pendingEmailRequest ? (
              <div className="p-4 rounded-xl bg-amber-50/90 border border-amber-200 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-amber-950 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-amber-600" />
                    <span>Pending Email Change Request</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-200/80 text-amber-900 text-[10px] font-bold uppercase">
                    Pending Approval
                  </span>
                </div>
                <div className="bg-white/80 rounded-lg border border-amber-200/80 p-3 space-y-1">
                  <div>
                    <span className="text-slate-500">Current Email:</span>{" "}
                    <b className="font-mono text-slate-800">
                      {pendingEmailRequest.currentEmail}
                    </b>
                  </div>
                  <div>
                    <span className="text-slate-500">Requested Email:</span>{" "}
                    <b className="font-mono text-indigo-700">
                      {pendingEmailRequest.requestedEmail}
                    </b>
                  </div>
                  {pendingEmailRequest.reason && (
                    <div>
                      <span className="text-slate-500">Reason:</span>{" "}
                      <span className="text-slate-800">
                        {pendingEmailRequest.reason}
                      </span>
                    </div>
                  )}
                  <div className="text-[11px] text-slate-500 pt-0.5">
                    Profile sync:{" "}
                    {[
                      pendingEmailRequest.syncWorkEmail ? "Work Email" : null,
                      pendingEmailRequest.syncPersonalEmail
                        ? "Personal Email"
                        : null,
                    ]
                      .filter(Boolean)
                      .join(", ") || "Login account only"}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-amber-800">
                    Your current email stays active until approved.
                  </span>
                  <button
                    type="button"
                    disabled={emailSubmitting || isInspectingOtherEmployee}
                    onClick={handleCancelPendingEmail}
                    className="h-8 px-3 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-semibold inline-flex items-center justify-center whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 transition"
                  >
                    {emailSubmitting ? "Cancelling..." : "Cancel Request"}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleEmailChangeSubmit} className="space-y-3">
                <div className="min-w-0">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    New Login Email *
                  </label>
                  <input
                    ref={emailInputRef}
                    type="email"
                    required
                    disabled={isInspectingOtherEmployee}
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="new.email@company.com"
                    className="h-10 w-full min-w-0 px-3.5 rounded-xl border border-indigo-200 hover:border-indigo-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-400 disabled:opacity-60 transition"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Verify Current Password *
                  </label>
                  <div className="relative">
                    <input
                      type={showEmailPw ? "text" : "password"}
                      required
                      disabled={isInspectingOtherEmployee}
                      value={emailCurrentPassword}
                      onChange={(e) => setEmailCurrentPassword(e.target.value)}
                      placeholder="Enter current password to confirm"
                      className="h-10 w-full min-w-0 px-3.5 pr-10 rounded-xl border border-indigo-200 hover:border-indigo-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-400 disabled:opacity-60 transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEmailPw((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-indigo-600 shrink-0 cursor-pointer transition"
                      tabIndex={-1}
                    >
                      {showEmailPw ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {account?.employeeId && (
                  <div className="space-y-1.5 pt-0.5">
                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={isInspectingOtherEmployee}
                        checked={syncWorkEmail}
                        onChange={(e) => setSyncWorkEmail(e.target.checked)}
                        className="rounded border-indigo-300 accent-indigo-600 focus:ring-indigo-500"
                      />
                      <span>
                        Also update <b>Work Email</b> on Employee Profile
                        {account.workEmail ? ` (${account.workEmail})` : ""}
                      </span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={isInspectingOtherEmployee}
                        checked={syncPersonalEmail}
                        onChange={(e) => setSyncPersonalEmail(e.target.checked)}
                        className="rounded border-indigo-300 accent-indigo-600 focus:ring-indigo-500"
                      />
                      <span>
                        Also update <b>Personal Email</b> on Employee Profile
                        {account.personalEmail
                          ? ` (${account.personalEmail})`
                          : ""}
                      </span>
                    </label>
                  </div>
                )}

                <div className="min-w-0">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Reason / Note for Approver
                  </label>
                  <input
                    type="text"
                    disabled={isInspectingOtherEmployee}
                    value={emailReason}
                    onChange={(e) => setEmailReason(e.target.value)}
                    placeholder="e.g. Updating to new company email ID"
                    className="h-10 w-full min-w-0 px-3.5 rounded-xl border border-indigo-200 hover:border-indigo-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-400 disabled:opacity-60 transition"
                  />
                </div>

                <button
                  type="submit"
                  disabled={emailSubmitting || isInspectingOtherEmployee}
                  className="w-full h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer shadow-xs transition"
                >
                  <Send className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {emailSubmitting
                      ? "Submitting Request..."
                      : "Request Email Change for Approval"}
                  </span>
                </button>
              </form>
            )}

            {recentDecisions.length > 0 && (
              <div className="pt-2 border-t border-slate-200/70 space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Recent Email Request History
                </div>
                {recentDecisions.slice(0, 3).map((dec) => {
                  const rejected = dec.status === "REJECTED";
                  return (
                    <div
                      key={dec.id}
                      className={`px-3 py-2 rounded-xl border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                        rejected
                          ? "bg-rose-50/70 border-rose-200 text-rose-900"
                          : "bg-emerald-50/70 border-emerald-200 text-emerald-900"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold truncate font-mono">
                          {dec.requestedEmail || dec.title}
                        </div>
                        {dec.reviewedBy && (
                          <div className="text-[10px] opacity-80">
                            {rejected ? "Rejected" : "Approved"} by{" "}
                            {dec.reviewedBy}
                            {dec.reviewNote ? ` — "${dec.reviewNote}"` : ""}
                          </div>
                        )}
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-white border border-current/20">
                        {dec.status}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* PANEL 2: INSTANT SECURE PASSWORD CHANGE */}
          <div className="min-w-0 rounded-2xl border border-slate-200 bg-slate-50/50 p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>Change Password Securely</span>
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Update your own portal password immediately with bcrypt hashing and current-password verification.
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold uppercase whitespace-nowrap shrink-0">
                Self-Service • Instant
              </span>
            </div>

            {pwErr && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{pwErr}</span>
              </div>
            )}

            {pwMsg && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{pwMsg}</span>
              </div>
            )}

            <form onSubmit={handlePasswordChangeSubmit} className="space-y-3">
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Current Password *
                </label>
                <div className="relative">
                  <input
                    ref={passwordInputRef}
                    type={showCurPw ? "text" : "password"}
                    required
                    disabled={isInspectingOtherEmployee}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter current password"
                    className="h-10 w-full min-w-0 px-3.5 pr-10 rounded-xl border border-indigo-200 hover:border-indigo-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-400 disabled:opacity-60 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurPw((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-indigo-600 shrink-0 cursor-pointer transition"
                    tabIndex={-1}
                  >
                    {showCurPw ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  New Password *
                </label>
                <div className="relative">
                  <input
                    type={showNewPw ? "text" : "password"}
                    required
                    disabled={isInspectingOtherEmployee}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 8 chars, include letter & number"
                    className="h-10 w-full min-w-0 px-3.5 pr-10 rounded-xl border border-indigo-200 hover:border-indigo-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-400 disabled:opacity-60 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPw((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-indigo-600 shrink-0 cursor-pointer transition"
                    tabIndex={-1}
                  >
                    {showNewPw ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>

                {/* Strength Meter */}
                {newPassword && (
                  <div className="mt-2 space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4].map((seg) => (
                        <div
                          key={seg}
                          className={`h-1.5 flex-1 rounded-full transition ${
                            pwChecks.score >= seg
                              ? pwChecks.score <= 1
                                ? "bg-rose-500"
                                : pwChecks.score === 2
                                ? "bg-amber-500"
                                : pwChecks.score === 3
                                ? "bg-sky-500"
                                : "bg-emerald-500"
                              : "bg-slate-200"
                          }`}
                        />
                      ))}
                      <span className="text-[10px] font-bold text-slate-600 ml-1">
                        {pwChecks.label}
                      </span>
                    </div>
                  </div>
                )}

                <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] font-semibold">
                  <span
                    className={`px-2 py-0.5 rounded-full border ${
                      pwChecks.minLen
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-white text-slate-500 border-slate-200"
                    }`}
                  >
                    {pwChecks.minLen ? "✓" : "•"} 8+ characters
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full border ${
                      pwChecks.hasLetterAndNum
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-white text-slate-500 border-slate-200"
                    }`}
                  >
                    {pwChecks.hasLetterAndNum ? "✓" : "•"} Letter &amp; Number
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full border ${
                      pwChecks.matches
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-white text-slate-500 border-slate-200"
                    }`}
                  >
                    {pwChecks.matches ? "✓" : "•"} Passwords match
                  </span>
                </div>
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Confirm New Password *
                </label>
                <div className="relative">
                  <input
                    type={showConfPw ? "text" : "password"}
                    required
                    disabled={isInspectingOtherEmployee}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="h-10 w-full min-w-0 px-3.5 pr-10 rounded-xl border border-indigo-200 hover:border-indigo-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-400 disabled:opacity-60 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfPw((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-indigo-600 shrink-0 cursor-pointer transition"
                    tabIndex={-1}
                  >
                    {showConfPw ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={pwSubmitting || isInspectingOtherEmployee}
                className="w-full h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer shadow-xs transition"
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {pwSubmitting ? "Updating Password..." : "Change Password Securely"}
                </span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Cloud,
  KeyRound,
  Lock,
  Power,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Unlock,
} from "lucide-react";

interface DemoControlStatePayload {
  enabled: boolean;
  pausedMessage: string;
  hasCustomPin: boolean;
  updatedBy: string;
  updatedAt: string;
  isAdminSession: boolean;
}

export default function DemoControlPage() {
  const [state, setState] = useState<DemoControlStatePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [authMode, setAuthMode] = useState<"PIN" | "ADMIN">("ADMIN");
  const [pin, setPin] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [pausedMessageDraft, setPausedMessageDraft] = useState("");
  const [newPinDraft, setNewPinDraft] = useState("");
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/demo-control", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as DemoControlStatePayload;
        setState(data);
        setPausedMessageDraft(data.pausedMessage || "");
        if (data.hasCustomPin && !data.isAdminSession) {
          setAuthMode("PIN");
        }
      }
    } catch {
      setNotice({ type: "error", text: "Failed to load Demo Control state." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  async function submitUpdate(payload: Record<string, unknown>, successMsg: string) {
    setSaving(true);
    setNotice(null);
    try {
      const body: Record<string, unknown> = { ...payload };
      if (!state?.isAdminSession) {
        if (authMode === "PIN" && pin.trim()) {
          body.pin = pin.trim();
        } else if (email.trim() && password) {
          body.email = email.trim().toLowerCase();
          body.password = password;
        }
      }

      const res = await fetch("/api/demo-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error || "Authorization failed. Check your Admin login or Demo PIN.",
        });
        return;
      }

      if (data.state) {
        setState({
          ...data.state,
          isAdminSession: Boolean(state?.isAdminSession || data.isAdminSession),
        });
        setPausedMessageDraft(data.state.pausedMessage || "");
      }
      setNewPinDraft("");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      }
      setNotice({ type: "success", text: successMsg });
    } catch {
      setNotice({ type: "error", text: "Network error while updating Demo state." });
    } finally {
      setSaving(false);
    }
  }

  const isLive = state?.enabled !== false;

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0F1035] via-[#181240] to-[#38286E] p-4 sm:p-8 flex items-center justify-center">
      <div className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-[#E2E8F0] overflow-hidden">
        <div
          style={{ backgroundImage: "var(--samanvay-gradient)" }}
          className="h-1.5 w-full"
        />
        {/* Header */}
        <div
          className={`px-6 py-5 border-b flex flex-wrap items-center justify-between gap-3 ${
            isLive
              ? "bg-emerald-50/90 border-emerald-200/80"
              : "bg-rose-50/90 border-rose-200/80"
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white border border-slate-200 p-1.5 flex items-center justify-center shadow-xs shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/samanvay-icon.png"
                alt="Samanvay"
                className="max-h-full max-w-full object-contain"
              />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-samanvay-heading text-lg font-extrabold uppercase text-[#181240]">
                  SAMANVAY • Demo Remote
                </h1>
                <span
                  data-testid="demo-status-badge"
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider ${
                    isLive
                      ? "bg-[#1CA39E] text-white"
                      : "bg-rose-600 text-white"
                  }`}
                >
                  {loading ? "Loading..." : isLive ? "Demo ON" : "Demo OFF"}
                </span>
              </div>
              <p className="text-xs text-[#4A5568] mt-0.5">
                Turn Samanvay live demo access ON or OFF from any phone, tablet, or browser.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadState}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Status Summary Banner */}
          <div
            className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              isLive
                ? "border-emerald-200 bg-emerald-50/50"
                : "border-rose-200 bg-rose-50/50"
            }`}
          >
            <div className="flex items-start gap-3">
              {isLive ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="text-sm font-bold text-slate-900">
                  {isLive
                    ? "Visitors Can Sign In & Explore Demo"
                    : "Demo Is Currently Paused for Visitors"}
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  {isLive
                    ? "All non-admin accounts (Manager, Employee, Accountant) can log in normally."
                    : "Non-admin accounts are blocked at Sign In & API routes with your paused banner. Admin access always stays open."}
                </p>
                {state?.updatedAt && state.updatedAt !== new Date(0).toISOString() && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Last updated by <b>{state.updatedBy}</b> at{" "}
                    {new Date(state.updatedAt).toLocaleString()}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              data-testid="demo-toggle-btn"
              disabled={loading || saving}
              onClick={() =>
                submitUpdate(
                  { enabled: !isLive },
                  !isLive
                    ? "Demo is now LIVE (ON) — visitors can access the portal."
                    : "Demo is now PAUSED (OFF) — visitor accounts are locked."
                )
              }
              className={`px-5 py-3 rounded-2xl text-sm font-bold text-white shadow-md flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-60 transition ${
                isLive
                  ? "bg-rose-600 hover:bg-rose-700"
                  : "bg-emerald-600 hover:bg-emerald-700"
              }`}
            >
              <Power className="w-4 h-4" />
              <span>{isLive ? "Turn Demo OFF" : "Turn Demo ON"}</span>
            </button>
          </div>

          {notice && (
            <div
              data-testid="demo-control-notice"
              className={`rounded-2xl border px-4 py-3 text-xs font-semibold ${
                notice.type === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-rose-50 border-rose-200 text-rose-800"
              }`}
            >
              {notice.text}
            </div>
          )}

          {/* Authorization Block (only when not logged in as ADMIN) */}
          {state?.isAdminSession ? (
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 px-4 py-3 flex items-center gap-2.5 text-xs text-indigo-900">
              <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>
                Unlocked automatically via your signed-in <b>Admin</b> session.
              </span>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Owner Verification Required to Toggle or Edit</span>
                </div>
                <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setAuthMode("ADMIN")}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                      authMode === "ADMIN"
                        ? "bg-indigo-600 text-white"
                        : "text-slate-600"
                    }`}
                  >
                    Admin Login
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthMode("PIN")}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                      authMode === "PIN"
                        ? "bg-indigo-600 text-white"
                        : "text-slate-600"
                    }`}
                  >
                    Quick PIN
                  </button>
                </div>
              </div>

              {authMode === "ADMIN" ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Admin Email
                    </label>
                    <input
                      type="email"
                      data-testid="demo-auth-email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@office.com"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Admin Password
                    </label>
                    <input
                      type="password"
                      data-testid="demo-auth-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter admin password"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1 flex items-center gap-1">
                    <KeyRound className="w-3 h-3 text-indigo-600" />
                    <span>Quick Demo PIN</span>
                  </label>
                  <input
                    type="password"
                    data-testid="demo-auth-pin"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder={
                      state?.hasCustomPin
                        ? "Enter your Quick Demo PIN"
                        : "No custom PIN set yet — unlock via Admin Login first"
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                  />
                </div>
              )}
            </div>
          )}

          {/* Custom Offline Message & Quick PIN Configuration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-slate-200 p-4 space-y-2.5">
              <label className="block text-xs font-bold text-slate-800">
                Visitor Paused Message
              </label>
              <textarea
                rows={3}
                data-testid="demo-paused-message"
                value={pausedMessageDraft}
                onChange={(e) => setPausedMessageDraft(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs resize-none"
                placeholder="Shown on login page when Demo is OFF..."
              />
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  submitUpdate(
                    { pausedMessage: pausedMessageDraft },
                    "Saved visitor paused message."
                  )
                }
                className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                Save Message
              </button>
            </div>

            <div className="rounded-2xl border border-slate-200 p-4 space-y-2.5">
              <label className="block text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-indigo-600" />
                <span>Mobile Quick-Toggle PIN</span>
              </label>
              <p className="text-[11px] text-slate-500">
                {state?.hasCustomPin
                  ? "Custom Quick PIN is active. Enter a new PIN below to change it."
                  : "Set a 4+ character PIN to toggle the demo in 1 tap on your phone without typing full Admin email."}
              </p>
              <input
                type="password"
                value={newPinDraft}
                onChange={(e) => setNewPinDraft(e.target.value)}
                placeholder="Enter new 4+ char Quick PIN"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={saving || newPinDraft.trim().length < 4}
                  onClick={() =>
                    submitUpdate(
                      { newPin: newPinDraft.trim() },
                      "Quick Demo PIN updated."
                    )
                  }
                  className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Unlock className="w-3 h-3" />
                  <span>Save Quick PIN</span>
                </button>
                {state?.hasCustomPin && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      submitUpdate(
                        { clearPin: true },
                        "Custom Quick PIN cleared."
                      )
                    }
                    className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    Clear PIN
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Cloud Server Pause/Resume Info */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 space-y-1.5">
            <div className="font-bold text-slate-800 flex items-center gap-1.5">
              <Cloud className="w-4 h-4 text-indigo-600" />
              <span>Hard Cloud Shutdown Option (Vercel Dashboard)</span>
            </div>
            <p>
              Turning <b>Demo OFF</b> above keeps the web page alive for you (Admin) while blocking all demo/visitor accounts cleanly. If you want to take the entire public domain offline completely, open{" "}
              <b>Vercel Dashboard → Project Settings → General → Pause Project</b>{" "}
              from any browser (and <b>Unpause Project</b> when ready).
            </p>
          </div>

          {/* Footer Links */}
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
            <Link
              href="/login"
              className="text-slate-600 hover:text-indigo-600 font-semibold inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Sign In</span>
            </Link>
            <Link
              href="/dashboard"
              className="text-indigo-600 hover:text-indigo-700 font-semibold"
            >
              Open Admin Dashboard →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

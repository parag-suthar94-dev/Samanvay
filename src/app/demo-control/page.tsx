"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Cloud,
  Code2,
  Copy,
  ExternalLink,
  FileText,
  Github,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  Power,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";

interface DemoOwnerInfo {
  githubLogin: string;
  githubId: string;
  name: string;
  avatarUrl: string | null;
}

interface DemoControlStatePayload {
  enabled?: boolean;
  pausedMessage?: string;
  repoShareEnabled?: boolean;
  repoShareIncludeCode?: boolean;
  repoShareKey?: string;
  updatedBy?: string;
  updatedAt?: string;
  isOwnerAuthenticated: boolean;
  owner: DemoOwnerInfo | null;
  expectedOwnerLogin: string;
  githubOAuthConfigured: boolean;
}

interface PrivateKbDoc {
  id: string;
  title: string;
  path: string;
  content: string;
}

function DemoControlContent() {
  const searchParams = useSearchParams();
  const [state, setState] = useState<DemoControlStatePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [activeTab, setActiveTab] = useState<"remote" | "repo" | "kb">("remote");
  const [githubTokenInput, setGithubTokenInput] = useState("");
  const [verifyingToken, setVerifyingToken] = useState(false);
  const [showTokenBox, setShowTokenBox] = useState(false);

  const [pausedMessageDraft, setPausedMessageDraft] = useState("");
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [siteOrigin, setSiteOrigin] = useState(
    "https://samanvay-delta.vercel.app"
  );
  const [callbackUrl, setCallbackUrl] = useState(
    "https://<your-domain>/api/demo-control/github/callback"
  );

  // Private Owner Knowledge Base state
  const [kbDocs, setKbDocs] = useState<PrivateKbDoc[]>([]);
  const [kbLoading, setKbLoading] = useState(false);
  const [kbLoadedOnce, setKbLoadedOnce] = useState(false);
  const [kbSelectedId, setKbSelectedId] = useState("agents-guide");
  const [kbSearch, setKbSearch] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedRepoUrl, setCopiedRepoUrl] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setSiteOrigin(window.location.origin);
      setCallbackUrl(
        `${window.location.origin}/api/demo-control/github/callback`
      );
    }
  }, []);

  useEffect(() => {
    const err = searchParams.get("error");
    const unlocked = searchParams.get("unlocked");
    const ghSetup = searchParams.get("ghSetup");
    if (err) {
      setNotice({ type: "error", text: err });
    } else if (unlocked === "1") {
      setNotice({
        type: "success",
        text: "GitHub Repository Owner verified! Owner controls and private Knowledge Base are unlocked on this device.",
      });
    } else if (ghSetup === "1") {
      setShowTokenBox(true);
    }
  }, [searchParams]);

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/demo-control", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as DemoControlStatePayload;
        setState(data);
        setPausedMessageDraft(
          data.isOwnerAuthenticated ? data.pausedMessage || "" : ""
        );
        if (!data.githubOAuthConfigured && !data.isOwnerAuthenticated) {
          setShowTokenBox(true);
        }
      }
    } catch {
      setNotice({ type: "error", text: "Failed to load owner console." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const loadPrivateKb = useCallback(async () => {
    setKbLoading(true);
    try {
      const res = await fetch("/api/demo-control/knowledge-base", {
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as { documents?: PrivateKbDoc[] };
        const docs = Array.isArray(data.documents) ? data.documents : [];
        setKbDocs(docs);
        if (docs.length > 0 && !docs.some((d) => d.id === kbSelectedId)) {
          setKbSelectedId(docs[0].id);
        }
        setKbLoadedOnce(true);
      }
    } catch {
      setNotice({
        type: "error",
        text: "Could not load private Knowledge Base documents.",
      });
    } finally {
      setKbLoading(false);
    }
  }, [kbSelectedId]);

  useEffect(() => {
    if (activeTab === "kb" && state?.isOwnerAuthenticated && !kbLoadedOnce) {
      void loadPrivateKb();
    }
  }, [activeTab, state?.isOwnerAuthenticated, kbLoadedOnce, loadPrivateKb]);

  async function submitUpdate(
    payload: {
      enabled?: boolean;
      pausedMessage?: string;
      repoShareEnabled?: boolean;
      repoShareIncludeCode?: boolean;
      rotateRepoShareKey?: boolean;
    },
    successMsg: string
  ) {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/demo-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text:
            data.error ||
            `Unauthorized. Sign in as GitHub owner (@${
              state?.expectedOwnerLogin || "parag-suthar94-dev"
            }).`,
        });
        return;
      }

      if (data.state) {
        setState((prev) =>
          prev
            ? {
                ...prev,
                ...data.state,
                repoShareKey: data.repoShareKey ?? prev.repoShareKey,
                isOwnerAuthenticated: Boolean(data.isOwnerAuthenticated),
                owner: data.owner ?? prev.owner,
              }
            : null
        );
        setPausedMessageDraft(data.state.pausedMessage || "");
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      }
      setNotice({ type: "success", text: successMsg });
    } catch {
      setNotice({
        type: "error",
        text: "Network error while updating Demo state.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleVerifyGithubToken(e: React.FormEvent) {
    e.preventDefault();
    if (!githubTokenInput.trim()) return;
    setVerifyingToken(true);
    setNotice(null);
    try {
      const res = await fetch("/api/demo-control/github/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: githubTokenInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error || "GitHub token verification failed.",
        });
        return;
      }
      setGithubTokenInput("");
      await loadState();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      }
      setNotice({
        type: "success",
        text: `Verified GitHub repository owner @${
          data.owner?.githubLogin || expectedOwner
        } on this device!`,
      });
    } catch {
      setNotice({
        type: "error",
        text: "Network error verifying GitHub token.",
      });
    } finally {
      setVerifyingToken(false);
    }
  }

  async function handleOwnerSignOut() {
    setSaving(true);
    try {
      await fetch("/api/demo-control/github/token", { method: "DELETE" });
      setKbDocs([]);
      setKbLoadedOnce(false);
      setActiveTab("remote");
      await loadState();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      }
      setNotice({
        type: "success",
        text: "Signed out of GitHub Repo Owner session on this browser.",
      });
    } finally {
      setSaving(false);
    }
  }

  const isLive = state?.enabled !== false;
  const isShareEnabled = state?.repoShareEnabled !== false;
  const includeCodeInShare = state?.repoShareIncludeCode !== false;
  const repoShareUrl = state?.repoShareKey
    ? `${siteOrigin}/repo-share?key=${encodeURIComponent(state.repoShareKey)}`
    : "";
  const isOwner = Boolean(state?.isOwnerAuthenticated);
  const expectedOwner = state?.expectedOwnerLogin || "parag-suthar94-dev";

  async function copyShareableUrl() {
    if (!repoShareUrl) return;
    try {
      await navigator.clipboard.writeText(repoShareUrl);
      setCopiedRepoUrl(true);
      setTimeout(() => setCopiedRepoUrl(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  }

  const filteredKbDocs = useMemo(() => {
    const q = kbSearch.trim().toLowerCase();
    if (!q) return kbDocs;
    return kbDocs.filter(
      (doc) =>
        doc.title.toLowerCase().includes(q) ||
        doc.path.toLowerCase().includes(q) ||
        doc.content.toLowerCase().includes(q)
    );
  }, [kbDocs, kbSearch]);

  const activeKbDoc =
    filteredKbDocs.find((d) => d.id === kbSelectedId) ||
    kbDocs.find((d) => d.id === kbSelectedId) ||
    filteredKbDocs[0] ||
    kbDocs[0] ||
    null;

  async function copyActiveDoc(doc: PrivateKbDoc) {
    try {
      await navigator.clipboard.writeText(doc.content);
      setCopiedId(doc.id);
      setTimeout(() => setCopiedId((cur) => (cur === doc.id ? null : cur)), 1800);
    } catch {
      // Ignore clipboard failures
    }
  }

  // Minimal locked gate when visitor is not authenticated as GitHub repo owner
  if (!loading && !isOwner) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#0F1035] via-[#181240] to-[#38286E] p-4 sm:p-8 flex items-center justify-center">
        <div className="w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-[#E2E8F0] overflow-hidden">
          <div
            style={{ backgroundImage: "var(--samanvay-gradient)" }}
            className="h-1.5 w-full"
          />

          <div className="px-6 py-5 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-white border border-slate-200 p-1.5 flex items-center justify-center shadow-xs shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/api/favicon"
                  alt="Samanvay"
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div>
                <h1 className="font-samanvay-heading text-base font-extrabold uppercase text-[#181240]">
                  SAMANVAY • Restricted Owner Console
                </h1>
                <p className="text-xs text-[#4A5568] mt-0.5">
                  Repository owner authentication required
                </p>
              </div>
            </div>
          </div>

          <div className="p-6 space-y-5">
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

            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#181240] text-white flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    GitHub Repository Owner Authentication Required
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Demo access controls and the internal Knowledge Base are
                    strictly private to GitHub repository owner{" "}
                    <span className="font-mono font-bold text-[#181240]">
                      @{expectedOwner}
                    </span>
                    . Public demo logins (including{" "}
                    <code className="font-mono">admin@office.com</code>) cannot
                    view or toggle this console.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <a
                  href="/api/demo-control/github"
                  data-testid="demo-github-oauth-btn"
                  className="px-4 py-2.5 rounded-xl bg-[#181240] hover:bg-[#0F1035] text-white text-xs font-bold inline-flex items-center gap-2 shadow-sm transition"
                >
                  <Github className="w-4 h-4" />
                  <span>Sign in with GitHub (@{expectedOwner})</span>
                </a>

                <button
                  type="button"
                  onClick={() => setShowTokenBox((v) => !v)}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5 text-indigo-600" />
                  <span>
                    {showTokenBox
                      ? "Hide GitHub Token Sign-In"
                      : "Or Verify with GitHub Token"}
                  </span>
                </button>
              </div>

              {showTokenBox && (
                <form
                  onSubmit={handleVerifyGithubToken}
                  className="p-4 rounded-xl bg-white border border-slate-200 space-y-3"
                >
                  <div className="text-xs font-bold text-slate-800 flex items-center justify-between gap-2">
                    <span>
                      Verify via GitHub Personal Access Token (Works on Any
                      Device)
                    </span>
                    <a
                      href="https://github.com/settings/tokens/new?scopes=read:user&description=Samanvay-Owner-Console"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-semibold text-indigo-600 hover:underline"
                    >
                      Create read:user Token →
                    </a>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Paste any GitHub PAT belonging to{" "}
                    <b>@{expectedOwner}</b>. It is verified once with GitHub
                    API and never stored — only an encrypted 30-day HTTP-only
                    browser cookie is issued.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="password"
                      required
                      data-testid="demo-github-token-input"
                      value={githubTokenInput}
                      onChange={(e) => setGithubTokenInput(e.target.value)}
                      placeholder="ghp_... or github_pat_..."
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <button
                      type="submit"
                      disabled={verifyingToken || !githubTokenInput.trim()}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      {verifyingToken ? "Verifying..." : "Verify Owner Token"}
                    </button>
                  </div>

                  {!state?.githubOAuthConfigured && (
                    <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500 space-y-1">
                      <div className="font-semibold text-slate-700">
                        Optional: Enable 1-Click GitHub OAuth Redirect
                      </div>
                      <p>
                        Register a GitHub OAuth App with callback URL{" "}
                        <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono text-[10px]">
                          {callbackUrl}
                        </code>{" "}
                        and set{" "}
                        <code className="bg-slate-100 px-1 rounded font-mono text-[10px]">
                          GITHUB_OAUTH_CLIENT_ID
                        </code>{" "}
                        &amp;{" "}
                        <code className="bg-slate-100 px-1 rounded font-mono text-[10px]">
                          GITHUB_OAUTH_CLIENT_SECRET
                        </code>{" "}
                        in host environment variables.
                      </p>
                    </div>
                  )}
                </form>
              )}
            </div>

            <div className="pt-1 flex items-center justify-between text-xs">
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
                Open Workspace Dashboard →
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0F1035] via-[#181240] to-[#38286E] p-4 sm:p-8 flex items-center justify-center">
      <div
        className={`w-full ${
          activeTab === "kb"
            ? "max-w-5xl"
            : activeTab === "repo"
            ? "max-w-3xl"
            : "max-w-2xl"
        } bg-white rounded-3xl shadow-2xl border border-[#E2E8F0] overflow-hidden transition-all`}
      >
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
                src="/api/favicon"
                alt="Samanvay"
                className="max-h-full max-w-full object-contain"
              />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-samanvay-heading text-lg font-extrabold uppercase text-[#181240]">
                  SAMANVAY • Private Owner Console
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
                GitHub repository owner controls &amp; private AI Knowledge Base.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              activeTab === "kb" ? void loadPrivateKb() : void loadState()
            }
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                loading || kbLoading ? "animate-spin" : ""
              }`}
            />
            <span>Refresh</span>
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Verified Owner Bar + Tab Switcher */}
          {state?.owner && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-950">
              <div className="flex items-center gap-3 min-w-0">
                {state.owner.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={state.owner.avatarUrl}
                    alt={state.owner.githubLogin}
                    className="w-9 h-9 rounded-full border border-emerald-300 shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-[#181240] text-white flex items-center justify-center shrink-0">
                    <Github className="w-4 h-4" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-bold flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      Verified GitHub Repo Owner: @{state.owner.githubLogin}
                    </span>
                  </div>
                  <div className="text-[11px] text-emerald-800/80 truncate">
                    {state.owner.name} • This device is authorized for 30 days
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={saving}
                onClick={() => void handleOwnerSignOut()}
                className="px-3 py-1.5 rounded-xl border border-emerald-300 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-emerald-900 font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Lock Device</span>
              </button>
            </div>
          )}

          {/* Owner Navigation Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
            <button
              type="button"
              onClick={() => setActiveTab("remote")}
              className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition ${
                activeTab === "remote"
                  ? "bg-[#181240] text-white shadow-sm"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              <span>Demo ON / OFF Remote</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("repo")}
              className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition ${
                activeTab === "repo"
                  ? "bg-[#181240] text-white shadow-sm"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Shareable Repo Link</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("kb")}
              className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition ${
                activeTab === "kb"
                  ? "bg-[#181240] text-white shadow-sm"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Private AI Knowledge Base</span>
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

          {activeTab === "remote" ? (
            <>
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
                        ? "Live Demo Is Currently ON"
                        : "Live Demo Is Currently Paused (OFF)"}
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {isLive
                        ? "Demo accounts and visitor browsing are active."
                        : "All public & demo accounts are paused at Sign In with your custom notice. Owner-authenticated browsers remain unlocked."}
                    </p>
                    {state?.updatedAt &&
                      state.updatedAt !== new Date(0).toISOString() && (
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
                        : "Demo is now PAUSED (OFF) — all public & demo logins are locked."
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

              {/* Visitor Paused Message Configuration */}
              <div className="rounded-2xl border border-slate-200 p-4 space-y-2.5">
                <label className="block text-xs font-bold text-slate-800">
                  Visitor Paused Message (Shown on Login Screen When Demo OFF)
                </label>
                <textarea
                  rows={3}
                  data-testid="demo-paused-message"
                  value={pausedMessageDraft}
                  onChange={(e) => setPausedMessageDraft(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                  className="px-4 py-2 rounded-xl bg-[#181240] hover:bg-[#0F1035] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  Save Paused Message
                </button>
              </div>

              {/* Cloud Server Pause/Resume Info */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 space-y-1.5">
                <div className="font-bold text-slate-800 flex items-center gap-1.5">
                  <Cloud className="w-4 h-4 text-indigo-600" />
                  <span>Hard Cloud Shutdown Option (Vercel Dashboard)</span>
                </div>
                <p>
                  Turning <b>Demo OFF</b> above keeps this console alive for{" "}
                  <b>@{expectedOwner}</b> while blocking public demo logins. To
                  take the entire domain offline, open{" "}
                  <b>Vercel Dashboard → Project Settings → General → Pause Project</b>.
                </p>
              </div>
            </>
          ) : activeTab === "repo" ? (
            <div className="space-y-4">
              {/* Repo Share Status Card */}
              <div
                className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  isShareEnabled
                    ? "border-emerald-200 bg-emerald-50/50"
                    : "border-rose-200 bg-rose-50/50"
                }`}
              >
                <div className="flex items-start gap-3">
                  {isShareEnabled ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      {isShareEnabled
                        ? "Secret Shareable Repo Link Is Active"
                        : "Secret Shareable Repo Link Is Paused"}
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      {isShareEnabled
                        ? "Only people you send this secret URL to can inspect Samanvay without a GitHub login. Your GitHub repo stays 100% Private (404 to outsiders)."
                        : "All previously shared /repo-share links are currently paused until you enable the link again."}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={loading || saving}
                  onClick={() =>
                    submitUpdate(
                      { repoShareEnabled: !isShareEnabled },
                      !isShareEnabled
                        ? "Secret Shareable Repo Link is now ACTIVE."
                        : "Secret Shareable Repo Link has been PAUSED."
                    )
                  }
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold text-white shadow-sm inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60 transition ${
                    isShareEnabled
                      ? "bg-rose-600 hover:bg-rose-700"
                      : "bg-emerald-600 hover:bg-emerald-700"
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>
                    {isShareEnabled ? "Pause Repo Link" : "Enable Repo Link"}
                  </span>
                </button>
              </div>

              {/* Secret URL Box */}
              <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Link2 className="w-4 h-4 text-[#2573B8]" />
                    <span>Your Secret Shareable Repo URL</span>
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                    No GitHub Login Needed for Recipients
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-[11px] text-slate-800 break-all select-all">
                  {repoShareUrl || "Generating share URL..."}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={!repoShareUrl}
                    onClick={() => void copyShareableUrl()}
                    className="px-4 py-2 rounded-xl bg-[#181240] hover:bg-[#0F1035] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {copiedRepoUrl ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Copied Repo Link!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Repo Link</span>
                      </>
                    )}
                  </button>

                  {repoShareUrl && (
                    <a
                      href={repoShareUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#2573B8] inline-flex items-center gap-1.5"
                    >
                      <span>Preview Link</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      submitUpdate(
                        { rotateRepoShareKey: true },
                        "Generated a new secret key — all older shared links are now revoked."
                      )
                    }
                    className="px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ml-auto"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Regenerate &amp; Revoke Link</span>
                  </button>
                </div>
              </div>

              {/* Access Scope Selector */}
              <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Code2 className="w-4 h-4 text-[#38286E]" />
                  <span>What Link Recipients Can View</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      if (!includeCodeInShare) {
                        void submitUpdate(
                          { repoShareIncludeCode: true },
                          "Share link now shows README Showcase + Read-Only Source Code."
                        );
                      }
                    }}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                      includeCodeInShare
                        ? "border-[#2573B8] bg-sky-50/70"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="text-xs font-bold text-[#181240]">
                      README Showcase + Read-Only Source Code
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      Recipients can browse README, screenshots &amp; sanitized
                      app source code (secrets &amp; private owner docs stay
                      excluded).
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      if (includeCodeInShare) {
                        void submitUpdate(
                          { repoShareIncludeCode: false },
                          "Share link switched to README & Screenshots Showcase Only."
                        );
                      }
                    }}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                      !includeCodeInShare
                        ? "border-[#2573B8] bg-sky-50/70"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="text-xs font-bold text-[#181240]">
                      README &amp; Screenshots Showcase Only
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      Hide the Code Explorer tab so link visitors only see the
                      README documentation and live portal screenshots.
                    </div>
                  </button>
                </div>
              </div>

              {/* Privacy Guarantee Note */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 space-y-1">
                <div className="font-bold text-slate-800 flex items-center gap-1.5">
                  <Github className="w-4 h-4 text-[#181240]" />
                  <span>GitHub Visibility Protection</span>
                </div>
                <p>
                  <code>https://github.com/parag-suthar94-dev/Samanvay</code>{" "}
                  remains set to <b>Private</b> on GitHub (visitors without a
                  GitHub collaborator invite get 404 on GitHub.com). Only people
                  holding the secret <code>/repo-share?key=...</code> link above
                  can view the repository online.
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              {/* Document Selector Sidebar */}
              <div className="md:col-span-4 space-y-3">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={kbSearch}
                    onChange={(e) => setKbSearch(e.target.value)}
                    placeholder="Filter owner docs..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
                  {kbLoading ? (
                    <div className="text-xs text-slate-500 p-3">
                      Loading private documentation...
                    </div>
                  ) : filteredKbDocs.length === 0 ? (
                    <div className="text-xs text-slate-500 p-3">
                      No matching documents.
                    </div>
                  ) : (
                    filteredKbDocs.map((doc) => {
                      const isSelected = activeKbDoc?.id === doc.id;
                      return (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => setKbSelectedId(doc.id)}
                          className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs transition cursor-pointer ${
                            isSelected
                              ? "bg-[#181240] text-white border-[#181240]"
                              : "bg-slate-50/70 text-slate-700 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          <div className="font-bold flex items-center gap-1.5">
                            <FileText className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{doc.title}</span>
                          </div>
                          <div
                            className={`text-[10px] font-mono mt-0.5 truncate ${
                              isSelected ? "text-teal-200" : "text-slate-500"
                            }`}
                          >
                            {doc.path}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Document Reader Pane */}
              <div className="md:col-span-8 rounded-2xl border border-slate-200 bg-slate-50/60 overflow-hidden flex flex-col">
                {activeKbDoc ? (
                  <>
                    <div className="px-4 py-3 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#181240] truncate">
                          {activeKbDoc.title}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 truncate">
                          {activeKbDoc.path}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyActiveDoc(activeKbDoc)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedId === activeKbDoc.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy Markdown</span>
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="p-4 text-[11px] leading-relaxed font-mono text-slate-800 whitespace-pre-wrap break-words max-h-[420px] overflow-y-auto bg-white/80">
                      {activeKbDoc.content}
                    </pre>
                  </>
                ) : (
                  <div className="p-6 text-xs text-slate-500">
                    Select a document to view private architecture &amp; operations
                    documentation.
                  </div>
                )}
              </div>
            </div>
          )}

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
              Open Workspace Dashboard →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function DemoControlPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#0F1035] flex items-center justify-center text-white text-sm font-semibold">
          Loading Samanvay Owner Console...
        </div>
      }
    >
      <DemoControlContent />
    </Suspense>
  );
}

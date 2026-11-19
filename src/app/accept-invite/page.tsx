"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Boxes,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from "lucide-react";

interface InviteInfo {
  valid: boolean;
  error?: string;
  user?: {
    name: string;
    email: string;
    role: string;
    empCode: string | null;
    department: string | null;
    designation: string | null;
  };
  organization?: {
    brandName: string;
    companyName: string;
    companyLogo: string | null;
  };
}

function AcceptInviteForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState<InviteInfo | null>(null);

  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [activated, setActivated] = useState(false);

  useEffect(() => {
    async function verifyToken() {
      if (!token) {
        setInfo({
          valid: false,
          error: "Missing invitation token. Please open the full link from your invitation email.",
        });
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(
          `/api/auth/invite/accept?token=${encodeURIComponent(token)}`
        );
        const data = await res.json();
        setInfo(data);
        if (data?.user?.name) {
          setName(data.user.name);
        }
      } catch {
        setInfo({
          valid: false,
          error: "Unable to verify invitation token right now.",
        });
      } finally {
        setLoading(false);
      }
    }
    verifyToken();
  }, [token]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");

    if (password.length < 6) {
      setFormError("Password must be at least 6 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setFormError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/invite/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          name: name.trim(),
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || "Could not set password.");
        return;
      }
      setActivated(true);
      setTimeout(() => {
        router.push(data.redirectTo || "/my-profile");
        router.refresh();
      }, 900);
    } catch {
      setFormError("Network error while activating account.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="bg-white rounded-3xl shadow-xl border border-slate-200/80 p-8 text-center text-sm text-slate-500">
        Verifying your invitation link...
      </div>
    );
  }

  if (!info?.valid || !info.user) {
    return (
      <div className="bg-white rounded-3xl shadow-xl border border-slate-200/80 p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">
          Invitation Link Unavailable
        </h2>
        <p className="text-sm text-slate-600">
          {info?.error || "This invitation link is invalid or expired."}
        </p>
        <div className="pt-2">
          <Link
            href="/login"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition"
          >
            Go to Sign In
          </Link>
        </div>
      </div>
    );
  }

  const org = info.organization;

  return (
    <div className="bg-white rounded-3xl shadow-xl border border-slate-200/80 p-8 space-y-6">
      <div className="text-center space-y-2">
        {org?.companyLogo ? (
          <img
            src={org.companyLogo}
            alt={org.companyName}
            className="h-14 w-auto object-contain mx-auto mb-2"
          />
        ) : (
          <div className="w-12 h-12 rounded-2xl bg-indigo-600 flex items-center justify-center mx-auto shadow-md shadow-indigo-600/25">
            <Boxes className="w-6 h-6 text-white" />
          </div>
        )}
        <div className="text-xs font-bold uppercase tracking-wider text-indigo-600">
          {org?.companyName || "Workspace Invitation"}
        </div>
        <h1 className="text-xl font-bold text-slate-900">
          Set Your Login Password
        </h1>
        <p className="text-xs text-slate-500">
          Welcome! Create your personal password below to activate your{" "}
          <span className="font-semibold text-slate-700">{info.user.role}</span>{" "}
          account.
        </p>
      </div>

      {/* Invited Identity Summary */}
      <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-slate-500 flex items-center gap-1.5">
            <Mail className="w-3.5 h-3.5 text-slate-400" />
            <span>Invited Email</span>
          </span>
          <span className="font-semibold text-slate-900">{info.user.email}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-indigo-500" />
            <span>Assigned Role</span>
          </span>
          <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold text-[10px]">
            {info.user.role}
          </span>
        </div>
        {info.user.empCode && (
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Employee Profile</span>
            <span className="font-semibold text-slate-700">
              {info.user.empCode}
              {info.user.department ? ` • ${info.user.department}` : ""}
            </span>
          </div>
        )}
      </div>

      {activated ? (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold flex items-center gap-2.5">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>Password set! Signing you into your workspace...</span>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {formError}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
              Full Name
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
              Create Password (Min 6 characters)
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={6}
                placeholder="Enter your new password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
              Confirm Password
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={6}
                placeholder="Re-enter your new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold text-sm transition cursor-pointer shadow-sm"
          >
            {submitting ? "Activating Account..." : "Set Password & Sign In"}
          </button>
        </form>
      )}
    </div>
  );
}

export default function AcceptInvitePage() {
  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <Suspense
          fallback={
            <div className="bg-white rounded-3xl p-8 text-center text-sm text-slate-500">
              Loading invitation...
            </div>
          }
        >
          <AcceptInviteForm />
        </Suspense>
      </div>
    </div>
  );
}

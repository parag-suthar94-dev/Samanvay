"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { primeWorkspaceSessionFromApi } from "@/components/AppShell";
import {
  AlertCircle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
} from "lucide-react";

interface ResetTokenInfo {
  valid: boolean;
  error?: string;
  email?: string;
  name?: string;
  organization?: {
    brandName: string;
    companyName: string;
    companyLogo: string | null;
  };
}

function ResetPasswordBody() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState<ResetTokenInfo | null>(null);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formErr, setFormErr] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    async function checkToken() {
      if (!token) {
        setInfo({
          valid: false,
          error:
            "Missing password reset token. Please open the full reset link from your email.",
        });
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(
          `/api/auth/reset-password?token=${encodeURIComponent(token)}`
        );
        const data = await res.json();
        setInfo(data);
      } catch {
        setInfo({
          valid: false,
          error: "Unable to verify password reset link right now.",
        });
      } finally {
        setLoading(false);
      }
    }
    checkToken();
  }, [token]);

  const strength = useMemo(() => {
    const minLen = password.length >= 8;
    const hasLetterAndNum =
      /[A-Za-z]/.test(password) && /[0-9]/.test(password);
    const matches = password.length > 0 && password === confirmPassword;
    let score = 0;
    if (minLen) score += 1;
    if (hasLetterAndNum) score += 1;
    if (/[A-Z]/.test(password) && /[^A-Za-z0-9]/.test(password)) score += 1;
    if (matches && minLen && hasLetterAndNum) score += 1;

    return {
      minLen,
      hasLetterAndNum,
      matches,
      score,
      label: !password
        ? ""
        : score <= 1
        ? "Weak"
        : score === 2
        ? "Fair"
        : score === 3
        ? "Good"
        : "Strong",
    };
  }, [password, confirmPassword]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormErr("");
    if (!strength.minLen || !strength.hasLetterAndNum) {
      setFormErr(
        "New password must be at least 8 characters and include at least one letter and one number."
      );
      return;
    }
    if (!strength.matches) {
      setFormErr("New password and confirmation password must match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          password,
          confirmPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormErr(data.error || "Could not reset password.");
      } else {
        setDone(true);
        await primeWorkspaceSessionFromApi();
        window.setTimeout(() => {
          router.push(data.redirectTo || "/dashboard");
          router.refresh();
        }, 1000);
      }
    } catch {
      setFormErr("Network error while updating password.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/80 p-8 text-center text-sm text-slate-500">
        Verifying password reset link...
      </div>
    );
  }

  if (!info?.valid) {
    return (
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/80 p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h1 className="text-lg font-bold text-slate-900">
          Reset Link Invalid or Expired
        </h1>
        <p className="text-xs text-slate-600 leading-relaxed">
          {info?.error ||
            "This password reset link is invalid, expired, or has already been used."}
        </p>
        <div className="pt-2">
          <Link
            href="/login?mode=forgot"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
          >
            <span>Request New Reset Link</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    );
  }

  const org = info.organization;

  if (done) {
    return (
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/80 p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-7 h-7" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">
          Password Updated &amp; Signed In!
        </h1>
        <p className="text-xs text-slate-600">
          Your new password has been saved. Redirecting into your workspace...
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/80 p-8 space-y-6">
      <div className="text-center space-y-2">
        {org?.companyLogo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={org.companyLogo}
            alt={org.companyName}
            className="h-12 w-auto object-contain mx-auto"
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src="/brand/samanvay-icon.png"
            alt="Samanvay"
            className="h-12 w-12 object-contain mx-auto"
          />
        )}
        <div className="text-xs font-samanvay-heading font-extrabold uppercase tracking-wider text-[#2573B8]">
          {org?.companyName || "Samanvay Account"}
        </div>
        <h1 className="text-xl font-bold text-slate-900">
          Choose a New Password
        </h1>
        <p className="text-xs text-slate-500">
          Setting a new password for{" "}
          <span className="font-mono font-semibold text-slate-800">
            {info.email}
          </span>
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {formErr && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{formErr}</span>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
            New Password
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type={showPass ? "text" : "password"}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 8 chars (letter + number)"
              autoComplete="new-password"
              className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="button"
              onClick={() => setShowPass((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              {showPass ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>
          {password && (
            <div className="mt-2 space-y-1">
              <div className="grid grid-cols-4 gap-1">
                {[1, 2, 3, 4].map((step) => (
                  <div
                    key={step}
                    className={`h-1 rounded-full ${
                      strength.score >= step
                        ? strength.score >= 3
                          ? "bg-emerald-500"
                          : strength.score === 2
                          ? "bg-amber-500"
                          : "bg-rose-500"
                        : "bg-slate-200"
                    }`}
                  />
                ))}
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500">
                <span>
                  {strength.minLen ? "✓ 8+ chars" : "• 8+ chars"} •{" "}
                  {strength.hasLetterAndNum
                    ? "✓ Letter & number"
                    : "• Letter & number"}
                </span>
                <span className="font-semibold text-slate-700">
                  {strength.label}
                </span>
              </div>
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
            Confirm New Password
          </label>
          <div className="relative">
            <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type={showConfirm ? "text" : "password"}
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              autoComplete="new-password"
              className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="button"
              onClick={() => setShowConfirm((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              {showConfirm ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition shadow-sm cursor-pointer"
        >
          <span>{submitting ? "Updating Password..." : "Save Password & Sign In"}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <Suspense
          fallback={
            <div className="bg-white rounded-3xl p-8 text-center text-sm text-slate-500">
              Loading password reset...
            </div>
          }
        >
          <ResetPasswordBody />
        </Suspense>
      </div>
    </div>
  );
}

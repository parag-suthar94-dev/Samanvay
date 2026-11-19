"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { primeWorkspaceSessionFromApi } from "@/components/AppShell";
import {
  AlertCircle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Loader2,
  ShieldCheck,
} from "lucide-react";

interface VerifyState {
  status: "loading" | "verified" | "already_verified" | "error";
  error?: string;
  email?: string;
  name?: string;
  role?: string;
  redirectTo?: string;
  organization?: {
    brandName: string;
    companyName: string;
    companyLogo: string | null;
  };
}

function VerifyEmailBody() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [state, setState] = useState<VerifyState>({ status: "loading" });

  useEffect(() => {
    let active = true;

    async function confirmEmail() {
      if (!token) {
        if (active) {
          setState({
            status: "error",
            error:
              "Confirmation token is missing. Please open the full confirmation link from your email.",
          });
        }
        return;
      }

      try {
        const res = await fetch("/api/auth/verify-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        const data = await res.json();
        if (!active) return;

        if (!res.ok) {
          setState({
            status: "error",
            error:
              data.error ||
              "This confirmation link is invalid or has expired.",
          });
          return;
        }

        if (data.alreadyVerified) {
          setState({
            status: "already_verified",
            email: data.email,
          });
          return;
        }

        const nextRedirect = data.redirectTo || "/dashboard";
        await primeWorkspaceSessionFromApi();
        if (!active) return;

        setState({
          status: "verified",
          email: data.user?.email,
          name: data.user?.name,
          role: data.user?.role,
          redirectTo: nextRedirect,
        });

        window.setTimeout(() => {
          router.push(nextRedirect);
          router.refresh();
        }, 1200);
      } catch {
        if (active) {
          setState({
            status: "error",
            error: "Unable to verify confirmation link right now.",
          });
        }
      }
    }

    confirmEmail();
    return () => {
      active = false;
    };
  }, [token, router]);

  return (
    <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/80 p-8 sm:p-10 text-center space-y-5">
      <div className="w-12 h-12 rounded-2xl bg-indigo-600 flex items-center justify-center mx-auto shadow-md shadow-indigo-600/25">
        <Boxes className="w-6 h-6 text-white" />
      </div>

      {state.status === "loading" && (
        <div className="space-y-2 py-4">
          <Loader2 className="w-7 h-7 text-indigo-600 animate-spin mx-auto" />
          <h1 className="text-lg font-bold text-slate-900">
            Confirming Your Email Address...
          </h1>
          <p className="text-xs text-slate-500">
            Activating your account and resolving your workspace role.
          </p>
        </div>
      )}

      {state.status === "verified" && (
        <div className="space-y-4">
          <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            Email Confirmed &amp; Account Activated!
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Welcome{state.name ? `, ${state.name}` : ""}! Your email{" "}
            <b className="font-mono text-slate-900">{state.email}</b> is now
            verified and active.
          </p>
          {state.role && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs font-semibold text-indigo-800">
              <ShieldCheck className="w-4 h-4 text-indigo-600" />
              <span>Assigned Role: {state.role}</span>
            </div>
          )}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => {
                router.push(state.redirectTo || "/dashboard");
                router.refresh();
              }}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <span>Continue to Workspace</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {state.status === "already_verified" && (
        <div className="space-y-4">
          <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            Email Already Confirmed
          </h1>
          <p className="text-xs text-slate-600">
            {state.email ? (
              <>
                Account <b className="font-mono">{state.email}</b> is already
                active.
              </>
            ) : (
              "This account is already verified and active."
            )}
          </p>
          <div className="pt-2">
            <Link
              href="/login"
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              <span>Go to Sign In</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      )}

      {state.status === "error" && (
        <div className="space-y-4">
          <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            Confirmation Link Unavailable
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            {state.error || "This confirmation link is invalid or expired."}
          </p>
          <div className="pt-2">
            <Link
              href="/login"
              className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              <span>Return to Sign In &amp; Resend Link</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <Suspense
          fallback={
            <div className="bg-white rounded-3xl p-8 text-center text-sm text-slate-500">
              Verifying confirmation link...
            </div>
          }
        >
          <VerifyEmailBody />
        </Suspense>
      </div>
    </div>
  );
}

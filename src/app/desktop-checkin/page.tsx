"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import SelfAttendanceCard from "@/components/SelfAttendanceCard";
import { ArrowRight, Loader2, LogOut, UserCircle2 } from "lucide-react";

interface CompanionUser {
  id: string;
  name: string;
  email: string;
  role: string;
  employee?: {
    id: string;
    empCode: string;
    name: string;
    department: string;
    designation: string;
  } | null;
}

interface CompanionBrand {
  brandName: string;
  companyName: string;
  companyLogo: string | null;
}

export default function DesktopCheckInPage() {
  const router = useRouter();
  const [user, setUser] = useState<CompanionUser | null>(null);
  const [brand, setBrand] = useState<CompanionBrand>({
    brandName: "SAMANVAY",
    companyName: "UNIFIED OPERATIONS PORTAL",
    companyLogo: null,
  });
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (!res.ok) return;
        const json = await res.json();
        if (!active) return;
        if (json.user) {
          setUser(json.user);
        }
        const org = json.activeOrganization || json.organization || null;
        if (org) {
          setBrand({
            brandName: org.brandName || "SAMANVAY",
            companyName: org.companyName || "UNIFIED OPERATIONS PORTAL",
            companyLogo: org.companyLogo || null,
          });
        }
      } catch {
        // ignore transient errors
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [router]);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.replace("/login");
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FA] flex flex-col items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-md space-y-3.5">
        {/* Samanvay Compact Companion Header */}
        <div className="rounded-2xl bg-gradient-to-br from-[#0F1035] via-[#181240] to-[#13294B] text-white px-4 py-3.5 shadow-md flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center overflow-hidden shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={brand.companyLogo || "/brand/samanvay-icon.png"}
                alt={brand.brandName}
                className="w-7 h-7 object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold tracking-wide truncate">
                {brand.brandName}
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-widest text-[#1CA39E] truncate">
                Desktop Attendance
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            title="Sign Out"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white transition-colors shrink-0 disabled:opacity-60"
          >
            {signingOut ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <LogOut className="w-3.5 h-3.5" />
            )}
            Sign Out
          </button>
        </div>

        {/* Signed-in User Bar */}
        <div className="rounded-2xl bg-white border border-slate-200/80 px-4 py-3 shadow-sm flex items-center justify-between gap-3">
          {loading ? (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-600" />
              Loading profile...
            </div>
          ) : (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-teal-50 border border-teal-200/70 flex items-center justify-center text-teal-700 shrink-0">
                <UserCircle2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                  {user?.employee?.name || user?.name || "Signed-In User"}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {user?.employee?.empCode
                    ? `${user.employee.empCode} · ${user.employee.department}`
                    : user?.email || ""}
                </div>
              </div>
            </div>
          )}

          {user?.role && (
            <span className="px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-600 shrink-0">
              {user.role}
            </span>
          )}
        </div>

        {/* Core Self Check-In / Out & Regularization Card */}
        <SelfAttendanceCard />

        {/* Footer Action */}
        <div className="flex items-center justify-between px-1 pt-0.5">
          <span className="text-[11px] text-slate-400">
            {brand.companyName}
          </span>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1 text-xs font-bold text-[#2573B8] hover:text-[#181240] transition-colors"
          >
            Open Full Portal
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}

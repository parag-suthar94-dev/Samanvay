"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Laptop,
  Monitor,
  Smartphone,
  Sparkles,
  Terminal,
} from "lucide-react";
import {
  detectClientPlatform,
  detectUserOS,
  getUserOSLabel,
  type ClientPlatform,
  type UserOS,
} from "@/lib/client-platform";

interface AppPlatformItem {
  id: Exclude<UserOS, "unknown">;
  category: "desktop" | "mobile";
  name: string;
  subtitle: string;
  formatBadge: string;
  requirements: string;
  downloadUrl: string;
  icon: React.ComponentType<{ className?: string }>;
}

// Next.js requires direct static references to process.env.NEXT_PUBLIC_* for client-side inlining.
const DOWNLOAD_URLS: Record<Exclude<UserOS, "unknown">, string> = {
  windows: (process.env.NEXT_PUBLIC_DOWNLOAD_WINDOWS_URL || "").trim(),
  macos: (process.env.NEXT_PUBLIC_DOWNLOAD_MAC_URL || "").trim(),
  linux: (process.env.NEXT_PUBLIC_DOWNLOAD_LINUX_URL || "").trim(),
  android: (process.env.NEXT_PUBLIC_DOWNLOAD_ANDROID_URL || "").trim(),
  ios: (process.env.NEXT_PUBLIC_DOWNLOAD_IOS_URL || "").trim(),
};

const DESKTOP_PLATFORMS: AppPlatformItem[] = [
  {
    id: "windows",
    category: "desktop",
    name: "Windows",
    subtitle: "Windows 10 / 11",
    formatBadge: ".exe Installer",
    requirements: "64-bit (x64) • Desktop & Start Menu shortcut",
    downloadUrl: DOWNLOAD_URLS.windows,
    icon: Monitor,
  },
  {
    id: "macos",
    category: "desktop",
    name: "macOS",
    subtitle: "Apple Silicon & Intel",
    formatBadge: ".dmg Universal",
    requirements: "macOS 12+ • Apple Silicon (M-series) & Intel",
    downloadUrl: DOWNLOAD_URLS.macos,
    icon: Laptop,
  },
  {
    id: "linux",
    category: "desktop",
    name: "Linux",
    subtitle: "Ubuntu, Fedora, Debian",
    formatBadge: ".AppImage",
    requirements: "64-bit (x64) • Portable AppImage",
    downloadUrl: DOWNLOAD_URLS.linux,
    icon: Terminal,
  },
];

const MOBILE_PLATFORMS: AppPlatformItem[] = [
  {
    id: "android",
    category: "mobile",
    name: "Android",
    subtitle: "Phones & Tablets",
    formatBadge: ".apk / Play Store",
    requirements: "Android 9+ • Full portal access on mobile",
    downloadUrl: DOWNLOAD_URLS.android,
    icon: Smartphone,
  },
  {
    id: "ios",
    category: "mobile",
    name: "iOS",
    subtitle: "iPhone & iPad",
    formatBadge: "App Store / Home Screen",
    requirements: "iOS / iPadOS 15+ • Full portal access on mobile",
    downloadUrl: DOWNLOAD_URLS.ios,
    icon: Smartphone,
  },
];

const ALL_PLATFORMS: AppPlatformItem[] = [
  ...DESKTOP_PLATFORMS,
  ...MOBILE_PLATFORMS,
];

interface DownloadAppsPanelProps {
  /** Set true when rendered inside WorkspaceSettingsCenter to avoid duplicate page title spacing. */
  embedded?: boolean;
}

export default function DownloadAppsPanel({
  embedded = false,
}: DownloadAppsPanelProps) {
  const [detectedOS, setDetectedOS] = useState<UserOS>("unknown");
  const [runtimePlatform, setRuntimePlatform] = useState<ClientPlatform>("web");

  useEffect(() => {
    setDetectedOS(detectUserOS());
    setRuntimePlatform(detectClientPlatform());
  }, []);

  const recommendedPlatform =
    detectedOS !== "unknown"
      ? ALL_PLATFORMS.find((p) => p.id === detectedOS) || null
      : null;

  const renderPlatformCard = (item: AppPlatformItem) => {
    const Icon = item.icon;
    const isRecommended = detectedOS === item.id;
    const hasDownloadUrl = Boolean(item.downloadUrl);

    return (
      <div
        key={item.id}
        className={`relative rounded-2xl bg-white p-5 flex flex-col justify-between gap-4 transition ${
          isRecommended
            ? "border border-indigo-400 ring-1 ring-indigo-200 shadow-sm"
            : "border border-slate-200/80 shadow-2xs hover:border-slate-300"
        }`}
      >
        <div className="space-y-3">
          {/* Card Header */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  isRecommended
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "bg-indigo-50 text-indigo-700 border border-indigo-100"
                }`}
              >
                <Icon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900 leading-tight truncate">
                  {item.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {item.subtitle}
                </p>
              </div>
            </div>

            {isRecommended && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-600 text-white text-[11px] font-semibold whitespace-nowrap shrink-0 shadow-2xs">
                <Sparkles className="w-3 h-3 shrink-0" />
                <span>Recommended</span>
              </span>
            )}
          </div>

          {/* Format Badge & Requirements */}
          <div className="space-y-1.5">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-semibold">
              {item.formatBadge}
            </span>
            <p className="text-xs text-slate-600 leading-relaxed">
              {item.requirements}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {hasDownloadUrl ? (
              <a
                href={item.downloadUrl}
                download
                rel="noopener noreferrer"
                className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition shadow-2xs"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Download</span>
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="h-9 px-3.5 rounded-xl bg-slate-100 text-slate-500 border border-slate-200 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-not-allowed"
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>Coming Soon</span>
              </button>
            )}
            {item.category === "desktop" && (
              <Link
                href="/desktop-checkin"
                className="h-9 px-3 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100/80 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span>View Desktop App</span>
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Page Header (when standalone) */}
      {!embedded && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Download
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Install the focused Desktop Check-In Companion or the full-portal
              Mobile App on your devices.
            </p>
          </div>
          {runtimePlatform !== "web" && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-semibold whitespace-nowrap self-start">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Running inside Native App</span>
            </span>
          )}
        </div>
      )}

      {/* Top Recommended for Your Device Banner */}
      <div className="rounded-2xl border border-indigo-200/90 bg-gradient-to-br from-indigo-50/90 via-white to-slate-50 p-5 sm:p-6 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-600 text-white text-[11px] font-semibold whitespace-nowrap">
                <Sparkles className="w-3 h-3 shrink-0" />
                <span>Recommended</span>
              </span>
              <span className="text-xs font-semibold text-indigo-700">
                {detectedOS !== "unknown"
                  ? `Detected OS: ${getUserOSLabel(detectedOS)}`
                  : "Recommended for Your Device"}
              </span>
            </div>

            {recommendedPlatform ? (
              <>
                <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                  {recommendedPlatform.category === "desktop"
                    ? `Samanvay Desktop Check-In for ${recommendedPlatform.name}`
                    : `Samanvay Mobile Full Portal for ${recommendedPlatform.name}`}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {recommendedPlatform.category === "desktop"
                    ? "Fast same-day Check-In & Check-Out right from your desktop. Selecting any past or future date automatically submits an attendance request to your Admin/Manager."
                    : "Access the complete Samanvay portal on the go — attendance, leaves, stock, invoices, loans, payslips, and instant approvals."}
                </p>
              </>
            ) : (
              <>
                <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                  Get Samanvay on Desktop &amp; Mobile
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Choose the focused Desktop Check-In Companion for Windows,
                  macOS, or Linux, or install the complete Samanvay portal on
                  Android and iOS.
                </p>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {recommendedPlatform ? (
              <>
                {recommendedPlatform.downloadUrl ? (
                  <a
                    href={recommendedPlatform.downloadUrl}
                    download
                    rel="noopener noreferrer"
                    className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition shadow-xs"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>Download for {recommendedPlatform.name}</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="h-10 px-4 rounded-xl bg-slate-100 text-slate-500 border border-slate-200 text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-not-allowed"
                  >
                    <Clock className="w-4 h-4 shrink-0" />
                    <span>Coming Soon</span>
                  </button>
                )}
                {recommendedPlatform.category === "desktop" && (
                  <Link
                    href="/desktop-checkin"
                    className="h-10 px-4 rounded-xl border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition shadow-2xs"
                  >
                    <ExternalLink className="w-4 h-4 shrink-0" />
                    <span>View Desktop App</span>
                  </Link>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled
                  className="h-10 px-4 rounded-xl bg-slate-100 text-slate-500 border border-slate-200 text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-not-allowed"
                >
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>Coming Soon</span>
                </button>
                <Link
                  href="/desktop-checkin"
                  className="h-10 px-4 rounded-xl border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition shadow-2xs"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" />
                  <span>View Desktop App</span>
                </Link>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Section 1: Desktop Check-In Companion */}
      <section className="space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-700">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>Desktop Companion</span>
            </div>
            <h2 className="text-lg font-bold text-slate-900 mt-0.5">
              Desktop Check-In Companion (Windows, macOS, Linux)
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Focused same-day Check-In / Check-Out desktop app. Choosing a past
              or future date automatically submits an attendance request to your
              Admin/Manager for approval.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {DESKTOP_PLATFORMS.map(renderPlatformCard)}
        </div>
      </section>

      {/* Section 2: Mobile Full Portal Apps */}
      <section className="space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-700">
              <Smartphone className="w-3.5 h-3.5 shrink-0" />
              <span>Mobile Portal</span>
            </div>
            <h2 className="text-lg font-bold text-slate-900 mt-0.5">
              Mobile Full Portal Apps (Android &amp; iOS)
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              The complete Samanvay workspace on mobile — dashboard, attendance,
              leaves, stock, invoices, loans, payslips, and approval workflows.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {MOBILE_PLATFORMS.map(renderPlatformCard)}
        </div>
      </section>
    </div>
  );
}

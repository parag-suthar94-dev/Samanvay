"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  getBuiltInHolidayIconOption,
  getBuiltInSvgMotifOptions,
  getEffectiveHolidayIcons,
  getEffectiveQuickTemplates,
  getHolidayCategoryMeta,
  getHolidayThemeByKey,
  getHolidayTimingMeta,
  getRuntimeHolidayIconVersion,
  HOLIDAY_ICON_CATEGORIES,
  HOLIDAY_THEME_PRESETS,
  inferThemeKeyFromTokens,
  resolveHolidayOption,
  setRuntimeHolidayIconCustomizations,
  type CustomHolidayIconRecord,
  type HolidayArtMode,
  type HolidayIconCategory,
  type HolidayIconOption,
  type HolidayQuickTemplate,
  type HolidayThemeKey,
} from "@/lib/holiday-icons";
import {
  Calendar,
  Check,
  Edit3,
  ImagePlus,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

const HOLIDAY_ICONS_EVENT = "opspulse:holiday-icons-updated";

let clientHydratedIcons = false;
let clientCanManageIcons = false;
let inFlightIconFetch: Promise<void> | null = null;

export function notifyHolidayIconsUpdated(
  icons?: CustomHolidayIconRecord[],
  canManage?: boolean
) {
  if (Array.isArray(icons)) {
    setRuntimeHolidayIconCustomizations(icons);
    clientHydratedIcons = true;
  }
  if (typeof canManage === "boolean") {
    clientCanManageIcons = canManage;
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(HOLIDAY_ICONS_EVENT));
  }
}

export function useHolidayIconCatalog() {
  const [version, setVersion] = useState<number>(() =>
    getRuntimeHolidayIconVersion()
  );
  const [canManageIcons, setCanManageIcons] = useState<boolean>(
    () => clientCanManageIcons
  );

  useEffect(() => {
    const syncState = () => {
      setVersion(getRuntimeHolidayIconVersion());
      setCanManageIcons(clientCanManageIcons);
    };
    window.addEventListener(HOLIDAY_ICONS_EVENT, syncState);

    if (!clientHydratedIcons && !inFlightIconFetch) {
      inFlightIconFetch = fetch("/api/attendance/holiday-icons", {
        cache: "no-store",
      })
        .then(async (res) => {
          if (!res.ok) return;
          const data = await res.json().catch(() => ({}));
          if (Array.isArray(data.icons)) {
            setRuntimeHolidayIconCustomizations(data.icons);
          }
          if (typeof data.canManageIcons === "boolean") {
            clientCanManageIcons = data.canManageIcons;
          }
          clientHydratedIcons = true;
          window.dispatchEvent(new Event(HOLIDAY_ICONS_EVENT));
        })
        .catch(() => {})
        .finally(() => {
          inFlightIconFetch = null;
        });
    } else if (clientHydratedIcons) {
      syncState();
    }

    return () => {
      window.removeEventListener(HOLIDAY_ICONS_EVENT, syncState);
    };
  }, []);

  return { version, canManageIcons };
}

/**
 * Crisp multi-color vector illustrations (viewBox 0 0 40 40) tailored for
 * Indian national/regional/spiritual festivals, global holidays, and company offs.
 */
export function HolidaySvgArt({ iconId }: { iconId: string }) {
  switch (iconId) {
    case "dhanteras":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          {/* Mango leaves & auspicious coconut on golden Kalash */}
          <path d="M12 13c3-4.5 7-4.5 8 0-2.5 1-5.5 1-8 0Z" fill="#16a34a" />
          <path d="M20 13c1-4.5 5-4.5 8 0-2.5 1-5.5 1-8 0Z" fill="#22c55e" />
          <circle cx="20" cy="11.5" r="3.4" fill="#92400e" stroke="#f59e0b" strokeWidth="1" />
          {/* Golden Kalash body */}
          <path d="M12.5 16h15l-1.5 2.5c2.6 2 3.2 7.5-.5 10.5H14.5c-3.7-3-3.1-8.5-.5-10.5Z" fill="#f59e0b" stroke="#b45309" strokeWidth="1.3" />
          <ellipse cx="20" cy="15.6" rx="7.6" ry="2" fill="#fde047" stroke="#b45309" strokeWidth="1" />
          {/* Sacred Swastik mark & gleaming gold coins */}
          <path d="M18 22.5h4M20 20.5v4" stroke="#dc2626" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="11.5" cy="31.5" r="3" fill="#facc15" stroke="#ca8a04" strokeWidth="1.1" />
          <circle cx="20" cy="32" r="3.2" fill="#fde047" stroke="#b45309" strokeWidth="1.1" />
          <circle cx="28.5" cy="31.5" r="3" fill="#facc15" stroke="#ca8a04" strokeWidth="1.1" />
        </svg>
      );

    case "kali-chaudas":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          {/* Mystic twilight halo & stars */}
          <circle cx="20" cy="20" r="14" fill="#4c1d95" opacity="0.16" />
          <circle cx="9" cy="11" r="1.4" fill="#fde047" />
          <circle cx="31" cy="10.5" r="1.5" fill="#fde047" />
          <circle cx="20" cy="7.5" r="1.6" fill="#fb923c" />
          {/* Four-wick (Choumukhi) protection diya */}
          <path d="M20 9.5c2.1 2.8 2.1 5 0 6.8-2.1-1.8-2.1-4 0-6.8Z" fill="#fde047" />
          <path d="M10.5 15.5c2.5 1.8 3.2 3.8 1.5 5.4-2.2-.8-2.6-2.9-1.5-5.4Z" fill="#fb923c" />
          <path d="M29.5 15.5c-2.5 1.8-3.2 3.8-1.5 5.4 2.2-.8 2.6-2.9 1.5-5.4Z" fill="#fb923c" />
          <path d="M9.5 22c3.5 1.8 7 2.4 10.5 2.4S27 23.8 30.5 22c-1 6.5-4.8 9.8-10.5 9.8S10.5 28.5 9.5 22Z" fill="#7c3aed" stroke="#5b21b6" strokeWidth="1.2" />
          <ellipse cx="20" cy="21.8" rx="10.5" ry="2.6" fill="#6d28d9" stroke="#ddd6fe" strokeWidth="1" />
          <path d="M20 24.5c2.3 2.5 2.3 4.8 0 6.2-2.3-1.4-2.3-3.7 0-6.2Z" fill="#facc15" />
        </svg>
      );

    case "padatar-divas":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          {/* Calendar bridge emblem representing Diwali-to-New-Year Tithi transition */}
          <rect x="7.5" y="10" width="25" height="22" rx="4.5" fill="#f0f9ff" stroke="#0284c7" strokeWidth="1.5" />
          <rect x="7.5" y="10" width="25" height="6.5" rx="3" fill="#0284c7" />
          <circle cx="14" cy="10" r="1.5" fill="#bae6fd" />
          <circle cx="26" cy="10" r="1.5" fill="#bae6fd" />
          {/* Crescent moon + sun transition */}
          <circle cx="15" cy="23.5" r="3.4" fill="#f59e0b" />
          <path d="M25.5 19.8a4.2 4.2 0 1 0 3.2 6.8 3.3 3.3 0 0 1-3.2-6.8Z" fill="#4f46e5" />
          <path d="M19 23.5h3.5" stroke="#0ea5e9" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="1.5 1.5" />
        </svg>
      );

    case "gujarati-new-year":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          {/* Auspicious marigold & mango-leaf doorway Toran */}
          <path d="M6.5 10c4.5 4.2 9 4.2 13.5 0 4.5 4.2 9 4.2 13.5 0" fill="none" stroke="#16a34a" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="10" cy="12" r="2" fill="#f97316" />
          <circle cx="16.5" cy="12.5" r="2" fill="#facc15" />
          <circle cx="23.5" cy="12.5" r="2" fill="#facc15" />
          <circle cx="30" cy="12" r="2" fill="#f97316" />
          {/* Shubh Kalash & Kumkum Swastik */}
          <circle cx="20" cy="24.5" r="8.2" fill="#fee2e2" stroke="#e11d48" strokeWidth="1.5" />
          <path d="M20 19.5v10M15 24.5h10M20 19.5h3.5M20 29.5h-3.5M15 24.5v-3.2M25 24.5v3.2" stroke="#dc2626" strokeWidth="1.8" strokeLinecap="round" fill="none" />
          <circle cx="17.3" cy="21.8" r="0.9" fill="#f59e0b" />
          <circle cx="22.7" cy="21.8" r="0.9" fill="#f59e0b" />
          <circle cx="17.3" cy="27.2" r="0.9" fill="#f59e0b" />
          <circle cx="22.7" cy="27.2" r="0.9" fill="#f59e0b" />
        </svg>
      );

    case "bhai-dooj":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          {/* Ornate Bhai Dooj Pooja Thali with Tilak, Diya & Sweets */}
          <circle cx="20" cy="21.5" r="12.5" fill="#fce7f3" stroke="#db2777" strokeWidth="1.7" />
          <circle cx="20" cy="21.5" r="9.2" fill="#fff1f2" stroke="#f472b6" strokeWidth="1" strokeDasharray="2 2" />
          {/* Vermilion Tilak katori & grains */}
          <circle cx="14.5" cy="22" r="2.6" fill="#e11d48" />
          {/* Gold Laddoo sweet */}
          <circle cx="25.5" cy="22" r="2.7" fill="#f59e0b" stroke="#d97706" strokeWidth="0.9" />
          {/* Glowing Thali Diya */}
          <path d="M20 12.5c2 2.5 2 4.6 0 6-2-1.4-2-3.5 0-6Z" fill="#f97316" />
          <path d="M16 25.5c1.5 1.8 6.5 1.8 8 0l-1.3 2.5h-5.4Z" fill="#be185d" />
        </svg>
      );

    case "labh-pancham":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          {/* Traditional Gujarati Red Chopda (Ledger Book) with Swastik & Pen */}
          <rect x="9" y="9" width="20" height="24" rx="2.5" fill="#dc2626" stroke="#991b1b" strokeWidth="1.4" />
          <rect x="9" y="9" width="3.8" height="24" rx="1.5" fill="#b91c1c" />
          <rect x="14.5" y="13.5" width="12" height="15" rx="1.5" fill="#fffbeb" stroke="#fbbf24" strokeWidth="1" />
          {/* Auspicious Swastik & Shubh-Labh lines */}
          <path d="M20.5 17.5v6M17.5 20.5h6M20.5 17.5h2.3M20.5 23.5h-2.3M17.5 20.5v-2.1M23.5 20.5v2.1" stroke="#dc2626" strokeWidth="1.4" strokeLinecap="round" fill="none" />
          {/* Golden Quill / Pen */}
          <path d="M26 28l7-14 2 1.2-7 14-2.5 1Z" fill="#10b981" stroke="#047857" strokeWidth="1" />
        </svg>
      );

    case "dev-diwali":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          {/* Kartik Purnima golden full moon + illuminated ghat steps */}
          <circle cx="20" cy="13.5" r="6" fill="#fef08a" stroke="#f59e0b" strokeWidth="1.3" />
          <path d="M8 22.5h24v3H8z" fill="#6366f1" opacity="0.25" />
          <path d="M6.5 26h27v6.5h-27z" fill="#4f46e5" opacity="0.85" />
          {/* Three glowing ghat diyas */}
          <path d="M12.5 19c1.3 1.7 1.3 3 0 4-1.3-1-1.3-2.3 0-4Z" fill="#fb923c" />
          <ellipse cx="12.5" cy="24" rx="2.5" ry="1.1" fill="#c2410c" />
          <path d="M20 18.5c1.5 1.8 1.5 3.3 0 4.4-1.5-1.1-1.5-2.6 0-4.4Z" fill="#fde047" />
          <ellipse cx="20" cy="24" rx="2.8" ry="1.2" fill="#c2410c" />
          <path d="M27.5 19c1.3 1.7 1.3 3 0 4-1.3-1-1.3-2.3 0-4Z" fill="#fb923c" />
          <ellipse cx="27.5" cy="24" rx="2.5" ry="1.1" fill="#c2410c" />
        </svg>
      );

    case "holika-dahan":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          {/* Ceremonial bonfire flames */}
          <path d="M20 7.5c5.5 6 7 11.5 3.5 16.5-1.8 2.5-5.2 2.5-7 0-3.5-5-2-10.5 3.5-16.5Z" fill="#f97316" />
          <path d="M20 12.5c3 3.5 3.5 7 1.5 9.8-1 1.3-2 1.3-3 0-2-2.8-1.5-6.3 1.5-9.8Z" fill="#fde047" />
          {/* Stacked sacred logs */}
          <line x1="9.5" y1="30.5" x2="30.5" y2="25" stroke="#92400e" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="9.5" y1="25" x2="30.5" y2="30.5" stroke="#78350f" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="10.5" cy="14" r="1.4" fill="#fb7185" />
          <circle cx="29.5" cy="12" r="1.4" fill="#facc15" />
        </svg>
      );

    case "vasi-uttarayan":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          {/* Twin kites in evening sky with firki spool */}
          <path d="M24 7.5l9 8.5-9 10-8.5-9Z" fill="#8b5cf6" stroke="#5b21b6" strokeWidth="1.2" />
          <path d="M14 13l7.5 7-7.5 8-7-7.5Z" fill="#ec4899" stroke="#be185d" strokeWidth="1.2" />
          <path d="M24 26l-2.5 4h5Z" fill="#facc15" />
          <rect x="8.5" y="29" width="7" height="4" rx="1" fill="#f59e0b" stroke="#b45309" strokeWidth="1" />
          <path d="M12 29c2.5-2.5 5-1.5 9-3" fill="none" stroke="#94a3b8" strokeWidth="1.2" strokeDasharray="2 1.5" />
        </svg>
      );

    case "akshaya-tritiya":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          {/* Golden Akshaya Patra brimming with coins */}
          <circle cx="15" cy="15.5" r="3" fill="#fde047" stroke="#ca8a04" strokeWidth="1" />
          <circle cx="20" cy="14" r="3.4" fill="#facc15" stroke="#b45309" strokeWidth="1" />
          <circle cx="25" cy="15.5" r="3" fill="#fde047" stroke="#ca8a04" strokeWidth="1" />
          <path d="M10 18.5h20c-1 8-4.5 12-10 12s-9-4-10-12Z" fill="#f59e0b" stroke="#b45309" strokeWidth="1.4" />
          <ellipse cx="20" cy="18.5" rx="10" ry="2.4" fill="#fef08a" stroke="#b45309" strokeWidth="1" />
          <path d="M15 32.5h10" stroke="#b45309" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );

    case "guru-purnima":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          {/* Radiant Purnima Full Moon over Sacred Open Book & Lotus */}
          <circle cx="20" cy="14" r="6.8" fill="#fde047" stroke="#f59e0b" strokeWidth="1.4" />
          <path d="M9 22.5c3.5-1.5 7.5-1.5 11 1 3.5-2.5 7.5-2.5 11-1v8.5c-3.5-1.5-7.5-1.5-11 1-3.5-2.5-7.5-2.5-11-1Z" fill="#fffbeb" stroke="#d97706" strokeWidth="1.4" />
          <line x1="20" y1="23.5" x2="20" y2="32" stroke="#d97706" strokeWidth="1.3" />
        </svg>
      );

    case "sharad-purnima":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          {/* Harvest silver-gold full moon over starry night & silver kheer bowl */}
          <circle cx="20" cy="14.5" r="7.2" fill="#e0f2fe" stroke="#0284c7" strokeWidth="1.4" />
          <circle cx="10" cy="11" r="1.3" fill="#fde047" />
          <circle cx="30" cy="11" r="1.3" fill="#fde047" />
          <path d="M12.5 24.5h15c-1 5-3.8 7.5-7.5 7.5s-6.5-2.5-7.5-7.5Z" fill="#bae6fd" stroke="#0369a1" strokeWidth="1.3" />
          <ellipse cx="20" cy="24.5" rx="7.5" ry="2" fill="#ffffff" stroke="#0369a1" strokeWidth="1" />
        </svg>
      );

    case "diwali":
    case "karwa-chauth":
    case "govardhan-bhaidooj": {
      if (iconId === "karwa-chauth") {
        return (
          <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
            <path
              d="M24 7.5a11.5 11.5 0 1 0 9 18.6A9.5 9.5 0 0 1 24 7.5Z"
              fill="#fbbf24"
              stroke="#b45309"
              strokeWidth="1.2"
            />
            <circle cx="29" cy="12" r="1.4" fill="#fde047" />
            <circle cx="15" cy="24" r="6" fill="none" stroke="#e11d48" strokeWidth="1.8" />
            <path d="M10.5 24h9M15 19.5v9" stroke="#fb7185" strokeWidth="1" />
            <ellipse cx="27" cy="31.5" rx="6.5" ry="2.6" fill="#c2410c" />
            <path d="M27 25c2 2.4 2 4.3 0 5.4-2-1.1-2-3 0-5.4Z" fill="#facc15" />
          </svg>
        );
      }
      if (iconId === "govardhan-bhaidooj") {
        return (
          <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
            {/* Sacred Govardhan Hill & Annakut Feast Bowls */}
            <circle cx="29" cy="11.5" r="3.5" fill="#fde047" />
            <path d="M7.5 29c3.5-9.5 7.5-13.5 12.5-13.5S29 19.5 32.5 29Z" fill="#16a34a" stroke="#15803d" strokeWidth="1.3" />
            <path d="M13 24c2.5-2 4.5-2 7 0s4.5 2 7 0" fill="none" stroke="#fef08a" strokeWidth="1.3" />
            <ellipse cx="14" cy="30" rx="4" ry="1.8" fill="#f59e0b" />
            <ellipse cx="26" cy="30" rx="4" ry="1.8" fill="#f97316" />
          </svg>
        );
      }
      // Diwali ornate Diya + sparkles
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <path d="M20 6c3.8 5 4.2 8.8 0 12.2-4.2-3.4-3.8-7.2 0-12.2Z" fill="#fb923c" />
          <path d="M20 9.5c2 2.8 2.1 5.2 0 7.2-2.1-2-2-4.4 0-7.2Z" fill="#fef08a" />
          <path
            d="M8.5 22c3.8 1.5 7.6 2 11.5 2s7.7-.5 11.5-2c-1 6.8-5.3 10.5-11.5 10.5S9.5 28.8 8.5 22Z"
            fill="#c2410c"
          />
          <ellipse cx="20" cy="22" rx="11.5" ry="2.8" fill="#ea580c" stroke="#fed7aa" strokeWidth="1" />
          <path d="M12.5 26.5c2.2 1.2 4.8 1.8 7.5 1.8s5.3-.6 7.5-1.8" stroke="#fde047" strokeWidth="1.4" fill="none" strokeLinecap="round" />
          <circle cx="10.5" cy="11.5" r="1.4" fill="#f59e0b" />
          <circle cx="30" cy="12.5" r="1.6" fill="#f59e0b" />
          <circle cx="29" cy="8" r="1" fill="#fb7185" />
        </svg>
      );
    }

    case "holi":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <circle cx="14.5" cy="15.5" r="6.5" fill="#ec4899" opacity="0.88" />
          <circle cx="25.5" cy="15" r="5.8" fill="#facc15" opacity="0.9" />
          <circle cx="24" cy="25.5" r="6.5" fill="#06b6d4" opacity="0.88" />
          <circle cx="14.5" cy="25" r="5.5" fill="#10b981" opacity="0.88" />
          <circle cx="20" cy="20" r="4.8" fill="#8b5cf6" />
          <circle cx="9.5" cy="10" r="1.7" fill="#ec4899" />
          <circle cx="31.5" cy="11" r="1.5" fill="#f97316" />
          <circle cx="31.5" cy="29" r="1.8" fill="#06b6d4" />
          <circle cx="10" cy="30" r="1.4" fill="#22c55e" />
        </svg>
      );

    case "navratri":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <g strokeLinecap="round">
            <line x1="9" y1="30" x2="30" y2="9" stroke="#e11d48" strokeWidth="4" />
            <line x1="12" y1="27" x2="27" y2="12" stroke="#facc15" strokeWidth="1.6" strokeDasharray="2 3" />
            <line x1="10" y1="9" x2="31" y2="30" stroke="#4f46e5" strokeWidth="4" />
            <line x1="13" y1="12" x2="28" y2="27" stroke="#fbbf24" strokeWidth="1.6" strokeDasharray="2 3" />
          </g>
          <circle cx="9.5" cy="9.5" r="2.2" fill="#f59e0b" />
          <circle cx="30.5" cy="9.5" r="2.2" fill="#ec4899" />
          <circle cx="20" cy="8.5" r="1.5" fill="#f97316" />
          <circle cx="20" cy="31.5" r="1.5" fill="#10b981" />
        </svg>
      );

    case "dussehra":
    case "ram-navami":
    case "hanuman-jayanti":
      if (iconId === "hanuman-jayanti") {
        return (
          <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
            <circle cx="20" cy="14" r="7.5" fill="#f59e0b" stroke="#b45309" strokeWidth="1.4" />
            <path d="M15 11.5h10M14.5 14h11M15.5 16.5h9" stroke="#fef3c7" strokeWidth="1.2" strokeLinecap="round" />
            <rect x="18.2" y="21" width="3.6" height="12" rx="1.8" fill="#d97706" />
            <circle cx="20" cy="33.5" r="2.5" fill="#b45309" />
            <circle cx="20" cy="6.2" r="1.8" fill="#ea580c" />
          </svg>
        );
      }
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <path d="M13 8c8.5 3.5 12 9 12 12s-3.5 8.5-12 12" fill="none" stroke="#b45309" strokeWidth="3" strokeLinecap="round" />
          <line x1="13" y1="8.5" x2="13" y2="31.5" stroke="#94a3b8" strokeWidth="1.2" />
          <line x1="9" y1="20" x2="31" y2="20" stroke="#e11d48" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M27.5 16.5L32.5 20l-5 3.5Z" fill="#f59e0b" />
          <circle cx="20" cy="10" r="1.5" fill="#fb923c" />
        </svg>
      );

    case "ganesh-chaturthi":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <path d="M10 31c3-4 6.5-5 10-5s7 1 10 5c-3 1.8-6.5 2.5-10 2.5S13 32.8 10 31Z" fill="#f43f5e" opacity="0.85" />
          <path d="M20 9c1.5 4 7 7.2 7 13 0 3.8-3 6-7 6s-7-2.2-7-6c0-5.8 5.5-9 7-13Z" fill="#fbbf24" stroke="#d97706" strokeWidth="1.4" />
          <path d="M17 15.5c1.5 3 1.5 7 0 11.5M23 15.5c-1.5 3-1.5 7 0 11.5" stroke="#f59e0b" strokeWidth="1.1" fill="none" />
          <circle cx="20" cy="17.5" r="1.3" fill="#dc2626" />
        </svg>
      );

    case "raksha-bandhan":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <path d="M6 20c4.5-3 9.5-3 14 0s9.5 3 14 0" fill="none" stroke="#e11d48" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="20" cy="20" r="7" fill="#f59e0b" stroke="#be123c" strokeWidth="1.5" />
          <circle cx="20" cy="20" r="3.6" fill="#fb7185" />
          <circle cx="11.5" cy="18.2" r="1.8" fill="#facc15" />
          <circle cx="28.5" cy="21.8" r="1.8" fill="#facc15" />
          <circle cx="20" cy="20" r="1.4" fill="#fef08a" />
        </svg>
      );

    case "janmashtami":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <path d="M22 8c5 0 8.5 3.8 7.5 8.8-1 4-5.2 6.8-8.8 5.2-2.8-1.2-3.5-5-1.5-8.5C20.5 11.2 21.5 9.2 22 8Z" fill="#10b981" />
          <ellipse cx="24.5" cy="14" rx="3" ry="4" fill="#1d4ed8" />
          <circle cx="24.5" cy="14.2" r="1.5" fill="#facc15" />
          <line x1="8" y1="30" x2="31" y2="17" stroke="#d97706" strokeWidth="4.2" strokeLinecap="round" />
          <circle cx="14" cy="26.5" r="0.9" fill="#fef3c7" />
          <circle cx="18" cy="24.3" r="0.9" fill="#fef3c7" />
          <circle cx="22" cy="22" r="0.9" fill="#fef3c7" />
        </svg>
      );

    case "maha-shivratri":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <line x1="20" y1="8" x2="20" y2="33" stroke="#6d28d9" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M12.5 10.5c0 6.5 3.5 9.5 7.5 9.5s7.5-3 7.5-9.5" fill="none" stroke="#6d28d9" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M16 23l8 3-8 3 8-3Z" fill="#f59e0b" stroke="#b45309" strokeWidth="1" />
          <path d="M27.5 9.5a5 5 0 1 0 3.5 7.5 4 4 0 0 1-3.5-7.5Z" fill="#fde047" />
        </svg>
      );

    case "durga-puja":
    case "vasant-panchami":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <path d="M20 9c3.5 5 3.5 11.5 0 16-3.5-4.5-3.5-11 0-16Z" fill={iconId === "vasant-panchami" ? "#facc15" : "#fb7185"} />
          <path d="M13 13c5.5 2 8 7.5 6.5 12-5-.8-8-6-6.5-12Z" fill={iconId === "vasant-panchami" ? "#f59e0b" : "#f43f5e"} />
          <path d="M27 13c-5.5 2-8 7.5-6.5 12 5-.8 8-6 6.5-12Z" fill={iconId === "vasant-panchami" ? "#f59e0b" : "#f43f5e"} />
          <path d="M9 21c5.5-1 9.5 2.5 10.5 6-5 1-8.5-1.5-10.5-6Z" fill={iconId === "vasant-panchami" ? "#fbbf24" : "#be123c"} />
          <path d="M31 21c-5.5-1-9.5 2.5-10.5 6 5 1 8.5-1.5 10.5-6Z" fill={iconId === "vasant-panchami" ? "#fbbf24" : "#be123c"} />
          <path d="M11 29.5c4 1.5 14 1.5 18 0" stroke="#059669" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        </svg>
      );

    case "makar-sankranti":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <circle cx="11" cy="11" r="4" fill="#facc15" />
          <path d="M22 7l10 9.5L21 28 11.5 18Z" fill="#0ea5e9" stroke="#0369a1" strokeWidth="1.3" />
          <path d="M22 7l-1 21M11.5 18l20.5-1.5" stroke="#fef08a" strokeWidth="1.2" />
          <path d="M21 28l-3.5 5 6.5-.5Z" fill="#f97316" />
          <path d="M16 30c-3 2-5 1-7 4" fill="none" stroke="#64748b" strokeWidth="1.2" strokeDasharray="2 1.5" />
        </svg>
      );

    case "pongal":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <line x1="10" y1="8" x2="13" y2="33" stroke="#16a34a" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="30" y1="8" x2="27" y2="33" stroke="#16a34a" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="20" cy="25" r="8.5" fill="#c2410c" />
          <ellipse cx="20" cy="17.5" rx="6.5" ry="2.4" fill="#9a3412" />
          <path d="M15 17c1-3.5 9-3.5 10 0 2 0 3 2 1 3.5-2-1-4-.5-6-.5s-4-.5-6 .5c-2-1.5-1-3.5 1-3.5Z" fill="#fef3c7" />
          <path d="M15 25c3 1.5 7 1.5 10 0" stroke="#fde047" strokeWidth="1.5" fill="none" />
        </svg>
      );

    case "onam":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <circle cx="20" cy="20" r="12.5" fill="#fde047" stroke="#eab308" strokeWidth="1.5" />
          <circle cx="20" cy="20" r="9.2" fill="#f97316" />
          <circle cx="20" cy="20" r="6" fill="#ec4899" />
          <circle cx="20" cy="20" r="2.8" fill="#10b981" />
          <path d="M20 7.5v25M7.5 20h25M11.2 11.2l17.6 17.6M28.8 11.2L11.2 28.8" stroke="#fffbeb" strokeWidth="1" opacity="0.7" />
        </svg>
      );

    case "gudi-padwa":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <line x1="19" y1="9" x2="19" y2="33" stroke="#92400e" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M19 11l11 3.5-9 6Z" fill="#f97316" stroke="#c2410c" strokeWidth="1" />
          <circle cx="19" cy="10" r="4" fill="#f59e0b" />
          <path d="M15.5 12.5c2 1 5 1 7 0" stroke="#fef08a" strokeWidth="1.2" fill="none" />
          <path d="M14 16c2 2.5 8 2.5 10 0" stroke="#16a34a" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        </svg>
      );

    case "baisakhi":
    case "bihu":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <path d="M13 31c1-9 4-15 8-20" fill="none" stroke="#d97706" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M27 31c-1-9-4-15-8-20" fill="none" stroke="#d97706" strokeWidth="2.2" strokeLinecap="round" />
          <ellipse cx="16.5" cy="16" rx="2.2" ry="3.5" fill="#facc15" transform="rotate(-25 16.5 16)" />
          <ellipse cx="23.5" cy="16" rx="2.2" ry="3.5" fill="#facc15" transform="rotate(25 23.5 16)" />
          <rect x="13" y="23" width="14" height="8.5" rx="3" fill="#dc2626" stroke="#991b1b" strokeWidth="1.2" />
          <path d="M15 23.5l5 7.5 5-7.5" stroke="#fef08a" strokeWidth="1.3" fill="none" />
        </svg>
      );

    case "lohri":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <path d="M20 7c5 6 7 10.5 7 14.5a7 7 0 0 1-14 0c0-4 2-8.5 7-14.5Z" fill="#f97316" />
          <path d="M20 13c3 4 4 6.5 4 9a4 4 0 0 1-8 0c0-2.5 1-5 4-9Z" fill="#fde047" />
          <line x1="10" y1="30" x2="30" y2="26.5" stroke="#78350f" strokeWidth="3" strokeLinecap="round" />
          <line x1="10" y1="26.5" x2="30" y2="30" stroke="#92400e" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );

    case "chhath-puja":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <circle cx="20" cy="17.5" r="7.5" fill="#f97316" />
          <circle cx="20" cy="17.5" r="4.8" fill="#fde047" />
          <path d="M7 24c3-2 6 2 9 0s6 2 9 0 6 2 8 0" fill="none" stroke="#0284c7" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M9 29c3-1.8 5.5 1.8 8.5 0s5.5 1.8 8.5 0 3.5 1.2 5 0" fill="none" stroke="#0ea5e9" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );

    case "rath-yatra":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <path d="M12 18l8-10 8 10Z" fill="#dc2626" />
          <rect x="11" y="18" width="18" height="7" rx="1.5" fill="#f59e0b" />
          <circle cx="15" cy="29" r="3.5" fill="none" stroke="#78350f" strokeWidth="2" />
          <circle cx="25" cy="29" r="3.5" fill="none" stroke="#78350f" strokeWidth="2" />
          <circle cx="20" cy="14" r="1.6" fill="#fef08a" />
        </svg>
      );

    case "republic-day":
    case "independence-day":
    case "constitution-day":
      if (iconId === "independence-day") {
        return (
          <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
            <line x1="10" y1="8" x2="10" y2="33" stroke="#475569" strokeWidth="2.4" strokeLinecap="round" />
            <rect x="11.5" y="9.5" width="20" height="5" rx="0.8" fill="#f97316" />
            <rect x="11.5" y="14.5" width="20" height="5" fill="#ffffff" stroke="#e2e8f0" strokeWidth="0.6" />
            <rect x="11.5" y="19.5" width="20" height="5" rx="0.8" fill="#16a34a" />
            <circle cx="21.5" cy="17" r="2.2" fill="none" stroke="#1e3a8a" strokeWidth="1.2" />
          </svg>
        );
      }
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <circle cx="20" cy="20" r="12.5" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" />
          <path d="M9.5 14a12.5 12.5 0 0 1 21 0Z" fill="#f97316" />
          <path d="M9.5 26a12.5 12.5 0 0 0 21 0Z" fill="#16a34a" />
          <circle cx="20" cy="20" r="4.5" fill="none" stroke="#1d4ed8" strokeWidth="1.6" />
          <path d="M20 15.5v9M15.5 20h9M16.8 16.8l6.4 6.4M23.2 16.8l-6.4 6.4" stroke="#1d4ed8" strokeWidth="1" />
        </svg>
      );

    case "gandhi-jayanti":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <circle cx="13" cy="21" r="5.5" fill="#fff7ed" stroke="#334155" strokeWidth="2.2" />
          <circle cx="27" cy="21" r="5.5" fill="#fff7ed" stroke="#334155" strokeWidth="2.2" />
          <path d="M18.5 20.5c1-1.5 2-1.5 3 0" stroke="#334155" strokeWidth="2.2" fill="none" strokeLinecap="round" />
          <circle cx="20" cy="10" r="2.5" fill="#f97316" />
          <path d="M12 31h16" stroke="#16a34a" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );

    case "ambedkar-jayanti":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <path d="M9 12c4 0 7.5 1 11 3.5C23.5 13 27 12 31 12v16c-4 0-7.5 1-11 3.5-3.5-2.5-7-3.5-11-3.5Z" fill="#eff6ff" stroke="#1d4ed8" strokeWidth="1.8" />
          <line x1="20" y1="15.5" x2="20" y2="31.5" stroke="#1d4ed8" strokeWidth="1.6" />
          <circle cx="20" cy="10" r="3" fill="#2563eb" />
        </svg>
      );

    case "eid-fitr":
    case "eid-adha":
    case "milad-muharram":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <path
            d="M23 8.5a11 11 0 1 0 8.5 17.8 9 9 0 0 1-8.5-17.8Z"
            fill="#f59e0b"
            stroke="#b45309"
            strokeWidth="1.1"
          />
          <polygon points="27.5,12 28.6,14.5 31.3,14.8 29.2,16.5 29.8,19.2 27.5,17.8 25.2,19.2 25.8,16.5 23.7,14.8 26.4,14.5" fill="#fbbf24" />
          <rect x="24" y="23" width="6" height="8" rx="1.5" fill="#059669" />
          <circle cx="27" cy="27" r="1.4" fill="#fef08a" />
        </svg>
      );

    case "gurpurab":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <path d="M12 26v-5c0-3 4-5.5 8-9 4 3.5 8 6 8 9v5Z" fill="#f59e0b" stroke="#b45309" strokeWidth="1.2" />
          <line x1="20" y1="7" x2="20" y2="12" stroke="#b45309" strokeWidth="1.6" />
          <rect x="9" y="26" width="22" height="4" rx="1" fill="#fde68a" stroke="#d97706" strokeWidth="1" />
          <path d="M10 32.5h20" stroke="#0284c7" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );

    case "mahavir-jayanti":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <path d="M13 21v-8a1.5 1.5 0 0 1 3 0v5m0-6.5a1.5 1.5 0 0 1 3 0V18m0-6a1.5 1.5 0 0 1 3 0v6.5m0-4.5a1.5 1.5 0 0 1 3 0V23c0 5-2.8 8.5-7 8.5-4.2 0-7.5-3.2-7.5-7.5V19a1.5 1.5 0 0 1 3 0" fill="#fef3c7" stroke="#d97706" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="19" cy="23.5" r="2.6" fill="none" stroke="#e11d48" strokeWidth="1.5" />
        </svg>
      );

    case "buddha-purnima":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <circle cx="20" cy="20" r="9.5" fill="none" stroke="#4f46e5" strokeWidth="2.4" />
          <circle cx="20" cy="20" r="2.6" fill="#f59e0b" />
          <path d="M20 7.5v25M7.5 20h25M11.2 11.2l17.6 17.6M28.8 11.2L11.2 28.8" stroke="#4f46e5" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    case "navroz":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <path d="M20 7.5c4 5 5 8.5 0 12-5-3.5-4-7 0-12Z" fill="#f97316" />
          <path d="M20 11c2 2.5 2.2 4.5 0 6.2-2.2-1.7-2-3.7 0-6.2Z" fill="#fde047" />
          <path d="M12.5 20h15l-2.5 6.5h-10Z" fill="#b45309" />
          <path d="M16.5 26.5h7l2 5.5h-11Z" fill="#d97706" />
        </svg>
      );

    case "christmas":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <polygon points="20,6.5 21.6,10 25.3,10.5 22.6,13 23.3,16.5 20,14.8 16.7,16.5 17.4,13 14.7,10.5 18.4,10" fill="#facc15" />
          <polygon points="20,12 29,21 25,21 31,29 9,29 15,21 11,21" fill="#15803d" />
          <rect x="17.5" y="29" width="5" height="4.5" rx="0.8" fill="#78350f" />
          <circle cx="18" cy="21" r="1.4" fill="#ef4444" />
          <circle cx="22.5" cy="25" r="1.4" fill="#facc15" />
          <circle cx="15" cy="26" r="1.3" fill="#38bdf8" />
        </svg>
      );

    case "good-friday":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <circle cx="20" cy="18" r="10.5" fill="#ede9fe" />
          <rect x="17.8" y="8" width="4.4" height="24" rx="1.5" fill="#6d28d9" />
          <rect x="11" y="14" width="18" height="4.2" rx="1.5" fill="#6d28d9" />
        </svg>
      );

    case "easter":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <path d="M20 7c5.5 0 9.5 8 9.5 15.5a9.5 9.5 0 0 1-19 0C10.5 15 14.5 7 20 7Z" fill="#fbcfe8" stroke="#db2777" strokeWidth="1.4" />
          <path d="M11.2 21c3-2.5 5.5 2.5 8.8 0s5.8 2.5 8.8 0" fill="none" stroke="#0284c7" strokeWidth="2" />
          <circle cx="17" cy="14" r="1.5" fill="#facc15" />
          <circle cx="23" cy="14" r="1.5" fill="#a855f7" />
        </svg>
      );

    case "new-year":
    case "lunar-new-year":
      if (iconId === "lunar-new-year") {
        return (
          <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
            <ellipse cx="20" cy="19.5" rx="9.5" ry="8.5" fill="#dc2626" stroke="#b91c1c" strokeWidth="1.2" />
            <rect x="15.5" y="9.5" width="9" height="2.6" rx="1" fill="#f59e0b" />
            <rect x="15.5" y="27.5" width="9" height="2.6" rx="1" fill="#f59e0b" />
            <line x1="20" y1="30" x2="20" y2="34.5" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" />
            <path d="M16 19.5c2.5-2 5.5-2 8 0" stroke="#fef08a" strokeWidth="1.5" fill="none" />
          </svg>
        );
      }
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <g strokeLinecap="round" strokeWidth="2.2">
            <line x1="20" y1="7" x2="20" y2="14" stroke="#f59e0b" />
            <line x1="20" y1="26" x2="20" y2="33" stroke="#ec4899" />
            <line x1="7" y1="20" x2="14" y2="20" stroke="#06b6d4" />
            <line x1="26" y1="20" x2="33" y2="20" stroke="#8b5cf6" />
            <line x1="11" y1="11" x2="15.5" y2="15.5" stroke="#ec4899" />
            <line x1="24.5" y1="24.5" x2="29" y2="29" stroke="#f59e0b" />
            <line x1="29" y1="11" x2="24.5" y2="15.5" stroke="#10b981" />
            <line x1="15.5" y1="24.5" x2="11" y2="29" stroke="#8b5cf6" />
          </g>
          <circle cx="20" cy="20" r="3" fill="#fde047" stroke="#f59e0b" strokeWidth="1.2" />
        </svg>
      );

    case "labour-day":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <circle cx="20" cy="20" r="9.5" fill="none" stroke="#4f46e5" strokeWidth="3.5" strokeDasharray="3.5 2.5" />
          <circle cx="20" cy="20" r="4.5" fill="#e0e7ff" stroke="#3730a3" strokeWidth="1.6" />
          <path d="M16 20l2.8 2.8 5.4-5.6" fill="none" stroke="#4f46e5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case "womens-day":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <circle cx="20" cy="16" r="7.5" fill="#fce7f3" stroke="#db2777" strokeWidth="2.5" />
          <line x1="20" y1="23.5" x2="20" y2="33" stroke="#db2777" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="15.5" y1="28.5" x2="24.5" y2="28.5" stroke="#db2777" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="29" cy="11" r="1.6" fill="#f59e0b" />
        </svg>
      );

    case "earth-day":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <circle cx="20" cy="20" r="11.5" fill="#38bdf8" stroke="#0284c7" strokeWidth="1.4" />
          <path d="M13 15c3-2 6 1 5 4s-3 5 1 7M24 12c2 3 5 2 5 6-2 2-5 1-5-2" fill="#22c55e" />
          <path d="M27 8c3 0 5 2 5 5-3 0-5-2-5-5Z" fill="#16a34a" />
        </svg>
      );

    case "thanksgiving":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <path d="M20 8l2.5 5 5-2-2 5 4.5 2-4 3.5 1.5 3.5-6-1.2V31h-3v-7.2l-6 1.2 1.5-3.5-4-3.5 4.5-2-2-5 5 2Z" fill="#ea580c" stroke="#c2410c" strokeWidth="1" />
        </svg>
      );

    case "halloween":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <path d="M19 8.5c0 2-1 3.5-1 3.5h4s-.5-2.5-.5-3.5Z" fill="#15803d" />
          <ellipse cx="20" cy="22" rx="11.5" ry="9.5" fill="#f97316" stroke="#c2410c" strokeWidth="1.2" />
          <polygon points="14.5,19 17.5,19 16,16.5" fill="#fde047" />
          <polygon points="22.5,19 25.5,19 24,16.5" fill="#fde047" />
          <path d="M14.5 24.5c2 2.5 9 2.5 11 0" fill="none" stroke="#fde047" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );

    case "company-founding":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          {/* Flagship corporate building + golden crest & stars */}
          <circle cx="9" cy="11" r="1.4" fill="#f59e0b" />
          <circle cx="31" cy="11" r="1.4" fill="#ec4899" />
          <polygon points="20,6.5 21.4,9.5 24.6,9.8 22.1,11.9 22.9,15 20,13.3 17.1,15 17.9,11.9 15.4,9.8 18.6,9.5" fill="#f59e0b" />
          <rect x="11" y="16" width="18" height="17" rx="2" fill="#4f46e5" stroke="#312e81" strokeWidth="1.2" />
          <rect x="8.5" y="21" width="5" height="12" rx="1.2" fill="#6366f1" />
          <rect x="26.5" y="21" width="5" height="12" rx="1.2" fill="#6366f1" />
          <rect x="15" y="19" width="3" height="2.8" rx="0.6" fill="#fef08a" />
          <rect x="22" y="19" width="3" height="2.8" rx="0.6" fill="#fef08a" />
          <rect x="15" y="24" width="3" height="2.8" rx="0.6" fill="#e0e7ff" />
          <rect x="22" y="24" width="3" height="2.8" rx="0.6" fill="#e0e7ff" />
          <rect x="18" y="28.5" width="4" height="4.5" rx="0.8" fill="#fbbf24" />
        </svg>
      );

    case "birthday-cake":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          {/* Candles & flames */}
          <path d="M15 7c1.2 1.8 1.2 3.2 0 4.4-1.2-1.2-1.2-2.6 0-4.4Z" fill="#f59e0b" />
          <path d="M20 6c1.3 2 1.3 3.5 0 4.8-1.3-1.3-1.3-2.8 0-4.8Z" fill="#fbbf24" />
          <path d="M25 7c1.2 1.8 1.2 3.2 0 4.4-1.2-1.2-1.2-2.6 0-4.4Z" fill="#f59e0b" />
          <rect x="14" y="11.5" width="2" height="4.5" rx="0.8" fill="#60a5fa" />
          <rect x="19" y="11" width="2" height="5" rx="0.8" fill="#f43f5e" />
          <rect x="24" y="11.5" width="2" height="4.5" rx="0.8" fill="#a855f7" />
          {/* Two-tier frosted cake */}
          <rect x="11" y="16" width="18" height="6.5" rx="2.5" fill="#fb7185" stroke="#be123c" strokeWidth="1.1" />
          <path d="M11 18.5c2 1.8 4 0 6 1.5s4-1.5 6 0 4 1.2 6-.5v-1.2c0-1.4-1-2.3-2.5-2.3h-13c-1.5 0-2.5.9-2.5 2.5Z" fill="#fff1f2" />
          <rect x="8.5" y="22.5" width="23" height="9.5" rx="2.8" fill="#f43f5e" stroke="#9f1239" strokeWidth="1.2" />
          <path d="M8.5 27.5h23" stroke="#fde047" strokeWidth="1.8" strokeDasharray="3 2" />
          <circle cx="9.5" cy="11.5" r="1.2" fill="#f472b6" />
          <circle cx="31" cy="12" r="1.2" fill="#38bdf8" />
        </svg>
      );

    case "work-anniversary":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          {/* Golden award medallion & ribbons */}
          <polygon points="14,25 11,34.5 16,32 19,34.5 19,26" fill="#4f46e5" />
          <polygon points="26,25 29,34.5 24,32 21,34.5 21,26" fill="#6366f1" />
          <circle cx="20" cy="17.5" r="10" fill="#fbbf24" stroke="#b45309" strokeWidth="1.4" />
          <circle cx="20" cy="17.5" r="7.2" fill="#fef3c7" stroke="#d97706" strokeWidth="1" />
          <polygon points="20,12 21.6,15.5 25.4,16 22.6,18.6 23.3,22.3 20,20.5 16.7,22.3 17.4,18.6 14.6,16 18.4,15.5" fill="#f59e0b" />
        </svg>
      );

    case "special-anniversary":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          {/* Celebration heart + twin anniversary stars */}
          <path d="M20 32.5S9.5 25.6 9.5 17.5a6.2 6.2 0 0 1 10.5-4.4 6.2 6.2 0 0 1 10.5 4.4c0 8.1-10.5 15-10.5 15Z" fill="#ec4899" stroke="#be185d" strokeWidth="1.3" />
          <circle cx="15.5" cy="16.5" r="1.8" fill="#fbcfe8" />
          <circle cx="11" cy="9.5" r="1.3" fill="#f59e0b" />
          <circle cx="29.5" cy="9.5" r="1.3" fill="#8b5cf6" />
          <polygon points="29,26 30,28.2 32.3,28.5 30.6,30.1 31,32.4 29,31.3 27,32.4 27.4,30.1 25.7,28.5 28,28.2" fill="#fbbf24" />
        </svg>
      );

    case "milestone-launch":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          {/* Ascending rocket & milestone stars */}
          <circle cx="10.5" cy="11.5" r="1.4" fill="#f59e0b" />
          <circle cx="30" cy="13" r="1.3" fill="#06b6d4" />
          <path d="M20 7.5c4.8 4 6.2 10.5 4.8 16.5h-9.6C13.8 18 15.2 11.5 20 7.5Z" fill="#10b981" stroke="#047857" strokeWidth="1.3" />
          <circle cx="20" cy="16" r="2.6" fill="#ecfdf5" stroke="#047857" strokeWidth="1.2" />
          <polygon points="15.2,20.5 10.5,24.5 14.8,24" fill="#059669" />
          <polygon points="24.8,20.5 29.5,24.5 25.2,24" fill="#059669" />
          <path d="M17.5 24.5h5l-2.5 8Z" fill="#f97316" />
          <path d="M18.8 24.5h2.4l-1.2 4.8Z" fill="#fde047" />
        </svg>
      );

    case "celebration-party":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          {/* Party popper + confetti burst */}
          <polygon points="9,31 15.5,16 24.5,25" fill="#8b5cf6" stroke="#5b21b6" strokeWidth="1.3" strokeLinejoin="round" />
          <line x1="12.5" y1="23" x2="19" y2="27.5" stroke="#fbbf24" strokeWidth="1.8" />
          <path d="M21 15c2-3.5 5-4 7-3M24.5 18.5c3.5-1 5.5 0 6.5 2M17 13c-.5-3 1-5 2.5-6" fill="none" stroke="#ec4899" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="29" cy="10.5" r="1.6" fill="#f59e0b" />
          <circle cx="31.5" cy="24" r="1.5" fill="#10b981" />
          <circle cx="22.5" cy="8.5" r="1.4" fill="#38bdf8" />
        </svg>
      );

    case "company-day":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <path d="M13 11h14v7c0 4.5-3 7.5-7 7.5s-7-3-7-7.5Z" fill="#f59e0b" stroke="#b45309" strokeWidth="1.2" />
          <path d="M13 13H9.5c0 3.5 1.5 5 3.5 5M27 13h3.5c0 3.5-1.5 5-3.5 5" fill="none" stroke="#d97706" strokeWidth="1.8" />
          <rect x="18" y="25.5" width="4" height="4" fill="#d97706" />
          <rect x="14" y="29.5" width="12" height="3" rx="1" fill="#4f46e5" />
          <circle cx="20" cy="17" r="2" fill="#fef08a" />
        </svg>
      );

    case "team-retreat":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <circle cx="28" cy="12" r="3.5" fill="#facc15" />
          <polygon points="8,30 18,13 26,30" fill="#0284c7" />
          <polygon points="18,30 25,18 33,30" fill="#0ea5e9" />
          <polygon points="15.5,17 18,13 20.5,17 19,16.5 18,18 17,16.5" fill="#ffffff" />
        </svg>
      );

    case "wellness-day":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <path d="M20 9c5.5 4.5 8 10 8 15.5A8 8 0 0 1 12 24.5C12 19 14.5 13.5 20 9Z" fill="#10b981" />
          <path d="M20 13v17M20 20l4.5-3.5M20 24l-4.5-3.5" stroke="#ecfdf5" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );

    case "floating-leave":
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect x="9" y="10" width="22" height="21" rx="4" fill="#fffbeb" stroke="#d97706" strokeWidth="1.6" />
          <rect x="9" y="10" width="22" height="6" rx="3" fill="#f59e0b" />
          <polygon points="20,18.5 21.5,21.8 25,22.2 22.4,24.5 23.1,28 20,26.2 16.9,28 17.6,24.5 15,22.2 18.5,21.8" fill="#f59e0b" />
        </svg>
      );

    default:
      // public-holiday
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect x="9" y="10" width="22" height="21" rx="4" fill="#ffffff" stroke="#4f46e5" strokeWidth="1.6" />
          <rect x="9" y="10" width="22" height="6.5" rx="3" fill="#4f46e5" />
          <circle cx="15" cy="10" r="1.5" fill="#c7d2fe" />
          <circle cx="25" cy="10" r="1.5" fill="#c7d2fe" />
          <polygon points="20,18.5 21.4,21.6 24.8,22 22.3,24.2 23,27.5 20,25.8 17,27.5 17.7,24.2 15.2,22 18.6,21.6" fill="#ec4899" />
        </svg>
      );
  }
}

const BADGE_SIZE_CLASSES = {
  xs: "w-7 h-7 rounded-lg p-1",
  sm: "w-9 h-9 rounded-xl p-1",
  md: "w-11 h-11 rounded-xl p-1.5",
  lg: "w-12 h-12 rounded-2xl p-1.5",
  xl: "w-16 h-16 rounded-2xl p-2",
} as const;

const EMOJI_SIZE_CLASSES = {
  xs: "text-sm leading-none",
  sm: "text-lg leading-none",
  md: "text-2xl leading-none",
  lg: "text-2xl leading-none",
  xl: "text-4xl leading-none",
} as const;

const FESTIVE_EMOJI_SUGGESTIONS = [
  "🪔",
  "🪙",
  "🪁",
  "🎨",
  "🌸",
  "🕉️",
  "🙏",
  "✨",
  "🎉",
  "🎂",
  "🏛️",
  "🚀",
  "🥳",
  "💝",
  "🌙",
  "🏆",
  "🌿",
  "🎊",
  "📖",
  "🔥",
];

function renderOptionArtwork(
  opt: Pick<HolidayIconOption, "id" | "label" | "artMode" | "artValue">,
  size: keyof typeof BADGE_SIZE_CLASSES = "md"
) {
  if (opt.artMode === "image" && opt.artValue) {
    return (
      <img
        src={opt.artValue}
        alt={opt.label}
        className="w-full h-full object-contain rounded-md"
      />
    );
  }
  if (opt.artMode === "emoji" && opt.artValue) {
    return (
      <span
        role="img"
        aria-label={opt.label}
        className={`select-none flex items-center justify-center ${EMOJI_SIZE_CLASSES[size]}`}
      >
        {opt.artValue}
      </span>
    );
  }
  return <HolidaySvgArt iconId={opt.artValue || opt.id} />;
}

export function HolidayIconBadge({
  iconId,
  holiday,
  size = "md",
  className = "",
}: {
  iconId?: string | null;
  holiday?: { name: string; type?: string | null; icon?: string | null };
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const { version } = useHolidayIconCatalog();
  const opt = useMemo(
    () =>
      resolveHolidayOption({
        name: holiday?.name || "",
        type: holiday?.type,
        icon: iconId ?? holiday?.icon ?? null,
      }),
    [iconId, holiday?.icon, holiday?.name, holiday?.type, version]
  );

  return (
    <div
      title={opt.label}
      className={`${BADGE_SIZE_CLASSES[size]} ${opt.theme.badgeBg} border ${opt.theme.border} flex items-center justify-center shrink-0 shadow-2xs overflow-hidden ${className}`}
    >
      {renderOptionArtwork(opt, size)}
    </div>
  );
}

async function readUploadAsCompactDataUrl(file: File): Promise<string> {
  if (file.type === "image/svg+xml" && file.size <= 120_000) {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Failed to read SVG file."));
      reader.readAsDataURL(file);
    });
  }

  return await new Promise<string>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 96;
        const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
        const width = Math.max(24, Math.round((img.width || maxDim) * scale));
        const height = Math.max(24, Math.round((img.height || maxDim) * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas not supported in this browser."));
          return;
        }
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/png"));
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Unsupported image file."));
    };
    img.src = objectUrl;
  });
}

export function HolidayIconPicker({
  selectedIconId,
  onSelectIcon,
  onApplyTemplate,
  showTemplates = true,
  onIconSaved,
  canManageIconsOverride,
}: {
  selectedIconId: string;
  onSelectIcon: (iconId: string) => void;
  onApplyTemplate?: (tpl: HolidayQuickTemplate) => void;
  showTemplates?: boolean;
  onIconSaved?: (
    icon: HolidayIconOption,
    meta: { isNew: boolean; previousLabel?: string }
  ) => void;
  canManageIconsOverride?: boolean;
}) {
  const { version, canManageIcons: detectedCanManage } = useHolidayIconCatalog();
  const canManageIcons =
    typeof canManageIconsOverride === "boolean"
      ? canManageIconsOverride
      : detectedCanManage;

  const [category, setCategory] = useState<string>("ALL");
  const [query, setQuery] = useState("");

  // Inline Create / Edit Festive Icon & Title Studio state
  const [editorMode, setEditorMode] = useState<"closed" | "create" | "edit">(
    "closed"
  );
  const [editingIconId, setEditingIconId] = useState<string | null>(null);
  const [previousLabel, setPreviousLabel] = useState<string>("");
  const [iconTitleInput, setIconTitleInput] = useState("");
  const [iconSubtitleInput, setIconSubtitleInput] = useState("");
  const [iconCategoryInput, setIconCategoryInput] =
    useState<HolidayIconCategory>("INDIAN_FESTIVAL");
  const [iconDefaultTypeInput, setIconDefaultTypeInput] = useState<
    "PUBLIC" | "FESTIVAL" | "COMPANY" | "OPTIONAL"
  >("FESTIVAL");
  const [iconThemeKeyInput, setIconThemeKeyInput] =
    useState<HolidayThemeKey>("amberGold");
  const [iconArtModeInput, setIconArtModeInput] =
    useState<HolidayArtMode>("svg");
  const [iconArtValueInput, setIconArtValueInput] = useState("diwali");
  const [savingIcon, setSavingIcon] = useState(false);
  const [editorError, setEditorError] = useState("");

  const effectiveIcons = useMemo(
    () => getEffectiveHolidayIcons(),
    [version]
  );
  const effectiveTemplates = useMemo(
    () => getEffectiveQuickTemplates(),
    [version]
  );
  const svgMotifs = useMemo(() => getBuiltInSvgMotifOptions(), []);

  const filteredIcons = useMemo(() => {
    const q = query.trim().toLowerCase();
    return effectiveIcons.filter((opt) => {
      if (category !== "ALL" && opt.category !== category) return false;
      if (!q) return true;
      return (
        opt.label.toLowerCase().includes(q) ||
        opt.id.toLowerCase().includes(q) ||
        opt.defaultSubtitle.toLowerCase().includes(q) ||
        opt.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [effectiveIcons, category, query]);

  const activeOpt =
    effectiveIcons.find((o) => o.id === selectedIconId) || effectiveIcons[0];

  const isEditingOverriddenBuiltin = Boolean(
    editorMode === "edit" &&
      editingIconId &&
      getBuiltInHolidayIconOption(editingIconId) &&
      effectiveIcons.find((o) => o.id === editingIconId)?.isOverridden
  );
  const isEditingCustomIcon = Boolean(
    editorMode === "edit" &&
      editingIconId &&
      editingIconId.startsWith("custom-")
  );

  const previewTheme = getHolidayThemeByKey(iconThemeKeyInput).theme;
  const previewOpt: HolidayIconOption = {
    id: editingIconId || "preview-icon",
    label: iconTitleInput.trim() || "Custom Festive Icon",
    category: iconCategoryInput,
    defaultType: iconDefaultTypeInput,
    defaultSubtitle:
      iconSubtitleInput.trim() || "Festive Celebration & Holiday",
    keywords: [],
    theme: previewTheme,
    themeKey: iconThemeKeyInput,
    artMode: iconArtModeInput,
    artValue: iconArtValueInput,
  };

  function openCreateIcon() {
    setEditorMode("create");
    setEditingIconId(null);
    setPreviousLabel("");
    setIconTitleInput("");
    setIconSubtitleInput("Festive Celebration & Holiday");
    setIconCategoryInput("INDIAN_FESTIVAL");
    setIconDefaultTypeInput("FESTIVAL");
    setIconThemeKeyInput("amberGold");
    setIconArtModeInput("svg");
    setIconArtValueInput("diwali");
    setEditorError("");
  }

  function openEditIcon(opt: HolidayIconOption) {
    setEditorMode("edit");
    setEditingIconId(opt.id);
    setPreviousLabel(opt.label);
    setIconTitleInput(opt.label);
    setIconSubtitleInput(opt.defaultSubtitle);
    setIconCategoryInput(opt.category);
    setIconDefaultTypeInput(opt.defaultType);
    setIconThemeKeyInput(opt.themeKey || inferThemeKeyFromTokens(opt.theme));
    setIconArtModeInput(opt.artMode || "svg");
    setIconArtValueInput(opt.artValue || opt.id);
    setEditorError("");
  }

  function closeEditor() {
    setEditorMode("closed");
    setEditingIconId(null);
    setEditorError("");
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setEditorError("");
    try {
      const dataUrl = await readUploadAsCompactDataUrl(file);
      if (dataUrl.length > 290_000) {
        setEditorError("Please choose a smaller icon image (under 250KB).");
        return;
      }
      setIconArtModeInput("image");
      setIconArtValueInput(dataUrl);
    } catch (err) {
      setEditorError(
        err instanceof Error ? err.message : "Failed to load uploaded image."
      );
    }
  }

  async function handleSaveIcon() {
    const cleanLabel = iconTitleInput.trim();
    if (!cleanLabel) {
      setEditorError("Please enter a Festive Icon Title.");
      return;
    }
    setEditorError("");
    setSavingIcon(true);
    try {
      const wasCreate = editorMode === "create";
      const res = await fetch("/api/attendance/holiday-icons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: wasCreate ? undefined : editingIconId,
          label: cleanLabel,
          defaultSubtitle:
            iconSubtitleInput.trim() || "Festive Celebration & Holiday",
          category: iconCategoryInput,
          defaultType: iconDefaultTypeInput,
          themeKey: iconThemeKeyInput,
          artMode: iconArtModeInput,
          artValue:
            iconArtModeInput === "emoji"
              ? iconArtValueInput.trim() || "🪔"
              : iconArtValueInput || "diwali",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditorError(data.error || "Failed to save festive icon.");
        return;
      }
      if (Array.isArray(data.icons)) {
        notifyHolidayIconsUpdated(data.icons, true);
      }
      const savedId = String(data.icon?.id || editingIconId || "diwali");
      onSelectIcon(savedId);
      const savedOpt =
        getEffectiveHolidayIcons().find((o) => o.id === savedId) || previewOpt;
      onIconSaved?.(savedOpt, {
        isNew: wasCreate,
        previousLabel: wasCreate ? undefined : previousLabel,
      });
      closeEditor();
    } catch {
      setEditorError("Network error while saving festive icon.");
    } finally {
      setSavingIcon(false);
    }
  }

  async function handleDeleteOrResetIcon() {
    if (!editingIconId) return;
    setEditorError("");
    setSavingIcon(true);
    try {
      const targetId = editingIconId;
      const wasCustom = targetId.startsWith("custom-");
      const res = await fetch(
        `/api/attendance/holiday-icons?id=${encodeURIComponent(targetId)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditorError(data.error || "Failed to reset or delete icon.");
        return;
      }
      if (Array.isArray(data.icons)) {
        notifyHolidayIconsUpdated(data.icons, true);
      }
      if (wasCustom && selectedIconId === targetId) {
        onSelectIcon("diwali");
      } else {
        onSelectIcon(targetId);
      }
      closeEditor();
    } catch {
      setEditorError("Network error while resetting festive icon.");
    } finally {
      setSavingIcon(false);
    }
  }

  return (
    <div
      data-testid="holiday-icon-picker"
      className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4 space-y-3.5"
    >
      {showTemplates && onApplyTemplate && (
        <div className="space-y-2 pb-3 border-b border-slate-200/80">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Quick Festival Presets (1-Click Fill)</span>
            </span>
            <span className="text-[10px] text-slate-500">
              Sets Name, Category, Icon &amp; Note — pick your date!
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
            {effectiveTemplates.map((tpl) => (
              <button
                key={`${tpl.icon}-${tpl.name}`}
                type="button"
                onClick={() => onApplyTemplate(tpl)}
                className={`px-2.5 py-1 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                  selectedIconId === tpl.icon
                    ? "border-indigo-500 bg-indigo-50 text-indigo-800 shadow-2xs"
                    : "border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/40 text-slate-700"
                }`}
              >
                <HolidayIconBadge iconId={tpl.icon} size="xs" />
                <span>{tpl.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Picker Header, Add/Edit Icon Controls & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <HolidayIconBadge iconId={activeOpt.id} size="sm" />
          <div>
            <div className="text-xs font-bold text-slate-900">
              Festival / Holiday Icon ({effectiveIcons.length} Available)
            </div>
            <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
              <span>
                Selected: <b className="text-indigo-700">{activeOpt.label}</b>
              </span>
              {canManageIcons && (
                <button
                  type="button"
                  data-testid="edit-selected-festive-icon-btn"
                  onClick={() => openEditIcon(activeOpt)}
                  className="px-2 py-0.5 rounded-md border border-indigo-200 bg-indigo-50/80 hover:bg-indigo-100 text-[10px] font-bold text-indigo-700 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Pencil className="w-2.5 h-2.5" />
                  <span>Edit Icon &amp; Title</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageIcons && (
            <button
              type="button"
              data-testid="add-festive-icon-btn"
              onClick={() =>
                editorMode === "create" ? closeEditor() : openCreateIcon()
              }
              className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {editorMode === "create"
                  ? "Close Icon Studio"
                  : "Add Festive Icon"}
              </span>
            </button>
          )}
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Diwali, Dhuleti, Labh..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800"
            />
          </div>
        </div>
      </div>

      {/* Inline Create / Edit Festive Icon & Title Studio (NO nested <form>!) */}
      {editorMode !== "closed" && canManageIcons && (
        <div
          data-testid="festive-icon-editor"
          className="rounded-2xl border border-indigo-200 bg-white p-4 space-y-3.5 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div
                className={`${BADGE_SIZE_CLASSES.sm} ${previewTheme.badgeBg} border ${previewTheme.border} flex items-center justify-center shrink-0 overflow-hidden`}
              >
                {renderOptionArtwork(previewOpt, "sm")}
              </div>
              <div>
                <div className="text-xs font-bold text-slate-900">
                  {editorMode === "create"
                    ? "Create New Festive Icon & Title"
                    : `Edit Festive Icon & Title (${previousLabel})`}
                </div>
                <div className="text-[11px] text-slate-500">
                  Changes apply organization-wide across Holidays, Attendance &amp; Dashboard
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={closeEditor}
              aria-label="Close festive icon editor"
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {editorError && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {editorError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                Festive Icon Title *
              </label>
              <input
                type="text"
                data-testid="festive-icon-title-input"
                value={iconTitleInput}
                onChange={(e) => setIconTitleInput(e.target.value)}
                placeholder="e.g., Holi / Dhuleti or Labh Pancham"
                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-900 bg-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                Category
              </label>
              <select
                value={iconCategoryInput}
                onChange={(e) =>
                  setIconCategoryInput(e.target.value as HolidayIconCategory)
                }
                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-white text-slate-800"
              >
                {HOLIDAY_ICON_CATEGORIES.filter((c) => c.id !== "ALL").map(
                  (c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  )
                )}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                Default Holiday Type
              </label>
              <select
                value={iconDefaultTypeInput}
                onChange={(e) =>
                  setIconDefaultTypeInput(
                    e.target.value as
                      | "PUBLIC"
                      | "FESTIVAL"
                      | "COMPANY"
                      | "OPTIONAL"
                  )
                }
                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-white text-slate-800"
              >
                <option value="FESTIVAL">Festival Holiday</option>
                <option value="PUBLIC">Public / National</option>
                <option value="COMPANY">Company Off</option>
                <option value="OPTIONAL">Optional / Restricted</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                Default Festive Subtitle
              </label>
              <input
                type="text"
                data-testid="festive-icon-subtitle-input"
                value={iconSubtitleInput}
                onChange={(e) => setIconSubtitleInput(e.target.value)}
                placeholder="e.g., Festival of Lights, Harmony & Prosperity"
                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-800 bg-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                Card Color Theme
              </label>
              <div className="flex flex-wrap gap-1.5">
                {HOLIDAY_THEME_PRESETS.map((preset) => {
                  const active = iconThemeKeyInput === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setIconThemeKeyInput(preset.id)}
                      className={`px-2 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
                        active
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: preset.accentHex }}
                      />
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Graphic / Artwork Picker Tabs */}
          <div className="space-y-2 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase text-slate-600">
                Festive Icon Artwork
              </span>
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
                {(
                  [
                    { id: "svg", label: "Vector Motif" },
                    { id: "emoji", label: "Emoji / Symbol" },
                    { id: "image", label: "Upload Icon" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`art-mode-${tab.id}`}
                    onClick={() => {
                      setIconArtModeInput(tab.id);
                      if (tab.id === "emoji" && iconArtValueInput.length > 8) {
                        setIconArtValueInput("🪔");
                      } else if (
                        tab.id === "svg" &&
                        !getBuiltInHolidayIconOption(iconArtValueInput)
                      ) {
                        setIconArtValueInput(
                          editingIconId && getBuiltInHolidayIconOption(editingIconId)
                            ? editingIconId
                            : "diwali"
                        );
                      }
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition ${
                      iconArtModeInput === tab.id
                        ? "bg-white text-indigo-700 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {iconArtModeInput === "svg" && (
              <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 gap-1.5 max-h-32 overflow-y-auto p-1.5 rounded-xl border border-slate-200 bg-slate-50/70">
                {svgMotifs.map((m) => {
                  const active = iconArtValueInput === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      title={m.label}
                      onClick={() => setIconArtValueInput(m.id)}
                      className={`p-1.5 rounded-lg border flex items-center justify-center cursor-pointer transition ${
                        active
                          ? "border-indigo-600 bg-indigo-50 ring-2 ring-indigo-500/20"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="w-7 h-7">
                        <HolidaySvgArt iconId={m.id} />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {iconArtModeInput === "emoji" && (
              <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70">
                <input
                  type="text"
                  maxLength={10}
                  value={iconArtValueInput}
                  onChange={(e) => setIconArtValueInput(e.target.value)}
                  placeholder="🪔"
                  className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-center text-lg"
                />
                <div className="flex flex-wrap gap-1.5">
                  {FESTIVE_EMOJI_SUGGESTIONS.map((em, idx) => (
                    <button
                      key={`${em}-${idx}`}
                      type="button"
                      onClick={() => setIconArtValueInput(em)}
                      className={`w-8 h-8 rounded-lg border text-base flex items-center justify-center cursor-pointer ${
                        iconArtValueInput === em
                          ? "border-indigo-600 bg-indigo-50"
                          : "border-slate-200 bg-white hover:bg-slate-50"
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {iconArtModeInput === "image" && (
              <div className="flex flex-wrap items-center gap-3 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70">
                <label className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:border-indigo-400 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer">
                  <ImagePlus className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Choose PNG / JPG / SVG</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
                {iconArtValueInput.startsWith("data:image/") ? (
                  <span className="text-[11px] font-semibold text-emerald-700">
                    Custom icon image ready
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-500">
                    Square PNG or SVG works best (auto-optimized).
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-2">
              {isEditingOverriddenBuiltin && (
                <button
                  type="button"
                  data-testid="reset-festive-icon-btn"
                  disabled={savingIcon}
                  onClick={handleDeleteOrResetIcon}
                  className="px-3 py-1.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset to Default</span>
                </button>
              )}
              {isEditingCustomIcon && (
                <button
                  type="button"
                  data-testid="delete-festive-icon-btn"
                  disabled={savingIcon}
                  onClick={handleDeleteOrResetIcon}
                  className="px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Custom Icon</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={closeEditor}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="save-festive-icon-btn"
                disabled={savingIcon}
                onClick={handleSaveIcon}
                className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <Check className="w-3.5 h-3.5" />
                <span>
                  {savingIcon ? "Saving..." : "Save Festive Icon"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Category Pills */}
      <div className="flex flex-wrap gap-1.5">
        {HOLIDAY_ICON_CATEGORIES.map((cat) => {
          const active = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                active
                  ? "bg-slate-900 text-white shadow-2xs"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Visual Icon Grid (wrapper div + sibling buttons so there is never a button inside a button) */}
      {filteredIcons.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500 bg-white rounded-xl border border-dashed border-slate-200">
          No festival icons matched &ldquo;{query}&rdquo;. Try searching another festival name or select &ldquo;All Icons&rdquo;.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 max-h-64 overflow-y-auto pr-1">
          {filteredIcons.map((opt) => {
            const isSelected = opt.id === selectedIconId;
            return (
              <div key={opt.id} className="relative group">
                <button
                  type="button"
                  data-testid={`holiday-icon-option-${opt.id}`}
                  onClick={() => onSelectIcon(opt.id)}
                  className={`w-full p-2 rounded-xl border text-left flex items-center gap-2 transition cursor-pointer ${
                    canManageIcons ? "pr-7" : ""
                  } ${
                    isSelected
                      ? "bg-indigo-50/90 border-indigo-600 ring-2 ring-indigo-500/20 shadow-2xs"
                      : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <HolidayIconBadge iconId={opt.id} size="sm" />
                  <div className="min-w-0 flex-1">
                    <span className="block text-[11px] font-semibold text-slate-800 leading-tight line-clamp-2">
                      {opt.label}
                    </span>
                    {(opt.isCustom || opt.isOverridden) && (
                      <span
                        className={`inline-block mt-0.5 text-[9px] font-bold uppercase tracking-wide ${
                          opt.isCustom ? "text-emerald-700" : "text-indigo-600"
                        }`}
                      >
                        {opt.isCustom ? "Custom" : "Edited"}
                      </span>
                    )}
                  </div>
                </button>
                {canManageIcons && (
                  <button
                    type="button"
                    data-testid={`edit-festive-icon-${opt.id}`}
                    title={`Edit icon & title for ${opt.label}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      openEditIcon(opt);
                    }}
                    className={`absolute top-1.5 right-1.5 p-1 rounded-md text-slate-400 hover:text-indigo-700 hover:bg-indigo-50 transition cursor-pointer ${
                      isSelected
                        ? "opacity-100"
                        : "opacity-0 group-hover:opacity-100 focus:opacity-100"
                    }`}
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function FestiveHolidayCard({
  holiday,
  formattedDate,
  workingDaysArray = [1, 2, 3, 4, 5, 6],
  declaredDateSet,
  compact = false,
  canManage = false,
  onEdit,
  onDelete,
}: {
  holiday: {
    id: string;
    date: string;
    name: string;
    type: string;
    icon?: string | null;
    notes?: string | null;
  };
  formattedDate: string;
  workingDaysArray?: number[];
  declaredDateSet?: Set<string>;
  compact?: boolean;
  canManage?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const { version } = useHolidayIconCatalog();
  const opt: HolidayIconOption = useMemo(
    () => resolveHolidayOption(holiday),
    [holiday, version]
  );
  const catMeta = useMemo(
    () => getHolidayCategoryMeta(holiday.type),
    [holiday.type]
  );
  const timing = useMemo(
    () =>
      getHolidayTimingMeta(
        holiday.date,
        workingDaysArray,
        declaredDateSet
      ),
    [holiday.date, workingDaysArray, declaredDateSet]
  );

  const subtitleText =
    (holiday.notes || "").trim() || opt.defaultSubtitle;

  return (
    <div
      data-testid="festive-holiday-card"
      className={`group relative rounded-2xl border ${opt.theme.border} ${opt.theme.cardBg} overflow-hidden shadow-2xs hover:shadow-md transition-all flex flex-col justify-between ${
        timing.status === "PAST" ? "opacity-90" : ""
      }`}
    >
      {/* Top Festive Gradient Strip */}
      <div className={`h-1.5 w-full bg-gradient-to-r ${opt.theme.accentGradient}`} />

      <div className={compact ? "p-3.5 space-y-2.5" : "p-4 sm:p-5 space-y-3.5"}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <HolidayIconBadge
              holiday={holiday}
              size={compact ? "md" : "lg"}
            />

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${catMeta.badgeClass}`}
                >
                  {catMeta.label}
                </span>
                {timing.isLongWeekend && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold whitespace-nowrap inline-flex items-center gap-0.5">
                    <Sparkles className="w-2.5 h-2.5" />
                    <span>Long Weekend</span>
                  </span>
                )}
                {timing.fallsOnWeeklyOff && (
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-semibold whitespace-nowrap">
                    Weekly Off
                  </span>
                )}
              </div>

              <h3
                className={`font-bold text-slate-900 mt-1.5 leading-snug ${
                  compact ? "text-sm" : "text-base"
                }`}
              >
                {holiday.name || opt.label}
              </h3>

              <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">
                {subtitleText}
              </p>
            </div>
          </div>

          {/* Crisp Calendar Tear-Sheet Date Tile */}
          <div className="shrink-0 flex flex-col items-center">
            <div className="w-12 rounded-xl border border-slate-200/90 bg-white shadow-2xs overflow-hidden text-center">
              <div
                className={`py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-white bg-gradient-to-r ${opt.theme.accentGradient}`}
              >
                {timing.shortMonth}
              </div>
              <div className="py-1 text-base font-extrabold text-slate-900 leading-none">
                {timing.dayNumber}
              </div>
              <div className="pb-1 text-[9px] font-semibold text-slate-500">
                {timing.shortWeekday}
              </div>
            </div>
          </div>
        </div>

        {/* Footer Strip: Formatted Date + Countdown + Admin/Manager Actions */}
        <div className="pt-2.5 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span className="font-semibold text-slate-800">
              {timing.weekday}
            </span>
            <span className="text-slate-300">•</span>
            <span className="font-mono text-[11px] font-semibold text-slate-700">
              {formattedDate}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                timing.status === "TODAY"
                  ? "bg-emerald-600 text-white"
                  : timing.status === "UPCOMING"
                  ? `${opt.theme.pillBg} ${opt.theme.pillText} border ${opt.theme.pillBorder}`
                  : "bg-slate-100 text-slate-500 border border-slate-200"
              }`}
            >
              {timing.countdownLabel}
            </span>

            {canManage && onEdit && (
              <button
                type="button"
                onClick={onEdit}
                title="Edit Holiday & Icon"
                className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-white/90 transition cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            )}
            {canManage && onDelete && (
              <button
                type="button"
                onClick={onDelete}
                title="Remove Holiday"
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-white/90 transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

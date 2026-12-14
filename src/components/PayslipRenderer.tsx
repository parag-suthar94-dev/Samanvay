"use client";

import React from "react";
import { amountInWordsINR } from "@/lib/payroll";
import {
  DEFAULT_PAYSLIP_REF_CONFIG,
  DEFAULT_PAYSLIP_TITLE_CONFIG,
  formatPayslipRefNumber,
  formatPayslipTitleText,
  type PayslipBoxAlign,
  type PayslipConfig,
} from "@/lib/payslip-config";
import { StyledBrandText } from "@/components/BrandTextColorEditor";
import { useWorkspaceSession } from "@/components/AppShell";
import {
  DEFAULT_DATE_FORMAT,
  formatDateWithPattern,
  type DateFormatPattern,
} from "@/lib/datetime-format";

export interface PayslipEmployeeData {
  id: string;
  empCode: string;
  name: string;
  department: string;
  designation: string;
  joinDate: string;
  organizationId?: string | null;
  company?: string | null;
  workLocation?: string | null;
  monthlySalary: number;
  bankName: string | null;
  bankAccountNo: string | null;
  ifscCode: string | null;
  panNumber: string | null;
}

export interface PayslipPayrollData {
  month: string;
  totalCalendarDays: number;
  scheduledWorkDays: number;
  presentDays: number;
  paidLeaveDays: number;
  freeLeaveDays: number;
  unpaidLeaveDays: number;
  absentDays: number;
  sandwichExtraDays: number;
  totalLopDays: number;
  basicEarned: number;
  hraEarned: number;
  allowanceEarned: number;
  bonusAmount: number;
  grossSalary: number;
  lopDeduction: number;
  pfDeduction: number;
  ptDeduction: number;
  tdsDeduction?: number;
  otherDeduction: number;
  totalDeductions: number;
  netPayable: number;
  deductModeApplied: string;
  status: string;
  paidDate?: string | null;
}

export interface PayslipMonthRevision {
  id: string;
  revisionType: "INCREMENT" | "DECREMENT" | "ADJUSTMENT";
  effectiveDate: string; // YYYY-MM-DD
  previousMonthlySalary: number;
  newMonthlySalary: number;
  deltaAmount: number; // positive for increment, negative for decrement
  deltaPercent: number;
  reason: string;
  count?: number;
}

export interface PayslipRevisionLine {
  label: string;
  effectiveDate: string;
  amount: number;
  deltaPercent: number;
  previousMonthlySalary: number;
  newMonthlySalary: number;
  reason: string;
}

export interface PayslipEarningsDisplay {
  displayBasic: number;
  displayHra: number;
  displaySpecial: number;
  revisionLine: PayslipRevisionLine | null;
}

export interface PayslipOrgData {
  companyName: string;
  companyTagline?: string;
  companyAddress: string;
  companyLogo?: string | null;
  companyEmail?: string;
  companyPhone?: string;
  companyWebsite?: string;
  companyTaxId?: string;
}

export default function PayslipRenderer({
  emp,
  payroll: p,
  org,
  config,
  month,
  pageBreakAfter = false,
  dateFormat,
  earningsDisplay,
}: {
  emp: PayslipEmployeeData;
  payroll: PayslipPayrollData;
  org: PayslipOrgData;
  config: PayslipConfig;
  month: string;
  pageBreakAfter?: boolean;
  dateFormat?: DateFormatPattern;
  earningsDisplay?: PayslipEarningsDisplay;
}) {
  const { dateFormat: sessionDateFormat } = useWorkspaceSession();
  const effectiveDateFormat =
    dateFormat || sessionDateFormat || DEFAULT_DATE_FORMAT;
  const f = config.fields;
  const cur = config.currencySymbol || "₹";
  const tc = config.titleConfig || DEFAULT_PAYSLIP_TITLE_CONFIG;
  const rc = config.refConfig || DEFAULT_PAYSLIP_REF_CONFIG;
  const renderedTitleText = formatPayslipTitleText(config, month);
  const showTitle =
    tc.displayMode !== "HIDDEN" && renderedTitleText.trim().length > 0;
  const showRef = Boolean(rc.enabled && f.refNumber !== false);
  const refNumberValue = showRef
    ? formatPayslipRefNumber(config, emp.empCode, month, p.paidDate)
    : "";
  const refDisplayText =
    showRef && rc.label
      ? `${rc.label}${rc.labelSeparator ?? " "}${refNumberValue}`
      : refNumberValue;

  const themeMap: Record<
    string,
    {
      badgeBg: string;
      headerBorder: string;
      bannerBg: string;
      tableHead: string;
      netBox: string;
      netSub: string;
    }
  > = {
    SLATE: {
      badgeBg: "bg-slate-900 text-white",
      headerBorder: "border-slate-900",
      bannerBg: "bg-slate-900 text-white",
      tableHead: "bg-slate-100 text-slate-800 border-slate-300",
      netBox: "bg-slate-900 text-white",
      netSub: "text-slate-300",
    },
    INDIGO: {
      badgeBg: "bg-indigo-700 text-white",
      headerBorder: "border-indigo-700",
      bannerBg: "bg-indigo-950 text-white",
      tableHead: "bg-indigo-50 text-indigo-950 border-indigo-200",
      netBox: "bg-indigo-900 text-white",
      netSub: "text-indigo-200",
    },
    EMERALD: {
      badgeBg: "bg-emerald-800 text-white",
      headerBorder: "border-emerald-800",
      bannerBg: "bg-emerald-950 text-white",
      tableHead: "bg-emerald-50 text-emerald-950 border-emerald-200",
      netBox: "bg-emerald-900 text-white",
      netSub: "text-emerald-200",
    },
    MINIMAL_BW: {
      badgeBg: "bg-white text-slate-900 border border-slate-900",
      headerBorder: "border-slate-900",
      bannerBg: "bg-slate-50 text-slate-900 border border-slate-300",
      tableHead: "bg-slate-50 text-slate-900 border-slate-400",
      netBox: "bg-white text-slate-900 border-2 border-slate-900",
      netSub: "text-slate-600",
    },
    CUSTOM: {
      badgeBg: "text-white",
      headerBorder: "",
      bannerBg: "text-white",
      tableHead: "text-slate-900 border-slate-300",
      netBox: "text-white",
      netSub: "text-white/85",
    },
  };
  const isCustomTheme = config.accentTheme === "CUSTOM";
  const theme = themeMap[config.accentTheme] || themeMap.SLATE;

  const c1 = config.customPrimaryColor || "#1e1b4b";
  const c2 = config.customSecondaryColor || "#4f46e5";
  const c3 = config.customTertiaryColor || "#0d9488";
  const angle = Number.isFinite(config.gradientAngle)
    ? config.gradientAngle
    : 135;
  const customMode = config.customColorMode || "GRADIENT";

  const gradientCss = config.useThirdColorStop
    ? `linear-gradient(${angle}deg, ${c1}, ${c2}, ${c3})`
    : `linear-gradient(${angle}deg, ${c1}, ${c2})`;

  const printExact: React.CSSProperties = {
    WebkitPrintColorAdjust: "exact",
    printColorAdjust: "exact",
  };

  const badgeStyle: React.CSSProperties | undefined = isCustomTheme
    ? {
        ...printExact,
        background:
          customMode === "GRADIENT"
            ? gradientCss
            : customMode === "DUAL_TONE"
            ? c2
            : c1,
        color: "#ffffff",
      }
    : undefined;

  const headerBorderStyle: React.CSSProperties | undefined = isCustomTheme
    ? {
        borderColor: customMode === "DUAL_TONE" ? c2 : c1,
      }
    : undefined;

  const bannerStyle: React.CSSProperties | undefined = isCustomTheme
    ? {
        ...printExact,
        background: customMode === "GRADIENT" ? gradientCss : c1,
        color: "#ffffff",
      }
    : undefined;

  const tableHeadStyle: React.CSSProperties | undefined = isCustomTheme
    ? {
        ...printExact,
        backgroundColor:
          customMode === "DUAL_TONE" ? `${c2}18` : `${c1}14`,
        borderColor: customMode === "DUAL_TONE" ? `${c2}45` : `${c1}40`,
        color: customMode === "DUAL_TONE" ? c2 : c1,
      }
    : undefined;

  const netBoxStyle: React.CSSProperties | undefined = isCustomTheme
    ? {
        ...printExact,
        background:
          customMode === "GRADIENT"
            ? gradientCss
            : customMode === "DUAL_TONE"
            ? `linear-gradient(90deg, ${c1} 0%, ${c1} 65%, ${c2} 100%)`
            : c1,
        color: "#ffffff",
      }
    : undefined;

  const effectiveLogo =
    config.logoSource === "CUSTOM" ? config.customLogoUrl : org.companyLogo;

  const effectiveTagline = (
    config.taglineSource === "CUSTOM"
      ? config.customTagline || ""
      : org.companyTagline || ""
  ).trim();

  const watermarkSrc = config.showWatermark
    ? config.watermarkSource === "CUSTOM_IMAGE"
      ? config.watermarkImageUrl
      : config.watermarkSource === "PAYSLIP_LOGO"
      ? effectiveLogo
      : org.companyLogo
    : null;

  const watermarkWidthPx =
    config.watermarkSize === "SM"
      ? 180
      : config.watermarkSize === "LG"
      ? 420
      : 300;

  const logoHeightClass =
    config.logoSize === "SM"
      ? "h-9"
      : config.logoSize === "LG"
      ? "h-18"
      : "h-13";

  const showLogo = Boolean(effectiveLogo && config.logoPosition !== "HIDDEN");

  const contactParts = [
    org.companyEmail,
    org.companyPhone,
    org.companyWebsite,
  ].filter(Boolean);

  // Employee summary items based on visibility toggles
  const empInfoItems: { label: string; value: string; mono?: boolean; span2?: boolean }[] = [
    { label: "Employee Name", value: emp.name },
  ];
  if (f.empCode) {
    empInfoItems.push({ label: "Employee Code", value: emp.empCode, mono: true });
  }
  if (showRef && rc.position === "EMPLOYEE_GRID") {
    const cleanRefGridLabel =
      (rc.label || "Reference No.").replace(/[:\s]+$/, "").trim() ||
      "Reference No.";
    empInfoItems.push({
      label: cleanRefGridLabel,
      value: refNumberValue,
      mono: rc.fontFamily === "MONO",
    });
  }
  if (f.department) {
    empInfoItems.push({ label: "Department", value: emp.department || "—" });
  }
  if (f.designation) {
    empInfoItems.push({ label: "Designation", value: emp.designation || "—" });
  }
  if (f.joinDate) {
    empInfoItems.push({
      label: "Date of Joining",
      value: emp.joinDate
        ? formatDateWithPattern(emp.joinDate, effectiveDateFormat)
        : "—",
    });
  }
  if (f.paidDate !== false && p.paidDate) {
    empInfoItems.push({
      label: "Payment Date",
      value: formatDateWithPattern(p.paidDate, effectiveDateFormat),
    });
  }
  if (f.workLocation) {
    empInfoItems.push({
      label: "Work Location",
      value: emp.workLocation || "Head Office",
    });
  }
  if (f.panNumber) {
    empInfoItems.push({
      label: "PAN Number",
      value: emp.panNumber || "—",
      mono: true,
    });
  }
  if (f.bankAccount) {
    empInfoItems.push({
      label: "Bank & Account Number",
      value: emp.bankName
        ? `${emp.bankName} — A/C ${emp.bankAccountNo || "—"}`
        : emp.bankAccountNo || "—",
    });
  }
  if (f.ifscCode) {
    empInfoItems.push({
      label: "IFSC Code",
      value: emp.ifscCode || "—",
      mono: true,
    });
  }

  // Attendance counters
  const attCounters: { label: string; value: number; color: string }[] = [];
  if (f.monthDays)
    attCounters.push({
      label: "Month Days",
      value: p.totalCalendarDays,
      color: "text-slate-900",
    });
  if (f.workDays)
    attCounters.push({
      label: "Work Days",
      value: p.scheduledWorkDays,
      color: "text-slate-900",
    });
  if (f.presentDays)
    attCounters.push({
      label: "Present",
      value: p.presentDays,
      color: "text-emerald-700",
    });
  if (f.freeLeaveDays)
    attCounters.push({
      label: "Free Leave",
      value: p.freeLeaveDays,
      color: "text-teal-700",
    });
  if (f.paidLeaveDays)
    attCounters.push({
      label: "Paid Leave",
      value: p.paidLeaveDays,
      color: "text-violet-700",
    });
  if (f.lopDays)
    attCounters.push({
      label: "LOP / Sandwich",
      value: p.totalLopDays,
      color: "text-rose-700",
    });

  // Earnings rows
  const displayBasic = earningsDisplay ? earningsDisplay.displayBasic : p.basicEarned;
  const displayHra = earningsDisplay ? earningsDisplay.displayHra : p.hraEarned;
  const displaySpecial = earningsDisplay
    ? earningsDisplay.displaySpecial
    : p.allowanceEarned;
  const revisionLine = earningsDisplay?.revisionLine ?? null;
  const formattedRevisionDate = revisionLine?.effectiveDate
    ? formatDateWithPattern(revisionLine.effectiveDate, effectiveDateFormat)
    : "";

  const earningRows: {
    label: string;
    amount: number;
    highlight?: boolean;
    tone?: "increment" | "decrement";
    signed?: boolean;
  }[] = [];
  if (f.basicSalary && (f.showZeroRows || displayBasic > 0)) {
    earningRows.push({ label: "Basic Salary", amount: displayBasic });
  }
  if (f.hra && (f.showZeroRows || displayHra > 0)) {
    earningRows.push({
      label: "House Rent Allowance (HRA)",
      amount: displayHra,
    });
  }
  if (f.specialAllowance && (f.showZeroRows || displaySpecial > 0)) {
    earningRows.push({ label: "Special Allowance", amount: displaySpecial });
  }
  if (revisionLine && revisionLine.amount !== 0) {
    earningRows.push({
      label: `${revisionLine.label} (w.e.f. ${formattedRevisionDate || revisionLine.effectiveDate})`,
      amount: revisionLine.amount,
      tone: revisionLine.amount > 0 ? "increment" : "decrement",
      signed: true,
    });
  }
  if (f.bonus && (f.showZeroRows || p.bonusAmount > 0)) {
    earningRows.push({
      label: "Bonus / Overtime / Incentive",
      amount: p.bonusAmount,
      highlight: true,
    });
  }

  // Deductions rows
  const deductionRows: { label: string; amount: number; danger?: boolean }[] = [];
  if (f.lopDeduction && (f.showZeroRows || p.lopDeduction > 0 || p.totalLopDays > 0)) {
    deductionRows.push({
      label: `Unpaid / Sandwich Leave LOP (${p.totalLopDays}d)`,
      amount: p.lopDeduction,
      danger: true,
    });
  }
  if (f.pfDeduction && (f.showZeroRows || p.pfDeduction > 0)) {
    deductionRows.push({
      label: "Provident Fund (PF)",
      amount: p.pfDeduction,
    });
  }
  if (f.ptDeduction && (f.showZeroRows || p.ptDeduction > 0)) {
    deductionRows.push({
      label: "Professional Tax (PT)",
      amount: p.ptDeduction,
    });
  }
  if (f.tdsDeduction && (f.showZeroRows || (p.tdsDeduction || 0) > 0)) {
    deductionRows.push({
      label: "Income Tax / TDS Deduction",
      amount: p.tdsDeduction || 0,
    });
  }
  if (f.otherDeduction && (f.showZeroRows || p.otherDeduction > 0)) {
    deductionRows.push({
      label: "Advance / Other Deduction",
      amount: p.otherDeduction,
    });
  }

  const accentHexMap: Record<string, string> = {
    SLATE: "#0f172a",
    INDIGO: "#4338ca",
    EMERALD: "#065f46",
    MINIMAL_BW: "#0f172a",
    CUSTOM: customMode === "DUAL_TONE" ? c2 : c1,
  };
  const accentPrimaryHex = accentHexMap[config.accentTheme] || "#0f172a";

  function resolveTextAlign(
    boxAlign: PayslipBoxAlign,
    fallback: "left" | "center" | "right"
  ): "left" | "center" | "right" {
    if (boxAlign === "LEFT") return "left";
    if (boxAlign === "CENTER") return "center";
    if (boxAlign === "RIGHT") return "right";
    return fallback;
  }

  function renderRefBlock(
    inCompactBanner: boolean,
    inheritedAlign: "left" | "center" | "right" = "center"
  ) {
    if (!showRef || rc.position === "EMPLOYEE_GRID") return null;
    const isDarkBanner =
      inCompactBanner && config.accentTheme !== "MINIMAL_BW";
    const align = resolveTextAlign(rc.align, inheritedAlign);

    let boxStyle: React.CSSProperties = {
      ...printExact,
      fontSize: `${rc.fontSizePx}px`,
      fontWeight: rc.bold ? 700 : 500,
      letterSpacing: `${rc.letterSpacingEm}em`,
    };
    let boxClass = `inline-block ${
      rc.fontFamily === "MONO" ? "font-mono" : "font-sans"
    }`;

    if (rc.visualStyle === "PILL_BADGE") {
      boxClass += isDarkBanner
        ? " rounded-full px-2.5 py-0.5 bg-white/15 border border-white/25 text-white"
        : " rounded-full px-2.5 py-0.5 bg-slate-100 border border-slate-300 text-slate-800";
    } else if (rc.visualStyle === "ACCENT_TAG") {
      boxClass += " rounded-md px-2.5 py-0.5 border";
      if (isDarkBanner) {
        boxStyle = {
          ...boxStyle,
          backgroundColor: "rgba(255,255,255,0.16)",
          borderColor: "rgba(255,255,255,0.35)",
          color: "#ffffff",
        };
      } else {
        boxStyle = {
          ...boxStyle,
          backgroundColor: `${rc.customColor || accentPrimaryHex}12`,
          borderColor: `${rc.customColor || accentPrimaryHex}45`,
          color: rc.customColor || accentPrimaryHex,
        };
      }
    } else if (rc.visualStyle === "BOXED") {
      boxClass += isDarkBanner
        ? " rounded-md px-2.5 py-0.5 border border-white/40 text-white"
        : " rounded-md px-2.5 py-0.5 border border-slate-400 bg-white text-slate-900";
    } else {
      boxClass += isDarkBanner ? " text-white/90" : " text-slate-600";
    }

    if (rc.customColor && rc.visualStyle !== "ACCENT_TAG") {
      boxStyle.color = rc.customColor;
      if (rc.visualStyle === "BOXED" || rc.visualStyle === "PILL_BADGE") {
        boxStyle.borderColor = `${rc.customColor}66`;
      }
    }

    return (
      <div
        style={{
          textAlign: align,
          marginTop: `${rc.marginTopPx}px`,
          marginBottom: `${rc.marginBottomPx}px`,
        }}
      >
        <span style={boxStyle} className={boxClass}>
          {refDisplayText}
        </span>
      </div>
    );
  }

  function renderTitleElement(inCompactBanner: boolean) {
    if (!showTitle) return null;
    const isDarkBanner =
      inCompactBanner && config.accentTheme !== "MINIMAL_BW";

    const baseStyle: React.CSSProperties = {
      ...printExact,
      fontSize: `${tc.fontSizePx}px`,
      fontWeight: tc.bold ? 700 : 500,
      letterSpacing: `${tc.letterSpacingEm}em`,
      wordSpacing: tc.wordSpacingPx ? `${tc.wordSpacingPx}px` : undefined,
    };

    if (tc.visualStyle === "FULL_BAR") {
      const style: React.CSSProperties = {
        ...baseStyle,
        ...(isCustomTheme ? badgeStyle : {}),
        ...(isDarkBanner
          ? { background: "rgba(255,255,255,0.16)", color: "#ffffff" }
          : {}),
        padding: `${tc.paddingY}px ${tc.paddingX}px`,
        ...(tc.customBgColor ? { background: tc.customBgColor } : {}),
        ...(tc.customTextColor ? { color: tc.customTextColor } : {}),
      };
      return (
        <div
          style={style}
          className={`block w-full rounded-lg ${
            !isDarkBanner && !tc.customBgColor ? theme.badgeBg : ""
          }`}
        >
          {renderedTitleText}
        </div>
      );
    }

    if (tc.visualStyle === "OUTLINE_BADGE") {
      const borderCol =
        tc.customTextColor || (isDarkBanner ? "#ffffff" : accentPrimaryHex);
      const style: React.CSSProperties = {
        ...baseStyle,
        borderColor: borderCol,
        color: borderCol,
        backgroundColor:
          tc.customBgColor ||
          (isDarkBanner ? "rgba(255,255,255,0.08)" : "#ffffff"),
        padding: `${tc.paddingY}px ${tc.paddingX}px`,
      };
      return (
        <div style={style} className="inline-block rounded-lg border-2">
          {renderedTitleText}
        </div>
      );
    }

    if (tc.visualStyle === "UNDERLINED") {
      const textCol =
        tc.customTextColor || (isDarkBanner ? "#ffffff" : accentPrimaryHex);
      const style: React.CSSProperties = {
        ...baseStyle,
        color: textCol,
        borderBottom: `2px solid ${textCol}`,
        backgroundColor: tc.customBgColor || undefined,
        padding: `${tc.paddingY}px ${Math.min(tc.paddingX, 6)}px`,
      };
      return <div style={style} className="inline-block">{renderedTitleText}</div>;
    }

    if (tc.visualStyle === "PLAIN_TEXT") {
      const textCol =
        tc.customTextColor || (isDarkBanner ? "#ffffff" : accentPrimaryHex);
      const style: React.CSSProperties = {
        ...baseStyle,
        color: textCol,
        backgroundColor: tc.customBgColor || undefined,
        paddingTop: `${tc.paddingY}px`,
        paddingBottom: `${tc.paddingY}px`,
        paddingLeft: tc.customBgColor ? `${tc.paddingX}px` : undefined,
        paddingRight: tc.customBgColor ? `${tc.paddingX}px` : undefined,
      };
      return (
        <div style={style} className="inline-block rounded-md">
          {renderedTitleText}
        </div>
      );
    }

    // Default: "BADGE"
    const style: React.CSSProperties = {
      ...baseStyle,
      ...(isCustomTheme ? badgeStyle : {}),
      ...(isDarkBanner
        ? { background: "rgba(255,255,255,0.16)", color: "#ffffff" }
        : {}),
      padding: `${tc.paddingY}px ${tc.paddingX}px`,
      ...(tc.customBgColor ? { background: tc.customBgColor } : {}),
      ...(tc.customTextColor ? { color: tc.customTextColor } : {}),
    };
    return (
      <div
        style={style}
        className={`inline-block rounded-lg ${
          !isDarkBanner && !tc.customBgColor ? theme.badgeBg : ""
        }`}
      >
        {renderedTitleText}
      </div>
    );
  }

  function renderTitleCluster(
    inCompactBanner: boolean,
    defaultAlign: "LEFT" | "CENTER" | "RIGHT"
  ) {
    const fallbackAlign = defaultAlign.toLowerCase() as
      | "left"
      | "center"
      | "right";
    const effectiveAlign = resolveTextAlign(tc.align, fallbackAlign);
    const hasAboveRef = showRef && rc.position === "ABOVE_TITLE";
    const hasBelowRef = showRef && rc.position === "BELOW_TITLE";
    if (!showTitle && !hasAboveRef && !hasBelowRef) return null;

    return (
      <div
        className={
          tc.visualStyle === "FULL_BAR" || effectiveAlign === "center"
            ? "w-full"
            : ""
        }
        style={{
          textAlign: effectiveAlign,
          marginTop: `${tc.marginTopPx}px`,
          marginBottom: `${tc.marginBottomPx}px`,
        }}
      >
        {hasAboveRef && renderRefBlock(inCompactBanner, effectiveAlign)}
        {renderTitleElement(inCompactBanner)}
        {hasBelowRef && renderRefBlock(inCompactBanner, effectiveAlign)}
      </div>
    );
  }

  const logoElement = showLogo ? (
    <img
      src={effectiveLogo!}
      alt={org.companyName}
      className={`${logoHeightClass} w-auto max-w-[180px] object-contain shrink-0`}
    />
  ) : null;

  const fullWidthTitleInsideHeader =
    tc.position === "HEADER_DEFAULT" &&
    (tc.visualStyle === "FULL_BAR" || tc.align === "CENTER");

  const metaStatusLine =
    f.statusBadge || f.deductionRule ? (
      <div className="text-[11px] opacity-80 mt-1">
        {f.statusBadge && (
          <span>
            Status: <b>{p.status}</b>
            {p.status === "PAID" && p.paidDate
              ? ` (${formatDateWithPattern(p.paidDate, effectiveDateFormat)})`
              : ""}
          </span>
        )}
        {f.statusBadge && f.deductionRule && <span> • </span>}
        {f.deductionRule && (
          <span>
            Rule:{" "}
            {p.deductModeApplied === "SANDWICH"
              ? "Sandwich Deduct"
              : "Just Taken Deduct"}
          </span>
        )}
      </div>
    ) : null;

  return (
    <div
      className={`relative overflow-hidden bg-white rounded-2xl border border-slate-300 shadow-xs p-7 sm:p-8 max-w-4xl mx-auto print:shadow-none print:rounded-none print:border-slate-400 ${
        pageBreakAfter ? "payslip-page-break" : ""
      }`}
    >
      {/* BACKGROUND WATERMARK LAYER */}
      {watermarkSrc && (
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-0 overflow-hidden"
        >
          <img
            src={watermarkSrc}
            alt=""
            style={{
              width: `${watermarkWidthPx}px`,
              maxWidth: "78%",
              opacity: Math.min(0.4, Math.max(0.02, config.watermarkOpacity || 0.07)),
              transform: `rotate(${config.watermarkRotation ?? -20}deg)`,
              objectFit: "contain",
            }}
          />
        </div>
      )}

      <div className="relative z-10">
      {showRef && rc.position === "TOP_BAR" && (
        <div className="pb-2">{renderRefBlock(false, "right")}</div>
      )}
      {tc.position === "ABOVE_HEADER" && (
        <div className="pb-3">{renderTitleCluster(false, "CENTER")}</div>
      )}
      {/* HEADER */}
      {config.headerStyle === "CENTERED_FORMAL" ? (
        <div
          style={headerBorderStyle}
          className={`border-b-2 ${theme.headerBorder} pb-4 text-center space-y-2`}
        >
          {showLogo && (
            <div
              className={`flex ${
                config.logoPosition === "LEFT"
                  ? "justify-start"
                  : config.logoPosition === "RIGHT"
                  ? "justify-end"
                  : "justify-center"
              }`}
            >
              {logoElement}
            </div>
          )}
          <div>
            <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
              <StyledBrandText
                text={org.companyName}
                config={config.companyNameColor}
              />
            </h2>
            {f.companyTagline && effectiveTagline && (
              <p className="text-xs font-medium italic text-indigo-700 mt-0.5">
                <StyledBrandText
                  text={effectiveTagline}
                  config={config.taglineColor}
                />
              </p>
            )}
            {f.companyAddress && org.companyAddress && (
              <p className="text-xs text-slate-600 mt-0.5">
                {org.companyAddress}
              </p>
            )}
            {f.companyContact && contactParts.length > 0 && (
              <p className="text-[11px] text-slate-500 mt-0.5">
                {contactParts.join(" • ")}
              </p>
            )}
            {f.companyTaxId && org.companyTaxId && (
              <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                {org.companyTaxId}
              </p>
            )}
          </div>
          <div className="pt-1">
            {tc.position === "HEADER_DEFAULT" &&
              renderTitleCluster(false, "CENTER")}
            {metaStatusLine}
          </div>
        </div>
      ) : config.headerStyle === "COMPACT_BANNER" ? (
        <div style={bannerStyle} className={`rounded-xl p-5 mb-2 ${theme.bannerBg}`}>
          {showLogo && config.logoPosition === "CENTER" && (
            <div className="flex justify-center mb-3">
              <div className="bg-white rounded-xl p-2">{logoElement}</div>
            </div>
          )}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              {showLogo && config.logoPosition === "LEFT" && (
                <div className="bg-white rounded-xl p-1.5 shrink-0">
                  {logoElement}
                </div>
              )}
              <div>
                <h2 className="text-lg sm:text-xl font-extrabold tracking-tight">
                  <StyledBrandText
                    text={org.companyName}
                    config={config.companyNameColor}
                  />
                </h2>
                {f.companyTagline && effectiveTagline && (
                  <p className="text-xs font-medium italic opacity-90 mt-0.5">
                    <StyledBrandText
                      text={effectiveTagline}
                      config={config.taglineColor}
                    />
                  </p>
                )}
                {f.companyAddress && org.companyAddress && (
                  <p className="text-xs opacity-85 mt-0.5">
                    {org.companyAddress}
                  </p>
                )}
                {f.companyContact && contactParts.length > 0 && (
                  <p className="text-[11px] opacity-75 mt-0.5">
                    {contactParts.join(" • ")}
                  </p>
                )}
                {f.companyTaxId && org.companyTaxId && (
                  <p className="text-[11px] font-mono opacity-75 mt-0.5">
                    {org.companyTaxId}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3 sm:text-right">
              <div>
                {!fullWidthTitleInsideHeader &&
                  tc.position === "HEADER_DEFAULT" &&
                  renderTitleCluster(true, "RIGHT")}
                {metaStatusLine}
              </div>
              {showLogo && config.logoPosition === "RIGHT" && (
                <div className="bg-white rounded-xl p-1.5 shrink-0">
                  {logoElement}
                </div>
              )}
            </div>
          </div>
          {fullWidthTitleInsideHeader && (
            <div className="pt-2.5">{renderTitleCluster(true, "CENTER")}</div>
          )}
        </div>
      ) : (
        /* CLASSIC_SPLIT */
        <div
          style={headerBorderStyle}
          className={`border-b-2 ${theme.headerBorder} pb-4 space-y-2`}
        >
          {showLogo && config.logoPosition === "CENTER" && (
            <div className="flex justify-center pb-1">{logoElement}</div>
          )}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex items-start gap-3.5">
              {showLogo && config.logoPosition === "LEFT" && logoElement}
              <div>
                <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
                  <StyledBrandText
                    text={org.companyName}
                    config={config.companyNameColor}
                  />
                </h2>
                {f.companyTagline && effectiveTagline && (
                  <p className="text-xs font-medium italic text-indigo-700 mt-0.5">
                    <StyledBrandText
                      text={effectiveTagline}
                      config={config.taglineColor}
                    />
                  </p>
                )}
                {f.companyAddress && org.companyAddress && (
                  <p className="text-xs text-slate-600 mt-0.5">
                    {org.companyAddress}
                  </p>
                )}
                {f.companyContact && contactParts.length > 0 && (
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {contactParts.join(" • ")}
                  </p>
                )}
                {f.companyTaxId && org.companyTaxId && (
                  <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                    {org.companyTaxId}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-start gap-3 sm:text-right">
              <div>
                {!fullWidthTitleInsideHeader &&
                  tc.position === "HEADER_DEFAULT" &&
                  renderTitleCluster(false, "RIGHT")}
                {metaStatusLine && (
                  <div className="text-slate-500">{metaStatusLine}</div>
                )}
              </div>
              {showLogo && config.logoPosition === "RIGHT" && logoElement}
            </div>
          </div>
          {fullWidthTitleInsideHeader && (
            <div className="pt-1">{renderTitleCluster(false, "CENTER")}</div>
          )}
        </div>
      )}

      {tc.position === "BELOW_HEADER" && (
        <div className="pt-3">{renderTitleCluster(false, "CENTER")}</div>
      )}
      {showRef && rc.position === "BELOW_HEADER_BAR" && (
        <div className="pt-2">{renderRefBlock(false, "center")}</div>
      )}

      {/* EMPLOYEE SUMMARY GRID */}
      <div
        className={`grid ${
          config.employeeGridCols === 2
            ? "grid-cols-1 sm:grid-cols-2"
            : "grid-cols-2 sm:grid-cols-4"
        } gap-y-3 gap-x-6 py-4 border-b border-slate-200 text-xs`}
      >
        {empInfoItems.map((item) => (
          <div key={item.label}>
            <span className="text-slate-400 block">{item.label}</span>
            <span
              className={`font-semibold text-slate-800 ${
                item.label === "Employee Name"
                  ? "font-bold text-slate-900 text-sm"
                  : ""
              } ${item.mono ? "font-mono" : ""}`}
            >
              {item.value}
            </span>
          </div>
        ))}
      </div>

      {/* ATTENDANCE SUMMARY STRIP */}
      {f.attendanceSummary && attCounters.length > 0 && (
        <div
          className="grid gap-2 py-3.5 border-b border-slate-200 text-center bg-slate-50/70 rounded-xl my-3 px-2 text-xs"
          style={{
            gridTemplateColumns: `repeat(${Math.min(
              6,
              Math.max(1, attCounters.length)
            )}, minmax(0, 1fr))`,
          }}
        >
          {attCounters.map((c) => (
            <div key={c.label}>
              <div className={`text-[10px] uppercase ${c.color} opacity-85`}>
                {c.label}
              </div>
              <div className={`font-bold ${c.color}`}>{c.value}</div>
            </div>
          ))}
        </div>
      )}

      {tc.position === "ABOVE_EARNINGS" && (
        <div className="pt-2">{renderTitleCluster(false, "CENTER")}</div>
      )}

      {/* EARNINGS & DEDUCTIONS */}
      <div
        className={`grid ${
          config.earningsLayout === "STACKED"
            ? "grid-cols-1"
            : "grid-cols-1 sm:grid-cols-2"
        } border border-slate-300 rounded-xl overflow-hidden text-sm my-4`}
      >
        {/* Earnings */}
        <div
          className={`${
            config.earningsLayout === "STACKED"
              ? "border-b"
              : "border-b sm:border-b-0 sm:border-r"
          } border-slate-300 flex flex-col justify-between`}
        >
          <div>
            <div
              style={tableHeadStyle}
              className={`px-4 py-2.5 border-b font-bold text-xs uppercase tracking-wider flex justify-between ${theme.tableHead}`}
            >
              <span>Earnings</span>
              <span>Amount ({cur})</span>
            </div>
            <div className="p-4 space-y-2.5 text-xs sm:text-sm">
              {earningRows.length === 0 ? (
                <div className="text-xs text-slate-400 italic">
                  Earnings lines hidden in customization
                </div>
              ) : (
                earningRows.map((row) => {
                  const isIncrement = row.tone === "increment";
                  const isDecrement = row.tone === "decrement";
                  const formattedAmount = row.signed
                    ? `${row.amount > 0 ? "+" : "-"}${cur}${Math.abs(
                        row.amount
                      ).toLocaleString("en-IN", {
                        maximumFractionDigits: 2,
                      })}`
                    : `${cur}${row.amount.toLocaleString("en-IN", {
                        maximumFractionDigits: 2,
                      })}`;
                  return (
                    <div
                      key={row.label}
                      style={
                        isIncrement || isDecrement ? printExact : undefined
                      }
                      className={`flex justify-between gap-2 ${
                        isIncrement
                          ? "text-emerald-700 font-semibold bg-emerald-50/80 -mx-2 px-2 py-1 rounded-lg border border-emerald-200/70"
                          : isDecrement
                          ? "text-rose-700 font-semibold bg-rose-50/80 -mx-2 px-2 py-1 rounded-lg border border-rose-200/70"
                          : row.highlight
                          ? "text-emerald-700"
                          : ""
                      }`}
                    >
                      <span
                        className={
                          isIncrement || isDecrement || row.highlight
                            ? ""
                            : "text-slate-600"
                        }
                      >
                        {row.label}
                      </span>
                      <span className="font-semibold whitespace-nowrap">
                        {formattedAmount}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-300 flex justify-between font-bold text-slate-900">
            <span>Gross Earnings</span>
            <span>
              {cur}
              {p.grossSalary.toLocaleString("en-IN", {
                maximumFractionDigits: 2,
              })}
            </span>
          </div>
        </div>

        {/* Deductions */}
        <div className="flex flex-col justify-between">
          <div>
            <div
              style={tableHeadStyle}
              className={`px-4 py-2.5 border-b font-bold text-xs uppercase tracking-wider flex justify-between ${theme.tableHead}`}
            >
              <span>Deductions</span>
              <span>Amount ({cur})</span>
            </div>
            <div className="p-4 space-y-2.5 text-xs sm:text-sm">
              {deductionRows.length === 0 ? (
                <div className="text-xs text-slate-400 italic">
                  No deductions to display
                </div>
              ) : (
                deductionRows.map((row) => (
                  <div
                    key={row.label}
                    className={`flex justify-between ${
                      row.danger ? "text-rose-700" : ""
                    }`}
                  >
                    <span className={row.danger ? "" : "text-slate-600"}>
                      {row.label}
                    </span>
                    <span className="font-semibold">
                      {cur}
                      {row.amount.toLocaleString("en-IN", {
                        maximumFractionDigits: 2,
                      })}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-300 flex justify-between font-bold text-rose-700">
            <span>Total Deductions</span>
            <span>
              {cur}
              {p.totalDeductions.toLocaleString("en-IN", {
                maximumFractionDigits: 2,
              })}
            </span>
          </div>
        </div>
      </div>

      {/* EFFECTIVE-MONTH SALARY REVISION BANNER */}
      {revisionLine && revisionLine.amount !== 0 && (
        <div
          style={printExact}
          className={`px-3.5 py-2 rounded-xl border text-[11px] font-medium mb-4 flex flex-wrap items-center justify-between gap-2 ${
            revisionLine.amount > 0
              ? "bg-emerald-50/80 border-emerald-200 text-emerald-900"
              : "bg-rose-50/80 border-rose-200 text-rose-900"
          }`}
        >
          <span>
            Includes <b>{revisionLine.label}</b> of{" "}
            <b>
              {revisionLine.amount > 0 ? "+" : "-"}
              {cur}
              {Math.abs(revisionLine.amount).toLocaleString("en-IN", {
                maximumFractionDigits: 2,
              })}
            </b>{" "}
            (
            {revisionLine.deltaPercent > 0 ? "+" : ""}
            {revisionLine.deltaPercent}%) effective{" "}
            <b>{formattedRevisionDate || revisionLine.effectiveDate}</b> ({cur}
            {revisionLine.previousMonthlySalary.toLocaleString("en-IN", {
              maximumFractionDigits: 2,
            })}{" "}
            → {cur}
            {revisionLine.newMonthlySalary.toLocaleString("en-IN", {
              maximumFractionDigits: 2,
            })}
            )
          </span>
          {revisionLine.reason && (
            <span className="opacity-80">{revisionLine.reason}</span>
          )}
        </div>
      )}

      {/* NET PAYABLE */}
      <div
        style={netBoxStyle}
        className={`p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${theme.netBox}`}
      >
        <div>
          <div className="text-[11px] uppercase tracking-wider opacity-75">
            Net Salary Payable
          </div>
          {f.netInWords && (
            <div className={`text-xs mt-0.5 italic ${theme.netSub}`}>
              {amountInWordsINR(p.netPayable)}
            </div>
          )}
        </div>
        <div className="text-2xl font-extrabold tracking-tight">
          {cur}
          {p.netPayable.toLocaleString("en-IN", {
            maximumFractionDigits: 2,
          })}
        </div>
      </div>

      {/* SIGNATURES */}
      {(f.employeeSignature || f.authorizedSignature) && (
        <div className="grid grid-cols-2 gap-8 pt-12 pb-2 text-xs text-slate-500">
          <div>
            {f.employeeSignature && (
              <div className="border-t border-slate-300 pt-2">
                Employee Signature
              </div>
            )}
          </div>
          <div>
            {f.authorizedSignature && (
              <div className="border-t border-slate-300 pt-2 text-right">
                Authorized Signatory ({org.companyName})
              </div>
            )}
          </div>
        </div>
      )}

      {showRef && rc.position === "FOOTER" && (
        <div className="pt-3">{renderRefBlock(false, "center")}</div>
      )}

      {/* CUSTOM FOOTER NOTE */}
      {f.footerNote && config.footerNoteText && (
        <div className="pt-4 mt-2 border-t border-dashed border-slate-200 text-center text-[11px] text-slate-400">
          {config.footerNoteText}
        </div>
      )}
      </div>
    </div>
  );
}

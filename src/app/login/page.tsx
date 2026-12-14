"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { StyledBrandText } from "@/components/BrandTextColorEditor";
import { getFirstAllowedHref } from "@/lib/rbac";
import {
  resolveOrganizationFavicon,
  syncBrowserFavicon,
  type FaviconSource,
  type SidebarTitleSource,
  type TextColorConfig,
} from "@/lib/payslip-config";
import {
  isLightHexColor,
  parsePortalThemeConfig,
  type PortalThemeConfig,
} from "@/lib/portal-theme";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Boxes,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Landmark,
  Lock,
  Mail,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  User,
  UserCheck,
  X,
} from "lucide-react";

type AuthViewMode = "login" | "signup" | "forgot";

interface ProvidersState {
  googleConfigured: boolean;
  emailConfigured: boolean;
  devGoogleSimulatorAllowed: boolean;
  googleCallbackUrl: string;
}

interface PendingConfirmationState {
  email: string;
  emailSent: boolean;
  message: string;
  confirmUrl?: string;
  mailtoUrl?: string;
}

interface ForgotResultState {
  email: string;
  emailSent: boolean;
  message: string;
  resetUrl?: string;
  mailtoUrl?: string;
}

function GoogleLogoSvg() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function LoginPageContent() {
  const searchParams = useSearchParams();

  const loginPassInputRef = useRef<HTMLInputElement | null>(null);
  const signupEmailInputRef = useRef<HTMLInputElement | null>(null);
  const signupPassInputRef = useRef<HTMLInputElement | null>(null);
  const signupConfirmInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<AuthViewMode>("login");

  // Shared branding state
  const [brandName, setBrandName] = useState("Samanvay");
  const [companyName, setCompanyName] = useState(
    "Samanvay Unified Operations"
  );
  const [companyTagline, setCompanyTagline] = useState(
    "UNIFIED OPERATIONS PORTAL"
  );
  const [companyLogo, setCompanyLogo] = useState<string | null>(
    "/brand/samanvay-icon.png"
  );
  const [brandNameColor, setBrandNameColor] =
    useState<TextColorConfig | null>(null);
  const [companyNameColor, setCompanyNameColor] =
    useState<TextColorConfig | null>(null);
  const [taglineColor, setTaglineColor] = useState<TextColorConfig | null>(
    null
  );
  const [sidebarTitleSource, setSidebarTitleSource] =
    useState<SidebarTitleSource>("BRAND_NAME");
  const [showSidebarTagline, setShowSidebarTagline] = useState<boolean>(true);
  const [portalTheme, setPortalTheme] = useState<PortalThemeConfig | null>(
    null
  );

  // Provider configuration
  const [providers, setProviders] = useState<ProvidersState>({
    googleConfigured: false,
    emailConfigured: false,
    devGoogleSimulatorAllowed: false,
    googleCallbackUrl: "",
  });

  // Sign-In form
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPass, setShowLoginPass] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [unverifiedEmail, setUnverifiedEmail] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  // Sign-Up form
  const [signupName, setSignupName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [signupConfirmPassword, setSignupConfirmPassword] = useState("");
  const [showSignupPass, setShowSignupPass] = useState(false);
  const [showSignupConfirm, setShowSignupConfirm] = useState(false);
  const [signupError, setSignupError] = useState("");
  const [signupLoading, setSignupLoading] = useState(false);
  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingConfirmationState | null>(null);
  const [resending, setResending] = useState(false);

  // Forgot Password form
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotError, setForgotError] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotResult, setForgotResult] = useState<ForgotResultState | null>(
    null
  );

  // Google modal for unconfigured OAuth / local Gmail testing
  const [googleModalMode, setGoogleModalMode] = useState<
    "login" | "signup" | null
  >(null);
  const [simGoogleEmail, setSimGoogleEmail] = useState("");
  const [simGoogleName, setSimGoogleName] = useState("");
  const [simGoogleErr, setSimGoogleErr] = useState("");
  const [simGoogleLoading, setSimGoogleLoading] = useState(false);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [demoPausedInfo, setDemoPausedInfo] = useState<{
    paused: boolean;
    message: string;
  }>({ paused: false, message: "" });

  useEffect(() => {
    fetch("/api/organization")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        const nextBrand =
          typeof data.brandName === "string"
            ? data.brandName.trim() || "Samanvay"
            : "Samanvay";
        const nextCompany =
          typeof data.companyName === "string"
            ? data.companyName.trim() || "Samanvay Unified Operations"
            : "Samanvay Unified Operations";
        const nextTagline =
          data.companyTagline !== undefined
            ? String(data.companyTagline || "").trim() ||
              "UNIFIED OPERATIONS PORTAL"
            : "UNIFIED OPERATIONS PORTAL";
        const nextLogo =
          data.companyLogo !== undefined
            ? data.companyLogo
              ? String(data.companyLogo)
              : "/brand/samanvay-icon.png"
            : "/brand/samanvay-icon.png";

        setBrandName(nextBrand);
        setCompanyName(nextCompany);
        setCompanyTagline(nextTagline);
        setCompanyLogo(nextLogo);

        if (data.portalTheme) {
          setPortalTheme(parsePortalThemeConfig(data.portalTheme));
        }
        const cfg = data.payslipConfig as
          | {
              sidebarTitleSource?: SidebarTitleSource;
              showSidebarTagline?: boolean;
              faviconSource?: FaviconSource;
              customFaviconUrl?: string | null;
              brandNameColor?: TextColorConfig | null;
              companyNameColor?: TextColorConfig | null;
              taglineColor?: TextColorConfig | null;
            }
          | undefined;
        if (cfg) {
          setBrandNameColor(cfg.brandNameColor || null);
          setCompanyNameColor(cfg.companyNameColor || null);
          setTaglineColor(cfg.taglineColor || null);
          const nextTitleSrc: SidebarTitleSource =
            cfg.sidebarTitleSource === "COMPANY_NAME" ||
            cfg.sidebarTitleSource === "BOTH"
              ? cfg.sidebarTitleSource
              : "BRAND_NAME";
          setSidebarTitleSource(nextTitleSrc);
          setShowSidebarTagline(
            typeof cfg.showSidebarTagline === "boolean"
              ? cfg.showSidebarTagline
              : true
          );
          syncBrowserFavicon(
            resolveOrganizationFavicon({
              companyLogo: data.companyLogo ?? null,
              payslipConfig: cfg,
            })
          );
          if (typeof document !== "undefined") {
            const titleOrg =
              nextTitleSrc === "COMPANY_NAME" ? nextCompany : nextBrand;
            document.title = `${titleOrg} — ${nextTagline}`;
          }
        }
      })
      .catch(() => {});

    fetch("/api/auth/providers")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        setProviders({
          googleConfigured: Boolean(data.googleConfigured),
          emailConfigured: Boolean(data.emailConfigured),
          devGoogleSimulatorAllowed: Boolean(data.devGoogleSimulatorAllowed),
          googleCallbackUrl: String(data.googleCallbackUrl || ""),
        });
      })
      .catch(() => {});

    fetch("/api/demo-control", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data.enabled === false) {
          setDemoPausedInfo({
            paused: true,
            message:
              String(data.pausedMessage || "") ||
              "This live demo is currently paused by the administrator.",
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (searchParams.get("paused") || searchParams.get("switch")) return;
    let active = true;
    fetch("/api/auth/me", { cache: "no-store", credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.user?.id) return;
        const nextHref =
          getFirstAllowedHref(
            data.permissions?.moduleAccess,
            data.user.role
          ) || "/dashboard";
        window.location.replace(nextHref);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [searchParams]);

  useEffect(() => {
    const qMode = searchParams.get("mode");
    const qError = searchParams.get("error");
    const qVerifySent = searchParams.get("verifySent");
    const qEmail = searchParams.get("email");
    const qGoogleSetup = searchParams.get("googleSetup");

    if (qMode === "signup" || qMode === "forgot") {
      setMode(qMode);
    }
    if (qError) {
      setLoginError(qError);
    }
    if (qVerifySent === "1" && qEmail) {
      setMode("signup");
      setPendingConfirmation({
        email: qEmail,
        emailSent: true,
        message: `Confirmation link sent to ${qEmail}. Open the link in your inbox or resend below.`,
      });
    }
    if (qGoogleSetup === "1") {
      setGoogleModalMode(qMode === "signup" ? "signup" : "login");
    }
  }, [searchParams]);

  const signupStrength = useMemo(() => {
    const minLen = signupPassword.length >= 8;
    const hasLetterAndNum =
      /[A-Za-z]/.test(signupPassword) && /[0-9]/.test(signupPassword);
    const hasUpperAndSymbol =
      /[A-Z]/.test(signupPassword) && /[^A-Za-z0-9]/.test(signupPassword);
    const matches =
      signupPassword.length > 0 && signupPassword === signupConfirmPassword;

    let score = 0;
    if (minLen) score += 1;
    if (hasLetterAndNum) score += 1;
    if (hasUpperAndSymbol || signupPassword.length >= 12) score += 1;
    if (matches && minLen && hasLetterAndNum) score += 1;

    return {
      minLen,
      hasLetterAndNum,
      matches,
      score,
      label: !signupPassword
        ? ""
        : score <= 1
        ? "Weak"
        : score === 2
        ? "Fair"
        : score === 3
        ? "Good"
        : "Strong",
    };
  }, [signupPassword, signupConfirmPassword]);

  function copyValue(key: string, value: string) {
    navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  }

  function switchMode(nextMode: AuthViewMode) {
    setMode(nextMode);
    setLoginError("");
    setUnverifiedEmail("");
    setSignupError("");
    setForgotError("");
    if (nextMode !== "signup") {
      setPendingConfirmation(null);
    }
    if (nextMode === "forgot") {
      setForgotResult(null);
      if (loginEmail && !forgotEmail) setForgotEmail(loginEmail);
    }
  }

  async function handleLoginSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    if (loginLoading) return;
    setLoginError("");
    setUnverifiedEmail("");

    const cleanEmail = loginEmail.trim().toLowerCase();
    if (!cleanEmail || !loginPassword) {
      setLoginError("Please enter your email address and password.");
      return;
    }

    setLoginLoading(true);
    let redirected = false;
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          email: cleanEmail,
          password: loginPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error || "Sign in failed.");
        if (res.status === 503 || data.demoPaused) {
          setDemoPausedInfo({
            paused: true,
            message: String(data.error || "Demo is currently paused."),
          });
        }
        if (data.code === "EMAIL_NOT_VERIFIED" && data.email) {
          setUnverifiedEmail(String(data.email));
        }
      } else {
        redirected = true;
        window.location.replace(String(data.redirectTo || "/dashboard"));
      }
    } catch {
      setLoginError("Unable to connect to server.");
    } finally {
      if (!redirected) {
        setLoginLoading(false);
      }
    }
  }

  async function handleSignupSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    if (signupLoading) return;
    setSignupError("");

    const cleanName = signupName.trim();
    const cleanEmail = signupEmail.trim().toLowerCase();
    if (!cleanName) {
      setSignupError("Please enter your full name.");
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setSignupError("Please enter a valid email address.");
      return;
    }
    if (!signupStrength.minLen || !signupStrength.hasLetterAndNum) {
      setSignupError(
        "Password must be at least 8 characters and include a letter and number."
      );
      return;
    }
    if (!signupStrength.matches) {
      setSignupError("Password and confirmation password must match.");
      return;
    }

    setSignupLoading(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          name: cleanName,
          email: cleanEmail,
          password: signupPassword,
          confirmPassword: signupConfirmPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSignupError(data.error || "Unable to register account.");
      } else {
        setPendingConfirmation({
          email: String(data.email || cleanEmail),
          emailSent: Boolean(data.emailSent),
          message:
            data.message ||
            "Confirmation link sent. Please check your inbox to activate your account.",
          confirmUrl: data.confirmUrl,
          mailtoUrl: data.mailtoUrl,
        });
        setSignupPassword("");
        setSignupConfirmPassword("");
      }
    } catch {
      setSignupError("Network error while creating your account.");
    } finally {
      setSignupLoading(false);
    }
  }

  async function handleResendConfirmation(targetEmail: string) {
    if (!targetEmail) return;
    setResending(true);
    setLoginError("");
    setSignupError("");
    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Could not resend confirmation link.";
        if (mode === "signup") setSignupError(msg);
        else setLoginError(msg);
      } else {
        setMode("signup");
        setUnverifiedEmail("");
        setLoginError("");
        setPendingConfirmation({
          email: targetEmail,
          emailSent: Boolean(data.emailSent),
          message: data.message || "Fresh confirmation link generated.",
          confirmUrl: data.confirmUrl,
          mailtoUrl: data.mailtoUrl,
        });
      }
    } catch {
      const msg = "Network error while resending confirmation link.";
      if (mode === "signup") setSignupError(msg);
      else setLoginError(msg);
    } finally {
      setResending(false);
    }
  }

  async function handleForgotSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    if (forgotLoading) return;
    setForgotError("");
    const cleanEmail = forgotEmail.trim().toLowerCase();
    if (!cleanEmail) {
      setForgotError("Please enter your registered email address.");
      return;
    }
    setForgotLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({ email: cleanEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        setForgotError(data.error || "Could not process password reset.");
      } else {
        setForgotResult({
          email: cleanEmail,
          emailSent: Boolean(data.emailSent),
          message:
            data.message ||
            "If an account exists for that email, a password reset link has been sent.",
          resetUrl: data.resetUrl,
          mailtoUrl: data.mailtoUrl,
        });
      }
    } catch {
      setForgotError("Network error while requesting password reset.");
    } finally {
      setForgotLoading(false);
    }
  }

  function handleGoogleClick(targetMode: "login" | "signup") {
    if (providers.googleConfigured) {
      window.location.href = `/api/auth/google?mode=${targetMode}`;
      return;
    }
    setSimGoogleErr("");
    setSimGoogleEmail(
      targetMode === "login"
        ? loginEmail.trim()
        : signupEmail.trim()
    );
    setSimGoogleName(targetMode === "signup" ? signupName.trim() : "");
    setGoogleModalMode(targetMode);
  }

  async function handleDevGoogleSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    if (!googleModalMode || simGoogleLoading) return;
    setSimGoogleErr("");
    setSimGoogleLoading(true);
    let redirected = false;
    try {
      const res = await fetch("/api/auth/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          email: simGoogleEmail.trim().toLowerCase(),
          name: simGoogleName.trim(),
          mode: googleModalMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSimGoogleErr(data.error || "Google authentication failed.");
      } else if (data.signedIn) {
        redirected = true;
        setGoogleModalMode(null);
        window.location.replace(String(data.redirectTo || "/dashboard"));
      } else if (data.pendingVerification) {
        setGoogleModalMode(null);
        setMode("signup");
        setPendingConfirmation({
          email: String(data.email || simGoogleEmail.trim().toLowerCase()),
          emailSent: Boolean(data.emailSent),
          message:
            data.message ||
            "Confirmation link sent to your Gmail. Open it to activate your login.",
          confirmUrl: data.confirmUrl,
          mailtoUrl: data.mailtoUrl,
        });
      }
    } catch {
      setSimGoogleErr("Network error while authenticating Gmail account.");
    } finally {
      if (!redirected) {
        setSimGoogleLoading(false);
      }
    }
  }

  const resolvedLogo = companyLogo?.trim() || "/brand/samanvay-icon.png";
  const resolvedBrandName = brandName.trim() || "Samanvay";
  const resolvedCompanyName =
    companyName.trim() || "Samanvay Unified Operations";
  const resolvedTagline =
    companyTagline.trim() || "UNIFIED OPERATIONS PORTAL";
  const isDefaultSamanvay =
    resolvedBrandName.toLowerCase() === "samanvay" &&
    (resolvedCompanyName.toLowerCase() === "samanvay unified operations" ||
      resolvedCompanyName.toLowerCase() === "samanvay");
  const showPrimaryAsCompany = sidebarTitleSource === "COMPANY_NAME";
  const primaryHeroText = showPrimaryAsCompany
    ? resolvedCompanyName
    : isDefaultSamanvay
    ? "SAMANVAY"
    : resolvedBrandName;
  const primaryHeroColor = showPrimaryAsCompany
    ? companyNameColor
    : brandNameColor;
  const showSecondaryHeroCompany =
    sidebarTitleSource === "BOTH" &&
    resolvedCompanyName.toLowerCase() !== resolvedBrandName.toLowerCase();
  const hasCustomPanelTheme = Boolean(
    portalTheme && portalTheme.presetId && portalTheme.presetId !== "samanvay"
  );
  const isLightBrandPanel = Boolean(
    hasCustomPanelTheme &&
      portalTheme?.sidebarBg &&
      isLightHexColor(portalTheme.sidebarBg)
  );

  return (
    <div
      style={
        hasCustomPanelTheme && portalTheme?.sidebarBg && !isLightBrandPanel
          ? { backgroundColor: portalTheme.sidebarBg }
          : undefined
      }
      className="min-h-screen bg-[#0F1035] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-2 bg-white rounded-3xl shadow-2xl overflow-hidden border border-[#E2E8F0]">
        {/* Left Brand Panel */}
        <div
          style={
            hasCustomPanelTheme && portalTheme?.sidebarBg
              ? {
                  backgroundColor: portalTheme.sidebarBg,
                  color: isLightBrandPanel ? "#181240" : "#FFFFFF",
                }
              : undefined
          }
          className={`relative p-8 sm:p-10 flex flex-col justify-between overflow-hidden ${
            hasCustomPanelTheme
              ? ""
              : "bg-gradient-to-br from-[#0F1035] via-[#181240] to-[#38286E] text-white"
          }`}
        >
          <div
            style={
              hasCustomPanelTheme && portalTheme?.primaryColor
                ? { backgroundColor: portalTheme.primaryColor }
                : { backgroundImage: "var(--samanvay-gradient)" }
            }
            className="absolute top-0 left-0 right-0 h-1.5"
          />
          <div>
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-white p-1.5 flex items-center justify-center shadow-lg shrink-0 border border-slate-200/40">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={resolvedLogo}
                  alt={resolvedBrandName}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <span
                  className={`font-samanvay-heading text-2xl font-extrabold tracking-[0.04em] block leading-none truncate ${
                    isDefaultSamanvay && !showPrimaryAsCompany ? "uppercase" : ""
                  }`}
                >
                  <StyledBrandText
                    text={primaryHeroText}
                    config={primaryHeroColor}
                  />
                </span>
                {showSidebarTagline && (
                  <span
                    className={`font-samanvay-tagline text-[10px] font-medium uppercase block mt-1.5 truncate ${
                      isLightBrandPanel ? "text-[#1A5E63]" : "text-[#1CA39E]"
                    }`}
                  >
                    <StyledBrandText
                      text={resolvedTagline}
                      config={taglineColor}
                    />
                  </span>
                )}
              </div>
            </div>

            {showSecondaryHeroCompany && (
                <div
                  className={`mt-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-[11px] max-w-full ${
                    isLightBrandPanel
                      ? "bg-slate-100 border-slate-200 text-slate-800"
                      : "bg-white/10 border-white/15 text-slate-200"
                  }`}
                >
                  <span className="font-semibold truncate">
                    <StyledBrandText
                      text={resolvedCompanyName}
                      config={companyNameColor}
                    />
                  </span>
                </div>
              )}

            <h1 className="mt-7 font-samanvay-heading text-2xl sm:text-3xl font-bold leading-tight tracking-tight">
              Unified Attendance, HRMS, Payroll, Loans, Stock &amp; Billing Portal
            </h1>
            <p
              className={`mt-3 text-sm leading-relaxed ${
                isLightBrandPanel ? "text-slate-600" : "text-slate-300"
              }`}
            >
              Manage multi-organization attendance, workforce HR, payroll &amp;
              E-Sign loans, stock inventory, GST invoicing, and smart A4
              letterheads in one workspace — sign in with email or Google and
              your {resolvedBrandName} role &amp; permissions load automatically.
            </p>
          </div>

          <div
            className={`mt-8 space-y-2.5 pt-6 border-t text-xs ${
              isLightBrandPanel
                ? "border-slate-200 text-slate-600"
                : "border-white/10 text-slate-300"
            }`}
          >
            <div className="flex items-center gap-2.5">
              <CalendarCheck2 className="w-4 h-4 text-[#1CA39E] shrink-0" />
              <span>
                Attendance, Shifts, Leave Rules &amp; Festive Company Calendar
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <UserCheck
                className={`w-4 h-4 shrink-0 ${
                  isLightBrandPanel ? "text-[#2573B8]" : "text-sky-400"
                }`}
              />
              <span>
                Multi-Org HRMS, White-Label Branding &amp; Granular Role Access
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <Landmark
                className={`w-4 h-4 shrink-0 ${
                  isLightBrandPanel ? "text-[#3A53B4]" : "text-indigo-300"
                }`}
              />
              <span>
                Payroll Studio, 6-Stage Employee Loans (E-Sign) &amp; Auto-EMI
                Ledger
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <Boxes
                className={`w-4 h-4 shrink-0 ${
                  isLightBrandPanel ? "text-[#38286E]" : "text-purple-300"
                }`}
              />
              <span>
                Stock Inventory, Multi-Brand GST Billing &amp; Smart Letterhead
                Vault
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <ShieldCheck
                className={`w-4 h-4 shrink-0 ${
                  isLightBrandPanel ? "text-emerald-600" : "text-emerald-400"
                }`}
              />
              <span>
                Email &amp; Google Sign-In, Invite Linking &amp; Self-Service
                Recovery
              </span>
            </div>
          </div>
        </div>

        {/* Right Auth Panel */}
        <div className="p-8 sm:p-10 flex flex-col justify-center">
          {(demoPausedInfo.paused || searchParams.get("paused") === "1") && (
            <div
              data-testid="login-demo-paused-banner"
              className="mb-5 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-1.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Demo Currently Offline / Paused</span>
                </div>
                <Link
                  href="/demo-control"
                  className="font-bold text-indigo-700 hover:underline shrink-0"
                >
                  Repo Owner Control →
                </Link>
              </div>
              <p className="text-amber-800">
                {demoPausedInfo.message ||
                  "Visitor & demo access is currently paused by the repository owner."}
              </p>
            </div>
          )}

          {(mode === "login" || mode === "signup") && (
            <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-100 border border-slate-200/70 mb-6">
              <button
                type="button"
                onClick={() => switchMode("login")}
                className={`py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  mode === "login"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode("signup")}
                className={`py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  mode === "signup"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Sign Up
              </button>
            </div>
          )}

          {/* SIGN IN VIEW */}
          {mode === "login" && (
            <div>
              <div>
                <h2 className="text-2xl font-bold text-slate-900">
                  Workspace Sign In
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  Enter your email &amp; password — your role loads automatically.
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleGoogleClick("login")}
                className="mt-5 w-full py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-sm flex items-center justify-center gap-2.5 transition shadow-2xs cursor-pointer"
              >
                <GoogleLogoSvg />
                <span>Continue with Google / Gmail</span>
              </button>

              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  or sign in with email
                </span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              <form noValidate onSubmit={handleLoginSubmit} className="space-y-4">
                {loginError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <span>{loginError}</span>
                    </div>
                    {unverifiedEmail && (
                      <button
                        type="button"
                        disabled={resending}
                        onClick={() =>
                          handleResendConfirmation(unverifiedEmail)
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${resending ? "animate-spin" : ""}`}
                        />
                        <span>
                          {resending
                            ? "Sending..."
                            : "Resend Confirmation Link"}
                        </span>
                      </button>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          if (!loginPassword) {
                            loginPassInputRef.current?.focus();
                          } else {
                            void handleLoginSubmit();
                          }
                        }
                      }}
                      enterKeyHint="next"
                      placeholder="you@company.com"
                      autoComplete="email"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode("forgot")}
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      ref={loginPassInputRef}
                      type={showLoginPass ? "text" : "password"}
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          void handleLoginSubmit();
                        }
                      }}
                      enterKeyHint="go"
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPass((v) => !v)}
                      aria-label={
                        showLoginPass ? "Hide password" : "Show password"
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showLoginPass ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loginLoading}
                  style={{ backgroundImage: "var(--samanvay-gradient)" }}
                  className="w-full py-2.5 px-4 rounded-xl hover:opacity-95 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition shadow-md cursor-pointer"
                >
                  <span>
                    {loginLoading ? "Signing in..." : "Sign In to Workspace"}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="mt-5 p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] text-slate-600 leading-relaxed">
                <span className="font-semibold text-slate-800">
                  Invited or new team member?
                </span>{" "}
                Switch to{" "}
                <button
                  type="button"
                  onClick={() => switchMode("signup")}
                  className="font-semibold text-indigo-600 hover:underline cursor-pointer"
                >
                  Sign Up
                </button>{" "}
                with your email or Gmail — any pre-assigned employee role or HR
                invite links automatically once confirmed.
              </div>
            </div>
          )}

          {/* SIGN UP VIEW */}
          {mode === "signup" && pendingConfirmation && (
            <div className="space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center">
                <MailCheck className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  Confirm Your Email Address
                </h2>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {pendingConfirmation.message}
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Confirmation Sent To
                </div>
                <div className="font-mono font-bold text-slate-900 break-all">
                  {pendingConfirmation.email}
                </div>
              </div>

              {signupError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                  {signupError}
                </div>
              )}

              {pendingConfirmation.confirmUrl && (
                <div className="p-4 rounded-2xl bg-indigo-50/80 border border-indigo-200 space-y-2.5 text-xs">
                  <div className="font-bold text-indigo-950">
                    Direct Confirmation Link (Local Preview / Fallback)
                  </div>
                  <p className="text-[11px] text-indigo-800 leading-relaxed">
                    SMTP / Resend is not configured on this server, so you can
                    open or share the generated verification link directly below:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Link
                      href={pendingConfirmation.confirmUrl}
                      className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold inline-flex items-center gap-1.5"
                    >
                      <span>Open Confirmation Link</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                    <button
                      type="button"
                      onClick={() =>
                        copyValue("confirmUrl", pendingConfirmation.confirmUrl!)
                      }
                      className="px-3 py-2 rounded-xl border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-800 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedKey === "confirmUrl" ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {copiedKey === "confirmUrl" ? "Copied" : "Copy Link"}
                      </span>
                    </button>
                    {pendingConfirmation.mailtoUrl && (
                      <a
                        href={pendingConfirmation.mailtoUrl}
                        className="px-3 py-2 rounded-xl border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-800 font-semibold inline-flex items-center gap-1.5"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>Open Email Client</span>
                      </a>
                    )}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  disabled={resending}
                  onClick={() =>
                    handleResendConfirmation(pendingConfirmation.email)
                  }
                  className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${resending ? "animate-spin" : ""}`}
                  />
                  <span>
                    {resending ? "Sending..." : "Resend Confirmation Link"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => switchMode("login")}
                  className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
                >
                  Back to Sign In →
                </button>
              </div>
            </div>
          )}

          {mode === "signup" && !pendingConfirmation && (
            <div>
              <div>
                <h2 className="text-2xl font-bold text-slate-900">
                  Create Your Account
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  Sign up with email or Gmail — confirm your email link to
                  activate login.
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleGoogleClick("signup")}
                className="mt-5 w-full py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-sm flex items-center justify-center gap-2.5 transition shadow-2xs cursor-pointer"
              >
                <GoogleLogoSvg />
                <span>Sign up with Google / Gmail</span>
              </button>

              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  or sign up with email
                </span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              <form noValidate onSubmit={handleSignupSubmit} className="space-y-3.5">
                {signupError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{signupError}</span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={signupName}
                      onChange={(e) => setSignupName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          if (!signupEmail.trim()) {
                            signupEmailInputRef.current?.focus();
                          } else if (!signupPassword) {
                            signupPassInputRef.current?.focus();
                          } else if (!signupConfirmPassword) {
                            signupConfirmInputRef.current?.focus();
                          } else {
                            void handleSignupSubmit();
                          }
                        }
                      }}
                      enterKeyHint="next"
                      placeholder="Your full name"
                      autoComplete="name"
                      className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Email or Gmail Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      ref={signupEmailInputRef}
                      type="email"
                      required
                      value={signupEmail}
                      onChange={(e) => setSignupEmail(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          if (!signupPassword) {
                            signupPassInputRef.current?.focus();
                          } else if (!signupConfirmPassword) {
                            signupConfirmInputRef.current?.focus();
                          } else {
                            void handleSignupSubmit();
                          }
                        }
                      }}
                      enterKeyHint="next"
                      placeholder="you@gmail.com or you@company.com"
                      autoComplete="email"
                      className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      ref={signupPassInputRef}
                      type={showSignupPass ? "text" : "password"}
                      required
                      value={signupPassword}
                      onChange={(e) => setSignupPassword(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          if (!signupConfirmPassword) {
                            signupConfirmInputRef.current?.focus();
                          } else {
                            void handleSignupSubmit();
                          }
                        }
                      }}
                      enterKeyHint="next"
                      placeholder="Min 8 chars (letter + number)"
                      autoComplete="new-password"
                      className="w-full pl-10 pr-10 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSignupPass((v) => !v)}
                      aria-label={
                        showSignupPass ? "Hide password" : "Show password"
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showSignupPass ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  {signupPassword && (
                    <div className="mt-2 space-y-1">
                      <div className="grid grid-cols-4 gap-1">
                        {[1, 2, 3, 4].map((step) => (
                          <div
                            key={step}
                            className={`h-1 rounded-full ${
                              signupStrength.score >= step
                                ? signupStrength.score >= 3
                                  ? "bg-emerald-500"
                                  : signupStrength.score === 2
                                  ? "bg-amber-500"
                                  : "bg-rose-500"
                                : "bg-slate-200"
                            }`}
                          />
                        ))}
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-slate-500">
                        <span>
                          {signupStrength.minLen ? "✓ 8+ chars" : "• 8+ chars"}{" "}
                          •{" "}
                          {signupStrength.hasLetterAndNum
                            ? "✓ Letter & number"
                            : "• Letter & number"}
                        </span>
                        <span className="font-semibold text-slate-700">
                          {signupStrength.label}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      ref={signupConfirmInputRef}
                      type={showSignupConfirm ? "text" : "password"}
                      required
                      value={signupConfirmPassword}
                      onChange={(e) => setSignupConfirmPassword(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          void handleSignupSubmit();
                        }
                      }}
                      enterKeyHint="go"
                      placeholder="Re-enter password"
                      autoComplete="new-password"
                      className="w-full pl-10 pr-10 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSignupConfirm((v) => !v)}
                      aria-label={
                        showSignupConfirm ? "Hide password" : "Show password"
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showSignupConfirm ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={signupLoading}
                  className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition shadow-sm cursor-pointer"
                >
                  <span>
                    {signupLoading
                      ? "Creating Account..."
                      : "Create Account & Send Confirmation Link"}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>
          )}

          {/* FORGOT PASSWORD VIEW */}
          {mode === "forgot" && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => switchMode("login")}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Sign In</span>
              </button>

              <div>
                <h2 className="text-2xl font-bold text-slate-900">
                  Forgot Password?
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  Enter your login email to receive a secure single-use password
                  reset link.
                </p>
              </div>

              {forgotResult ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs space-y-1.5">
                    <div className="font-bold flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Password Reset Link Requested</span>
                    </div>
                    <p className="leading-relaxed">{forgotResult.message}</p>
                  </div>

                  {forgotResult.resetUrl && (
                    <div className="p-4 rounded-2xl bg-indigo-50/80 border border-indigo-200 space-y-2.5 text-xs">
                      <div className="font-bold text-indigo-950">
                        Direct Reset Link (Local Preview / Fallback)
                      </div>
                      <p className="text-[11px] text-indigo-800 leading-relaxed">
                        SMTP / Resend is not configured locally, so you can
                        open the generated 1-hour reset link directly below:
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Link
                          href={forgotResult.resetUrl}
                          className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold inline-flex items-center gap-1.5"
                        >
                          <span>Open Password Reset Link</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                        <button
                          type="button"
                          onClick={() =>
                            copyValue("resetUrl", forgotResult.resetUrl!)
                          }
                          className="px-3 py-2 rounded-xl border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-800 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {copiedKey === "resetUrl" ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {copiedKey === "resetUrl" ? "Copied" : "Copy Link"}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => switchMode("login")}
                    className="w-full py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-sm cursor-pointer"
                  >
                    Return to Sign In
                  </button>
                </div>
              ) : (
                <form noValidate onSubmit={handleForgotSubmit} className="space-y-4">
                  {forgotError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <span>{forgotError}</span>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                      Registered Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                            e.preventDefault();
                            void handleForgotSubmit();
                          }
                        }}
                        enterKeyHint="go"
                        placeholder="you@company.com"
                        autoComplete="email"
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition shadow-sm cursor-pointer"
                  >
                    <span>
                      {forgotLoading
                        ? "Sending Reset Link..."
                        : "Send Password Reset Link"}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Google OAuth Configuration / Local Dev Simulator Modal */}
      {googleModalMode && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <GoogleLogoSvg />
                <span className="text-sm font-bold text-slate-900">
                  {googleModalMode === "signup"
                    ? "Sign Up with Google / Gmail"
                    : "Sign In with Google / Gmail"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setGoogleModalMode(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-2">
                <div className="font-bold text-slate-900">
                  {providers.devGoogleSimulatorAllowed
                    ? "Enable real Google sign-in (optional)"
                    : "Google sign-in is not configured on this server"}
                </div>
                <p className="text-[11px] leading-relaxed">
                  Set <code className="font-mono text-indigo-700">GOOGLE_CLIENT_ID</code> and{" "}
                  <code className="font-mono text-indigo-700">GOOGLE_CLIENT_SECRET</code>{" "}
                  in the server environment, then add this exact Authorized redirect URI in Google Cloud Console (OAuth client of type Web application):
                </p>
                {providers.googleCallbackUrl && (
                  <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5">
                    <span className="font-mono text-[10px] text-slate-700 truncate">
                      {providers.googleCallbackUrl}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyValue("cb", providers.googleCallbackUrl)}
                      className="text-[10px] font-semibold text-indigo-600 hover:underline shrink-0 cursor-pointer"
                    >
                      {copiedKey === "cb" ? "Copied" : "Copy"}
                    </button>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5">
                  <span className="font-mono text-[10px] text-slate-700 truncate">
                    GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
                  </span>
                  <button
                    type="button"
                    onClick={() => copyValue("envs", "GOOGLE_CLIENT_ID=\nGOOGLE_CLIENT_SECRET=")}
                    className="text-[10px] font-semibold text-indigo-600 hover:underline shrink-0 cursor-pointer"
                  >
                    {copiedKey === "envs" ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>

              {providers.devGoogleSimulatorAllowed ? (
                <form onSubmit={handleDevGoogleSubmit} className="space-y-3.5">
                  <div className="text-xs font-bold text-indigo-900">
                    Local test mode (no real Google)
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {googleModalMode === "signup"
                      ? "Creates the account in PENDING_VERIFICATION with a confirmation link for your Gmail address."
                      : "Signs straight into an existing active account (with automatic role detection) or sends a confirmation link for a new Gmail."}
                  </p>

                  {simGoogleErr && (
                    <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                      {simGoogleErr}
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wider mb-1">
                      Gmail / Email Address
                    </label>
                    <input
                      type="email"
                      required
                      value={simGoogleEmail}
                      onChange={(e) => setSimGoogleEmail(e.target.value)}
                      placeholder="yourname@gmail.com"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  {googleModalMode === "signup" && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wider mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={simGoogleName}
                        onChange={(e) => setSimGoogleName(e.target.value)}
                        placeholder="Your full name"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setGoogleModalMode(null)}
                      className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={simGoogleLoading}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <GoogleLogoSvg />
                      <span>
                        {simGoogleLoading
                          ? "Connecting..."
                          : googleModalMode === "signup"
                          ? "Sign Up with Gmail"
                          : "Continue with Gmail"}
                      </span>
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setGoogleModalMode(null)}
                    className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
          <div className="text-sm text-slate-300">Loading workspace login...</div>
        </div>
      }
    >
      <LoginPageContent />
    </Suspense>
  );
}

import type { Metadata, Viewport } from "next";
import type React from "react";
import { Inter, Montserrat, Plus_Jakarta_Sans } from "next/font/google";
import { PersistentWorkspaceShell } from "@/components/AppShell";
import { getInitialSessionSnapshot } from "@/lib/initial-session";
import { getActiveOrganizationContext } from "@/lib/organization-store";
import { ensureBootstrapped } from "@/lib/prisma";
import { buildPortalThemeCssVars } from "@/lib/portal-theme";
import "./globals.css";

const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["700", "800"],
  variable: "--font-samanvay-heading",
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-samanvay-tagline",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-samanvay-sans",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0F1035",
};

export async function generateMetadata(): Promise<Metadata> {
  try {
    await ensureBootstrapped();
    const orgCtx = await getActiveOrganizationContext();
    const org = orgCtx.activeOrganization;
    const titleSource = org.payslipConfig?.sidebarTitleSource || "BRAND_NAME";
    const orgLabel =
      titleSource === "COMPANY_NAME"
        ? org.companyName?.trim() || "Samanvay Unified Operations"
        : org.brandName?.trim() || "Samanvay";
    const tagline =
      org.companyTagline?.trim() || "Unified Operations Portal";
    const faviconUrl = `/api/favicon?org=${encodeURIComponent(org.id)}`;

    return {
      title: `${orgLabel} — ${tagline}`,
      description:
        "Samanvay Unified Operations Portal — Stock, HR, Attendance, Leaves, Payroll, Loans, Invoices & Document Vault",
      manifest: "/manifest.json",
      appleWebApp: {
        capable: true,
        statusBarStyle: "black-translucent",
        title: "Samanvay",
      },
      icons: {
        icon: faviconUrl,
        shortcut: faviconUrl,
        apple: faviconUrl,
      },
    };
  } catch {
    return {
      title: "Samanvay — Unified Operations Portal",
      description:
        "Samanvay Unified Operations Portal — Stock, HR, Attendance, Leaves, Payroll, Loans, Invoices & Document Vault",
      manifest: "/manifest.json",
      appleWebApp: {
        capable: true,
        statusBarStyle: "black-translucent",
        title: "Samanvay",
      },
      icons: {
        icon: "/api/favicon",
        shortcut: "/api/favicon",
        apple: "/api/favicon",
      },
    };
  }
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const initialSession = await getInitialSessionSnapshot();
  const initialThemeVars = buildPortalThemeCssVars(
    initialSession?.organization?.portalTheme
  );
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${montserrat.variable} ${plusJakartaSans.variable} ${inter.variable}`}
      style={initialThemeVars as React.CSSProperties}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#F4F7FA] text-[#181240]"
      >
        <PersistentWorkspaceShell initialSession={initialSession}>
          {children}
        </PersistentWorkspaceShell>
      </body>
    </html>
  );
}

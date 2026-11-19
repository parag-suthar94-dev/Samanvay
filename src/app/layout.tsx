import type { Metadata } from "next";
import type React from "react";
import { Inter, Montserrat, Plus_Jakarta_Sans } from "next/font/google";
import { PersistentWorkspaceShell } from "@/components/AppShell";
import { getInitialSessionSnapshot } from "@/lib/initial-session";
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

export const metadata: Metadata = {
  title: "Samanvay — Unified Operations Portal",
  description:
    "Samanvay Unified Operations Portal — Stock, HR, Attendance, Leaves, Payroll, Loans, Invoices & Document Vault",
};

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
      className={`${montserrat.variable} ${plusJakartaSans.variable} ${inter.variable}`}
      style={initialThemeVars as React.CSSProperties}
    >
      <body className="min-h-screen bg-[#F4F7FA] text-[#181240]">
        <PersistentWorkspaceShell initialSession={initialSession}>
          {children}
        </PersistentWorkspaceShell>
      </body>
    </html>
  );
}

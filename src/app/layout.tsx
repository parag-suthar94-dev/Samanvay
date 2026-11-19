import type { Metadata } from "next";
import type React from "react";
import { PersistentWorkspaceShell } from "@/components/AppShell";
import { getInitialSessionSnapshot } from "@/lib/initial-session";
import { buildPortalThemeCssVars } from "@/lib/portal-theme";
import "./globals.css";

export const metadata: Metadata = {
  title: "OpsPulse — Stock & Attendance Manager",
  description:
    "Multi-user Stock Inventory & Staff Attendance Management System with Leave Tracking and Reports",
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
    <html lang="en" style={initialThemeVars as React.CSSProperties}>
      <body className="min-h-screen bg-slate-50 text-slate-900">
        <PersistentWorkspaceShell initialSession={initialSession}>
          {children}
        </PersistentWorkspaceShell>
      </body>
    </html>
  );
}

"use client";

import React from "react";
import AppShell from "@/components/AppShell";
import DownloadAppsPanel from "@/components/DownloadAppsPanel";

export default function DownloadsPage() {
  return (
    <AppShell>
      <div className="p-5 sm:p-8 max-w-7xl mx-auto">
        <DownloadAppsPanel />
      </div>
    </AppShell>
  );
}

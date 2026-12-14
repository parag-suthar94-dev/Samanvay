"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import AppShell from "@/components/AppShell";
import WorkspaceSettingsCenter, {
  type SettingsTabId,
} from "@/components/WorkspaceSettingsCenter";

function SettingsPageBody() {
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");
  const inviteEmpId = searchParams.get("inviteEmpId");

  const validTabs: SettingsTabId[] = [
    "organization",
    "datetime",
    "users",
    "module-access",
    "profile-access",
    "documents-policies",
    "apps",
  ];
  const initialTab: SettingsTabId = validTabs.includes(rawTab as SettingsTabId)
    ? (rawTab as SettingsTabId)
    : inviteEmpId
    ? "users"
    : "organization";

  return (
    <div className="p-5 sm:p-8 max-w-7xl mx-auto">
      <WorkspaceSettingsCenter
        initialTab={initialTab}
        preselectedInviteEmployeeId={inviteEmpId}
      />
    </div>
  );
}

export default function SettingsPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="p-12 text-center text-sm text-slate-500">
            Loading workspace settings...
          </div>
        }
      >
        <SettingsPageBody />
      </Suspense>
    </AppShell>
  );
}

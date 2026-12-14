"use client";

import React, { Suspense } from "react";
import dynamic from "next/dynamic";
import AppShell from "@/components/AppShell";
import SectionSubTabs, {
  useResolvedSubTab,
} from "@/components/SectionSubTabs";
import { WorkspacePanelSkeleton } from "@/components/WorkspaceRouteSkeleton";

const InvoiceGeneratorPanel = dynamic(
  () => import("@/components/InvoiceGeneratorPanel"),
  { loading: () => <WorkspacePanelSkeleton /> }
);
const RaiseInvoicePanel = dynamic(
  () => import("@/components/RaiseInvoicePanel"),
  { loading: () => <WorkspacePanelSkeleton /> }
);
const InvoiceRentPanel = dynamic(
  () => import("@/components/InvoiceRentPanel"),
  { loading: () => <WorkspacePanelSkeleton /> }
);
const InvoiceTemplatesPanel = dynamic(
  () => import("@/components/InvoiceTemplatesPanel"),
  { loading: () => <WorkspacePanelSkeleton /> }
);
const InvoiceClientsPanel = dynamic(
  () => import("@/components/InvoiceClientsPanel"),
  { loading: () => <WorkspacePanelSkeleton /> }
);
const InvoiceAgenciesPanel = dynamic(
  () => import("@/components/InvoiceAgenciesPanel"),
  { loading: () => <WorkspacePanelSkeleton /> }
);
import InfoTooltip from "@/components/InfoTooltip";

function InvoicesContent() {
  const activeTab = useResolvedSubTab("invoices", "generator");

  return (
    <div className="p-5 sm:p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Invoices &amp; Billing Hub
            </h1>
            <InfoTooltip content="Raise invoices onto the organization, generate outgoing branded PDF invoices, customize multiple brand templates, and manage billing clients with GSTIN/CIN." />
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            Dual-direction invoicing: Organization Generator, Raised Fee Invoices, Multi-Brand Templates &amp; Client Directory
          </p>
        </div>
      </div>

      <SectionSubTabs sectionId="invoices" activeTab={activeTab} />

      {activeTab === "generator" && <InvoiceGeneratorPanel />}
      {activeTab === "raise-invoice" && <RaiseInvoicePanel />}
      {activeTab === "rent" && <InvoiceRentPanel />}
      {activeTab === "templates" && <InvoiceTemplatesPanel />}
      {activeTab === "clients" && <InvoiceClientsPanel />}
      {activeTab === "agencies" && <InvoiceAgenciesPanel />}
    </div>
  );
}

export default function InvoicesPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="p-10 text-center text-sm text-slate-500">
            Loading invoices workspace...
          </div>
        }
      >
        <InvoicesContent />
      </Suspense>
    </AppShell>
  );
}

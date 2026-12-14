"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import AppShell, { useWorkspaceSession } from "@/components/AppShell";
import {
  CANONICAL_POLICY_CATEGORIES,
  dedupeCategories,
  normalizePolicyCategory,
} from "@/lib/policy-categories";
import {
  canWriteOnRoute,
  isFullAccessRole,
  type PolicyAccessLevel,
} from "@/lib/rbac";
import {
  BookOpenCheck,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileText,
  FolderPlus,
  Paperclip,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Tag,
  Trash2,
  Users,
  X,
} from "lucide-react";

interface PolicyItem {
  id: string;
  title: string;
  category: string;
  version: string;
  effectiveDate: string | null;
  summary: string | null;
  content: string;
  fileName: string | null;
  hasAttachment: boolean;
  fileDataUrl: string | null;
  isPublished: boolean;
  acknowledged: boolean;
  acknowledgedCount: number;
  updatedBy: string | null;
  updatedAt: string;
}

interface RolePolicyRow {
  roleName: string;
  label: string;
  policyAccess: PolicyAccessLevel;
}

interface CustomCategoryItem {
  id: string;
  name: string;
}

const DEFAULT_POLICY_CATEGORIES: string[] = [...CANONICAL_POLICY_CATEGORIES];

function OrganizationPoliciesContent() {
  const { isFullAccess: sessionFull, currentRouteAccess } =
    useWorkspaceSession();

  const [loading, setLoading] = useState(true);
  const [policyAccess, setPolicyAccess] = useState<PolicyAccessLevel>("READ");
  const [isFullAccess, setIsFullAccess] = useState(false);
  const [policies, setPolicies] = useState<PolicyItem[]>([]);
  const [categories, setCategories] = useState<string[]>(
    DEFAULT_POLICY_CATEGORIES
  );
  const [customCategories, setCustomCategories] = useState<
    CustomCategoryItem[]
  >([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: "success" | "pending" | "error";
    text: string;
  } | null>(null);

  // Search & category filter
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("ALL");

  // Add / Manage Categories Modal
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [savingCategory, setSavingCategory] = useState(false);

  // Reader modal
  const [readingPolicy, setReadingPolicy] = useState<PolicyItem | null>(null);
  const [ackingId, setAckingId] = useState<string | null>(null);

  // Create / Edit Modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState("");
  const [formCategory, setFormCategory] = useState("HR Handbook");
  const [isAddingInlineCategory, setIsAddingInlineCategory] = useState(false);
  const [inlineCategoryName, setInlineCategoryName] = useState("");
  const [formVersion, setFormVersion] = useState("v1.0");
  const [formEffectiveDate, setFormEffectiveDate] = useState("");
  const [formSummary, setFormSummary] = useState("");
  const [formContent, setFormContent] = useState("");
  const [formFileName, setFormFileName] = useState<string | null>(null);
  const [formFileDataUrl, setFormFileDataUrl] = useState<string | null>(null);
  const [savingPolicy, setSavingPolicy] = useState(false);

  // Role Policy Access Panel (Admin & Manager)
  const [showAccessBar, setShowAccessBar] = useState(false);
  const [roleRows, setRoleRows] = useState<RolePolicyRow[]>([]);
  const [savingRoleName, setSavingRoleName] = useState<string | null>(null);

  const effectiveFull = isFullAccess || sessionFull;
  const canWrite =
    (effectiveFull || policyAccess === "WRITE") &&
    canWriteOnRoute(currentRouteAccess);

  const fetchPolicies = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/policies");
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Unable to load organization policies.");
        return;
      }
      setPolicyAccess(data.policyAccess || "READ");
      setIsFullAccess(Boolean(data.isFullAccess));
      const normPolicies: PolicyItem[] = (data.policies || []).map(
        (p: PolicyItem) => ({ ...p, category: normalizePolicyCategory(p.category) })
      );
      setPolicies(normPolicies);
      if (Array.isArray(data.categories) && data.categories.length > 0) {
        setCategories(dedupeCategories(data.categories));
      }
      if (Array.isArray(data.customCategories)) {
        setCustomCategories(data.customCategories);
      }
    } catch {
      setErrorMsg("Network error loading organization policies.");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchRolesAccess = useCallback(async () => {
    try {
      const res = await fetch("/api/roles");
      if (!res.ok) return;
      const data = await res.json();
      const editable = (data.roles || []).filter(
        (r: RolePolicyRow) => !isFullAccessRole(r.roleName)
      );
      setRoleRows(editable);
    } catch {}
  }, []);

  useEffect(() => {
    fetchPolicies();
  }, [fetchPolicies]);

  useEffect(() => {
    if (effectiveFull && showAccessBar) {
      fetchRolesAccess();
    }
  }, [effectiveFull, showAccessBar, fetchRolesAccess]);

  const handleRolePolicyAccessChange = async (
    roleName: string,
    nextAccess: PolicyAccessLevel
  ) => {
    setSavingRoleName(roleName);
    try {
      const res = await fetch("/api/roles", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roleName, policyAccess: nextAccess }),
      });
      if (res.ok) {
        setRoleRows((prev) =>
          prev.map((r) =>
            r.roleName === roleName ? { ...r, policyAccess: nextAccess } : r
          )
        );
        setBanner({
          type: "success",
          text: `Updated Organization Policies access for ${roleName} to ${
            nextAccess === "HIDDEN"
              ? "Hidden"
              : nextAccess === "WRITE"
              ? "Read & Write"
              : "Read Only"
          }.`,
        });
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      }
    } catch {
      setBanner({ type: "error", text: "Failed to update role policy access." });
    } finally {
      setSavingRoleName(null);
    }
  };

  const openCreateModal = () => {
    setEditId(null);
    setFormTitle("");
    setFormCategory(
      selectedCategory !== "ALL"
        ? selectedCategory
        : categories[0] || "HR Handbook"
    );
    setIsAddingInlineCategory(false);
    setInlineCategoryName("");
    setFormVersion("v1.0");
    setFormEffectiveDate(new Date().toISOString().slice(0, 10));
    setFormSummary("");
    setFormContent("");
    setFormFileName(null);
    setFormFileDataUrl(null);
    setEditorOpen(true);
  };

  const openEditModal = (p: PolicyItem) => {
    setEditId(p.id);
    setFormTitle(p.title);
    setFormCategory(p.category);
    setIsAddingInlineCategory(false);
    setInlineCategoryName("");
    setFormVersion(p.version);
    setFormEffectiveDate(p.effectiveDate || "");
    setFormSummary(p.summary || "");
    setFormContent(p.content);
    setFormFileName(p.fileName);
    setFormFileDataUrl(p.fileDataUrl);
    setEditorOpen(true);
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCategoryName.trim();
    if (!clean) return;
    setSavingCategory(true);
    setBanner(null);
    try {
      const res = await fetch("/api/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ADD_CATEGORY", name: clean }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data.error || "Failed to add policy category.",
        });
        return;
      }
      setNewCategoryName("");
      if (res.status === 202 || data.pendingApproval) {
        setBanner({
          type: "pending",
          text:
            data.message ||
            "New category submitted for Admin/Manager approval.",
        });
        setCategoryModalOpen(false);
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      } else {
        if (Array.isArray(data.categories))
          setCategories(dedupeCategories(data.categories));
        if (Array.isArray(data.customCategories)) {
          setCustomCategories(data.customCategories);
        }
        setSelectedCategory(data.category || clean);
        setBanner({
          type: "success",
          text: `Added policy category "${data.category || clean}".`,
        });
      }
    } catch {
      setBanner({ type: "error", text: "Network error adding category." });
    } finally {
      setSavingCategory(false);
    }
  };

  const handleDeleteCustomCategory = async (cat: CustomCategoryItem) => {
    if (!window.confirm(`Remove policy category "${cat.name}"?`)) return;
    try {
      const res = await fetch(
        `/api/policies?categoryId=${encodeURIComponent(cat.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data.error || "Unable to remove category.",
        });
        return;
      }
      if (selectedCategory === cat.name) setSelectedCategory("ALL");
      setBanner({
        type: "success",
        text: `Removed category "${cat.name}".`,
      });
      fetchPolicies();
    } catch {
      setBanner({ type: "error", text: "Network error removing category." });
    }
  };

  const handleAttachmentPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setBanner({
        type: "error",
        text: "Policy attachment exceeds 8 MB limit.",
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setFormFileName(file.name);
      setFormFileDataUrl(String(reader.result || ""));
    };
    reader.readAsDataURL(file);
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedCategory = normalizePolicyCategory(
      isAddingInlineCategory ? inlineCategoryName : formCategory
    );
    if (!formTitle.trim() || !formContent.trim() || !resolvedCategory) return;
    setSavingPolicy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editId,
          title: formTitle.trim(),
          category: resolvedCategory,
          version: formVersion.trim() || "v1.0",
          effectiveDate: formEffectiveDate || null,
          summary: formSummary.trim() || null,
          content: formContent.trim(),
          fileName: formFileName,
          fileDataUrl: formFileDataUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data.error || "Failed to save organization policy.",
        });
        return;
      }
      setEditorOpen(false);
      if (res.status === 202 || data.pendingApproval) {
        setBanner({
          type: "pending",
          text:
            data.message ||
            "Your policy change has been submitted for Admin/Manager approval.",
        });
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      } else {
        setBanner({
          type: "success",
          text: editId
            ? "Organization policy updated."
            : "New organization policy published.",
        });
        fetchPolicies();
      }
    } catch {
      setBanner({ type: "error", text: "Network error saving policy." });
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleDeletePolicy = async (p: PolicyItem) => {
    if (!window.confirm(`Delete policy "${p.title}"?`)) return;
    try {
      const res = await fetch(`/api/policies?id=${encodeURIComponent(p.id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setBanner({ type: "success", text: `Deleted "${p.title}".` });
        if (readingPolicy?.id === p.id) setReadingPolicy(null);
        fetchPolicies();
      }
    } catch {}
  };

  const handleAcknowledge = async (policyId: string) => {
    setAckingId(policyId);
    try {
      const res = await fetch("/api/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ACKNOWLEDGE", id: policyId }),
      });
      if (res.ok) {
        setPolicies((prev) =>
          prev.map((item) =>
            item.id === policyId
              ? {
                  ...item,
                  acknowledged: true,
                  acknowledgedCount: item.acknowledged
                    ? item.acknowledgedCount
                    : item.acknowledgedCount + 1,
                }
              : item
          )
        );
        if (readingPolicy?.id === policyId) {
          setReadingPolicy((prev) =>
            prev
              ? {
                  ...prev,
                  acknowledged: true,
                  acknowledgedCount: prev.acknowledged
                    ? prev.acknowledgedCount
                    : prev.acknowledgedCount + 1,
                }
              : null
          );
        }
      }
    } catch {
    } finally {
      setAckingId(null);
    }
  };

  const filteredPolicies = useMemo(() => {
    return policies.filter((p) => {
      if (
        selectedCategory !== "ALL" &&
        p.category.trim().toLowerCase() !==
          selectedCategory.trim().toLowerCase()
      ) {
        return false;
      }
      if (
        searchQuery.trim() &&
        !`${p.title} ${p.category} ${p.summary || ""} ${p.content}`
          .toLowerCase()
          .includes(searchQuery.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [policies, selectedCategory, searchQuery]);

  return (
    <div className="p-5 sm:p-8 max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-slate-900 text-white flex items-center justify-center shrink-0 shadow-xs">
              <BookOpenCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-slate-900">
                  Organization Policies
                </h1>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    canWrite
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      : "bg-amber-50 text-amber-700 border border-amber-200"
                  }`}
                >
                  {canWrite ? "Read & Write" : "Read Only"}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Official company handbooks, NDA & confidentiality rules, leave guidelines, and compliance policies.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {effectiveFull && canWrite && (
              <button
                type="button"
                onClick={() => setShowAccessBar((v) => !v)}
                className={`px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                  showAccessBar
                    ? "bg-indigo-50 border-indigo-200 text-indigo-700"
                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                Role Access (Hidden / Read / Write)
              </button>
            )}

            {canWrite && (
              <button
                type="button"
                onClick={() => setCategoryModalOpen(true)}
                className="px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5 shrink-0" />
                Add / Manage Categories
              </button>
            )}

            {canWrite && (
              <button
                type="button"
                onClick={openCreateModal}
                className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shadow-2xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                Upload / Add Policy
              </button>
            )}
          </div>
        </div>

        {/* Admin & Manager Inline Role Policy Access Control */}
        {effectiveFull && showAccessBar && (
          <div className="bg-white rounded-2xl border border-indigo-200 p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-indigo-600" />
                  Organization Policies Role Access Matrix
                </h2>
                <p className="text-xs text-slate-500">
                  Set each role to <strong>Hidden</strong> (cannot see policies),{" "}
                  <strong>Read Only</strong> (can read & acknowledge), or{" "}
                  <strong>Read & Write</strong> (can submit policy updates for Admin/Manager approval).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAccessBar(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {roleRows.map((row) => (
                <div
                  key={row.roleName}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70"
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      {row.label}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Role Code: {row.roleName}
                    </div>
                  </div>

                  <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1 gap-1">
                    {(
                      [
                        { id: "HIDDEN", label: "Hidden" },
                        { id: "READ", label: "Read Only" },
                        { id: "WRITE", label: "Read & Write" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={savingRoleName === row.roleName}
                        onClick={() =>
                          handleRolePolicyAccessChange(row.roleName, opt.id)
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                          row.policyAccess === opt.id
                            ? opt.id === "HIDDEN"
                              ? "bg-rose-600 text-white"
                              : opt.id === "WRITE"
                              ? "bg-emerald-600 text-white"
                              : "bg-indigo-600 text-white"
                            : "text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Banner */}
        {banner && (
          <div
            className={`rounded-2xl border px-4 py-3 text-xs sm:text-sm flex items-center justify-between gap-3 ${
              banner.type === "pending"
                ? "bg-amber-50 border-amber-200 text-amber-900"
                : banner.type === "error"
                ? "bg-rose-50 border-rose-200 text-rose-800"
                : "bg-emerald-50 border-emerald-200 text-emerald-900"
            }`}
          >
            <div className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{banner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-slate-500 hover:text-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {errorMsg ? (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-rose-800 text-sm font-medium flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        ) : loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
            Loading organization policies...
          </div>
        ) : (
          <>
            {/* Filter & Search Bar */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedCategory("ALL")}
                  className={`h-8 px-3 rounded-xl text-xs font-semibold inline-flex items-center whitespace-nowrap shrink-0 transition cursor-pointer ${
                    selectedCategory === "ALL"
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  All Policies ({policies.length})
                </button>
                {categories.map((cat) => {
                  const count = policies.filter(
                    (p) =>
                      p.category.trim().toLowerCase() ===
                      cat.trim().toLowerCase()
                  ).length;
                  if (count === 0 && selectedCategory !== cat) return null;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`h-8 px-3 rounded-xl text-xs font-semibold inline-flex items-center whitespace-nowrap shrink-0 transition cursor-pointer ${
                        selectedCategory === cat
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {cat} ({count})
                    </button>
                  );
                })}
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => setCategoryModalOpen(true)}
                    className="h-8 px-2.5 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New Category</span>
                  </button>
                )}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search policies..."
                  className="h-8 pl-8 pr-3 rounded-xl border border-slate-200 text-xs w-56"
                />
              </div>
            </div>

            {/* Policy Grid */}
            {filteredPolicies.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
                <FileText className="w-9 h-9 text-slate-300 mx-auto" />
                <div className="text-sm font-semibold text-slate-800">
                  No Organization Policies Found
                </div>
                <p className="text-xs text-slate-500">
                  {canWrite
                    ? "Click 'Upload / Add Policy' to publish company handbooks and policies."
                    : "No published policies match your current filter."}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredPolicies.map((p) => (
                  <div
                    key={p.id}
                    className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700">
                            {p.category}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700">
                            {p.version}
                          </span>
                        </div>

                        {p.acknowledged ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Acknowledged
                          </span>
                        ) : (
                          <span className="text-[11px] font-medium text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full">
                            Unread
                          </span>
                        )}
                      </div>

                      <h3 className="text-base font-bold text-slate-900">
                        {p.title}
                      </h3>

                      <p className="text-xs text-slate-600 line-clamp-3">
                        {p.summary || p.content}
                      </p>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400 pt-1">
                        {p.effectiveDate && (
                          <span>Effective: {p.effectiveDate}</span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3 h-3" />
                          {p.acknowledgedCount} acknowledged
                        </span>
                        {p.hasAttachment && (
                          <span className="inline-flex items-center gap-1 text-indigo-600 font-medium">
                            <Paperclip className="w-3 h-3" />
                            {p.fileName || "Attached PDF"}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setReadingPolicy(p)}
                          className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 shrink-0" />
                          Read Policy
                        </button>

                        {!p.acknowledged && (
                          <button
                            type="button"
                            disabled={ackingId === p.id}
                            onClick={() => handleAcknowledge(p.id)}
                            className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold whitespace-nowrap cursor-pointer"
                          >
                            {ackingId === p.id
                              ? "Recording..."
                              : "I Have Read & Acknowledge"}
                          </button>
                        )}
                      </div>

                      {canWrite && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                            title="Edit Policy"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          {effectiveFull && (
                            <button
                              type="button"
                              onClick={() => handleDeletePolicy(p)}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                              title="Delete Policy"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* =====================================================================
           POLICY READER MODAL
           ===================================================================== */}
        {readingPolicy && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
              <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3 bg-slate-50">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700">
                      {readingPolicy.category}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">
                      {readingPolicy.version}
                    </span>
                    {readingPolicy.effectiveDate && (
                      <span className="text-xs text-slate-400">
                        • Effective {readingPolicy.effectiveDate}
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg font-bold text-slate-900">
                    {readingPolicy.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setReadingPolicy(null)}
                  className="p-1.5 rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-slate-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-4 flex-1">
                {readingPolicy.summary && (
                  <div className="p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-100 text-xs text-indigo-950 font-medium">
                    {readingPolicy.summary}
                  </div>
                )}

                <div className="prose prose-sm max-w-none text-slate-700 whitespace-pre-wrap text-xs sm:text-sm leading-relaxed">
                  {readingPolicy.content}
                </div>

                {readingPolicy.hasAttachment && readingPolicy.fileDataUrl && (
                  <div className="pt-4 border-t border-slate-100 flex items-center justify-between bg-slate-50 p-3.5 rounded-xl">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                      <Paperclip className="w-4 h-4 text-indigo-600" />
                      <span>
                        Official Policy Document:{" "}
                        {readingPolicy.fileName || "policy-document.pdf"}
                      </span>
                    </div>
                    <a
                      data-ro-keep="true"
                      href={readingPolicy.fileDataUrl}
                      download={readingPolicy.fileName || "policy-document"}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      Download Attachment
                    </a>
                  </div>
                )}
              </div>

              <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  {readingPolicy.acknowledgedCount} team member(s) acknowledged
                </span>

                <div className="flex items-center gap-2">
                  {readingPolicy.acknowledged ? (
                    <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      Acknowledged by You
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={ackingId === readingPolicy.id}
                      onClick={() => handleAcknowledge(readingPolicy.id)}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      I Have Read & Acknowledge
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* =====================================================================
           CREATE / EDIT ORGANIZATION POLICY MODAL
           ===================================================================== */}
        {editorOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {editId
                      ? "Update Organization Policy"
                      : "Upload / Publish Organization Policy"}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {effectiveFull
                      ? "Publishes immediately across roles granted Read or Write policy access."
                      : "Your policy update will be submitted for Admin/Manager approval before taking effect."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSavePolicy} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Policy Title
                    </label>
                    <input
                      type="text"
                      required
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      placeholder="e.g., Remote Work & Data Confidentiality Policy"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Version
                    </label>
                    <input
                      type="text"
                      value={formVersion}
                      onChange={(e) => setFormVersion(e.target.value)}
                      placeholder="v1.0"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        Category
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setIsAddingInlineCategory((prev) => !prev);
                          setInlineCategoryName("");
                        }}
                        className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 cursor-pointer"
                      >
                        {isAddingInlineCategory ? (
                          <span>Choose Existing</span>
                        ) : (
                          <>
                            <Plus className="w-3 h-3" />
                            <span>Add New Category</span>
                          </>
                        )}
                      </button>
                    </div>
                    {isAddingInlineCategory ? (
                      <input
                        type="text"
                        required
                        autoFocus
                        value={inlineCategoryName}
                        onChange={(e) => setInlineCategoryName(e.target.value)}
                        placeholder="e.g., Travel & Expense, Remote Work..."
                        className="w-full rounded-xl border border-indigo-300 bg-indigo-50/30 px-3 py-2 text-xs focus:outline-hidden focus:ring-2 focus:ring-indigo-500/30"
                      />
                    ) : (
                      <select
                        value={formCategory}
                        onChange={(e) => {
                          if (e.target.value === "__ADD_NEW__") {
                            setIsAddingInlineCategory(true);
                            setInlineCategoryName("");
                          } else {
                            setFormCategory(e.target.value);
                          }
                        }}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white"
                      >
                        {Array.from(
                          new Set(
                            formCategory && !categories.includes(formCategory)
                              ? [...categories, formCategory]
                              : categories
                          )
                        ).map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                        <option value="__ADD_NEW__">
                          + Add New Category...
                        </option>
                      </select>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Effective Date
                    </label>
                    <input
                      type="date"
                      value={formEffectiveDate}
                      onChange={(e) => setFormEffectiveDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Executive Summary
                  </label>
                  <input
                    type="text"
                    value={formSummary}
                    onChange={(e) => setFormSummary(e.target.value)}
                    placeholder="Short 1-2 sentence overview shown on policy cards..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Policy Content & Guidelines
                  </label>
                  <textarea
                    required
                    rows={7}
                    value={formContent}
                    onChange={(e) => setFormContent(e.target.value)}
                    placeholder="Write full policy clauses, scope, and compliance expectations..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Attach Signed Policy PDF / Handbook Document (Optional)
                  </label>
                  <input
                    type="file"
                    accept=".pdf,image/*"
                    onChange={handleAttachmentPick}
                    className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:bg-indigo-50 file:text-indigo-700 file:font-semibold"
                  />
                  {formFileName && (
                    <div className="mt-1 text-[11px] text-emerald-700 font-medium flex items-center gap-2">
                      <span>Attached: {formFileName}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setFormFileName(null);
                          setFormFileDataUrl(null);
                        }}
                        className="text-rose-600 underline"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setEditorOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingPolicy}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold"
                  >
                    {savingPolicy
                      ? "Saving..."
                      : effectiveFull
                      ? editId
                        ? "Save Policy"
                        : "Publish Policy"
                      : "Submit Policy for Approval"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* =====================================================================
           ADD / MANAGE POLICY CATEGORIES MODAL
           ===================================================================== */}
        {categoryModalOpen && canWrite && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full max-h-[85vh] overflow-y-auto p-6 shadow-xl space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    <Tag className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Organization Policy Categories
                    </h3>
                    <p className="text-xs text-slate-500">
                      Create custom policy categories for filter tabs & new policy uploads
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCategoryModalOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleAddCategory} className="flex gap-2">
                <input
                  type="text"
                  required
                  autoFocus
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="Enter new category name (e.g., Remote Work, Travel & Expense)..."
                  className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-xs focus:outline-hidden focus:ring-2 focus:ring-indigo-500/30"
                />
                <button
                  type="submit"
                  disabled={savingCategory || !newCategoryName.trim()}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>{savingCategory ? "Adding..." : "Add Category"}</span>
                </button>
              </form>

              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Available Categories ({categories.length})
                </div>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                  {categories.map((catName) => {
                    const customObj = customCategories.find(
                      (c) => c.name.toLowerCase() === catName.toLowerCase()
                    );
                    const count = policies.filter(
                      (p) => p.category.toLowerCase() === catName.toLowerCase()
                    ).length;
                    return (
                      <div
                        key={catName}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white hover:bg-slate-50/70"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-semibold text-slate-800 truncate">
                            {catName}
                          </span>
                          {customObj ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700">
                              Custom
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-500">
                              Default
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] text-slate-500">
                            {count} {count === 1 ? "policy" : "policies"}
                          </span>
                          {customObj && effectiveFull && count === 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                handleDeleteCustomCategory(customObj)
                              }
                              title="Remove unused custom category"
                              className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setCategoryModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}
    </div>
  );
}

export default function OrganizationPoliciesPage() {
  return (
    <AppShell>
      <OrganizationPoliciesContent />
    </AppShell>
  );
}

"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  BookOpen,
  Check,
  Code2,
  Copy,
  ExternalLink,
  FileCode2,
  FolderTree,
  GitBranch,
  Lock,
  PauseCircle,
  Search,
  ShieldCheck,
} from "lucide-react";

interface SharedFileMeta {
  path: string;
  size: number;
  lines: number;
}

interface SharedFileDetail extends SharedFileMeta {
  content: string;
}

interface RepoSharePayload {
  ok: boolean;
  repoName: string;
  ownerLogin: string;
  description: string;
  liveDemoUrl: string;
  includeCode: boolean;
  readme: string;
  files: SharedFileMeta[];
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function isSafeHref(url: string): boolean {
  const clean = url.trim();
  return (
    clean.startsWith("https://") ||
    clean.startsWith("http://") ||
    clean.startsWith("/") ||
    clean.startsWith("#")
  );
}

function rewriteAssetSrc(src: string, shareKey: string): string {
  const clean = src.trim();
  if (clean.startsWith("./public/brand/")) {
    return `/brand/${clean.slice("./public/brand/".length)}`;
  }
  if (clean.startsWith("./docs/screenshots/")) {
    const fileName = clean.slice("./docs/screenshots/".length);
    return `/api/repo-share/asset?key=${encodeURIComponent(
      shareKey
    )}&name=${encodeURIComponent(fileName)}`;
  }
  return clean;
}

function renderInlineMarkdown(
  text: string,
  shareKey: string,
  keyPrefix: string
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRe =
    /(!\[[^\]]*\]\([^)]+\)|\[[^\]]+\]\([^)]+\)|`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    const tokenKey = `${keyPrefix}-${partIdx++}`;

    if (token.startsWith("![")) {
      const m = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(token);
      if (m) {
        const src = rewriteAssetSrc(m[2], shareKey);
        nodes.push(
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={tokenKey}
            src={src}
            alt={m[1] || "Screenshot"}
            className="w-full rounded-2xl border border-slate-200 shadow-md my-3 bg-slate-950"
          />
        );
      }
    } else if (token.startsWith("[")) {
      const m = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (m && isSafeHref(m[2])) {
        const external = /^https?:\/\//i.test(m[2]);
        nodes.push(
          <a
            key={tokenKey}
            href={m[2]}
            target={external ? "_blank" : undefined}
            rel={external ? "noreferrer" : undefined}
            className="font-semibold text-[#2573B8] hover:underline"
          >
            {m[1]}
          </a>
        );
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith("`")) {
      nodes.push(
        <code
          key={tokenKey}
          className="px-1.5 py-0.5 rounded-md bg-slate-100 border border-slate-200/80 text-[12px] font-mono text-[#181240]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("**")) {
      nodes.push(
        <strong key={tokenKey} className="font-bold text-slate-900">
          {renderInlineMarkdown(token.slice(2, -2), shareKey, `${tokenKey}-b`)}
        </strong>
      );
    } else if (token.startsWith("*")) {
      nodes.push(
        <em key={tokenKey} className="italic text-slate-600">
          {renderInlineMarkdown(token.slice(1, -1), shareKey, `${tokenKey}-i`)}
        </em>
      );
    }

    lastIdx = match.index + token.length;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }
  return nodes;
}

function HeroHtmlBlock({
  htmlBlock,
  shareKey,
}: {
  htmlBlock: string;
  shareKey: string;
}) {
  const bannerMatch = /<img[^>]*src="([^"]+)"[^>]*alt="([^"]*)"/i.exec(
    htmlBlock
  );
  const h1Match = /<h1>([^<]+)<\/h1>/i.exec(htmlBlock);
  const subtitleMatch = /<p><strong>([^<]+)<\/strong><\/p>/i.exec(htmlBlock);

  const badgeMatches = Array.from(
    htmlBlock.matchAll(
      /(?:<a\s+href="([^"]+)"[^>]*>\s*)?<img\s+src="(https:\/\/img\.shields\.io\/[^"]+)"\s+alt="([^"]*)"\s*\/?>\s*(?:<\/a>)?/gi
    )
  );

  return (
    <div className="rounded-2xl bg-gradient-to-br from-[#0F1035] via-[#181240] to-[#38286E] p-6 sm:p-8 text-center text-white shadow-lg border border-white/10 mb-6">
      {bannerMatch && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={rewriteAssetSrc(bannerMatch[1], shareKey)}
          alt={bannerMatch[2] || "Samanvay"}
          className="mx-auto max-w-md w-full rounded-xl mb-5"
        />
      )}
      {h1Match && (
        <h1 className="font-samanvay-heading text-2xl sm:text-3xl font-extrabold tracking-[0.04em] text-white">
          {h1Match[1]}
        </h1>
      )}
      {subtitleMatch && (
        <p className="mt-2.5 text-xs sm:text-sm font-medium text-teal-200 max-w-2xl mx-auto">
          {subtitleMatch[1]}
        </p>
      )}
      {badgeMatches.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {badgeMatches.map((m, idx) => {
            const href = m[1] && isSafeHref(m[1]) ? m[1] : null;
            const imgEl = (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={m[2]}
                alt={m[3] || "Badge"}
                className="h-6 rounded-sm"
              />
            );
            return href ? (
              <a
                key={idx}
                href={href}
                target="_blank"
                rel="noreferrer"
                className="hover:opacity-90 transition"
              >
                {imgEl}
              </a>
            ) : (
              <span key={idx}>{imgEl}</span>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MarkdownReadmeRenderer({
  markdown,
  shareKey,
}: {
  markdown: string;
  shareKey: string;
}) {
  const blocks = useMemo(() => {
    const lines = markdown.split(/\r?\n/);
    const rendered: React.ReactNode[] = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i += 1;
        continue;
      }

      // Leading centered HTML hero block
      if (trimmed.startsWith('<div align="center">')) {
        const htmlLines = [line];
        i += 1;
        while (i < lines.length && !lines[i].trim().startsWith("</div>")) {
          htmlLines.push(lines[i]);
          i += 1;
        }
        if (i < lines.length) {
          htmlLines.push(lines[i]);
          i += 1;
        }
        rendered.push(
          <HeroHtmlBlock
            key={`hero-${i}`}
            htmlBlock={htmlLines.join("\n")}
            shareKey={shareKey}
          />
        );
        continue;
      }

      // Fenced code blocks
      if (trimmed.startsWith("```")) {
        const lang = trimmed.slice(3).trim();
        const codeLines: string[] = [];
        i += 1;
        while (i < lines.length && !lines[i].trim().startsWith("```")) {
          codeLines.push(lines[i]);
          i += 1;
        }
        if (i < lines.length) i += 1;
        rendered.push(
          <div
            key={`code-${i}`}
            className="my-4 rounded-xl overflow-hidden border border-slate-800 bg-[#0F1035] text-slate-100"
          >
            {lang && (
              <div className="px-3.5 py-1.5 text-[10px] font-mono uppercase tracking-wider text-teal-300 bg-white/5 border-b border-white/10">
                {lang}
              </div>
            )}
            <pre className="p-4 text-xs font-mono overflow-x-auto leading-relaxed">
              <code>{codeLines.join("\n")}</code>
            </pre>
          </div>
        );
        continue;
      }

      // Horizontal rules
      if (/^---+$/.test(trimmed)) {
        rendered.push(<hr key={`hr-${i}`} className="my-6 border-slate-200" />);
        i += 1;
        continue;
      }

      // Headings
      const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const headingText = headingMatch[2];
        const cls =
          level === 1
            ? "font-samanvay-heading text-2xl font-extrabold text-[#181240] mt-6 mb-3"
            : level === 2
            ? "font-samanvay-heading text-xl font-bold text-[#181240] mt-6 mb-3 pb-2 border-b border-slate-200"
            : level === 3
            ? "text-base font-bold text-[#181240] mt-5 mb-2"
            : "text-sm font-bold text-slate-800 mt-4 mb-1.5";
        rendered.push(
          <div key={`h-${i}`} className={cls}>
            {renderInlineMarkdown(headingText, shareKey, `h-${i}`)}
          </div>
        );
        i += 1;
        continue;
      }

      // GFM Table
      if (trimmed.startsWith("|")) {
        const tableLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith("|")) {
          tableLines.push(lines[i].trim());
          i += 1;
        }
        const splitRow = (row: string) =>
          row
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split("|")
            .map((cell) => cell.trim());

        if (tableLines.length >= 2) {
          const headerCells = splitRow(tableLines[0]);
          const isSepRow = /^[\s|:-]+$/.test(tableLines[1]);
          const bodyRows = (isSepRow ? tableLines.slice(2) : tableLines.slice(1)).map(
            splitRow
          );
          rendered.push(
            <div
              key={`tbl-${i}`}
              className="my-4 overflow-x-auto rounded-xl border border-slate-200"
            >
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-[#181240]">
                  <tr>
                    {headerCells.map((cell, ci) => (
                      <th key={ci} className="px-3.5 py-2.5 font-bold">
                        {renderInlineMarkdown(cell, shareKey, `th-${i}-${ci}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {bodyRows.map((cells, ri) => (
                    <tr key={ri} className="hover:bg-slate-50/70">
                      {cells.map((cell, ci) => (
                        <td
                          key={ci}
                          className="px-3.5 py-2.5 text-slate-700 align-top"
                        >
                          {renderInlineMarkdown(
                            cell,
                            shareKey,
                            `td-${i}-${ri}-${ci}`
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
          continue;
        }
      }

      // Blockquote
      if (trimmed.startsWith(">")) {
        const quoteLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith(">")) {
          quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
          i += 1;
        }
        rendered.push(
          <blockquote
            key={`q-${i}`}
            className="my-4 pl-4 pr-3 py-2.5 border-l-4 border-[#1CA39E] bg-teal-50/50 rounded-r-xl text-xs text-slate-700 leading-relaxed"
          >
            {renderInlineMarkdown(quoteLines.join(" "), shareKey, `q-${i}`)}
          </blockquote>
        );
        continue;
      }

      // Unordered or Ordered Lists
      if (/^([-*]|\d+\.)\s+/.test(trimmed)) {
        const isOrdered = /^\d+\.\s+/.test(trimmed);
        const listItems: string[] = [];
        while (
          i < lines.length &&
          /^\s*([-*]|\d+\.)\s+/.test(lines[i])
        ) {
          listItems.push(lines[i].trim().replace(/^([-*]|\d+\.)\s+/, ""));
          i += 1;
        }
        const ListTag = isOrdered ? "ol" : "ul";
        rendered.push(
          <ListTag
            key={`list-${i}`}
            className={`my-3 space-y-1.5 pl-5 text-sm text-slate-700 leading-relaxed ${
              isOrdered ? "list-decimal" : "list-disc"
            }`}
          >
            {listItems.map((item, li) => (
              <li key={li}>
                {renderInlineMarkdown(item, shareKey, `li-${i}-${li}`)}
              </li>
            ))}
          </ListTag>
        );
        continue;
      }

      // Paragraph / Standalone image
      const paraLines: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() !== "" &&
        !lines[i].trim().startsWith("#") &&
        !lines[i].trim().startsWith("|") &&
        !lines[i].trim().startsWith("```") &&
        !lines[i].trim().startsWith(">") &&
        !/^---+$/.test(lines[i].trim()) &&
        !/^([-*]|\d+\.)\s+/.test(lines[i].trim())
      ) {
        paraLines.push(lines[i].trim());
        i += 1;
      }
      rendered.push(
        <p key={`p-${i}`} className="my-2.5 text-sm text-slate-700 leading-relaxed">
          {renderInlineMarkdown(paraLines.join(" "), shareKey, `p-${i}`)}
        </p>
      );
    }

    return rendered;
  }, [markdown, shareKey]);

  return <div>{blocks}</div>;
}

function RepoShareContent() {
  const searchParams = useSearchParams();
  const shareKey = (searchParams.get("key") || "").trim();

  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState<{
    message: string;
    code?: string;
  } | null>(null);
  const [repoData, setRepoData] = useState<RepoSharePayload | null>(null);

  const [activeTab, setActiveTab] = useState<"readme" | "code">("readme");
  const [fileFilter, setFileFilter] = useState("");
  const [selectedFilePath, setSelectedFilePath] = useState<string>("");
  const [fileLoading, setFileLoading] = useState(false);
  const [fileCache, setFileCache] = useState<Record<string, SharedFileDetail>>(
    {}
  );
  const [copiedFile, setCopiedFile] = useState(false);

  const loadRepository = useCallback(async () => {
    if (!shareKey) {
      setRepoData(null);
      setErrorState({
        message:
          "Private repository — open the secret share link provided by the repository owner.",
        code: "INVALID_KEY",
      });
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorState(null);
    try {
      const res = await fetch(
        `/api/repo-share?key=${encodeURIComponent(shareKey)}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!res.ok) {
        setRepoData(null);
        setErrorState({
          message:
            data.error ||
            "Private repository — valid owner share link is required.",
          code: data.code,
        });
        return;
      }

      const payload = data as RepoSharePayload;
      setRepoData(payload);
      if (payload.files.length > 0) {
        const preferred =
          payload.files.find((f) => f.path === "src/app/login/page.tsx")?.path ||
          payload.files.find((f) => f.path === "prisma/schema.prisma")?.path ||
          payload.files[0].path;
        setSelectedFilePath((prev) => prev || preferred);
      }
    } catch {
      setErrorState({
        message: "Unable to load shared repository bundle right now.",
      });
    } finally {
      setLoading(false);
    }
  }, [shareKey]);

  useEffect(() => {
    void loadRepository();
  }, [loadRepository]);

  useEffect(() => {
    if (
      activeTab !== "code" ||
      !repoData?.includeCode ||
      !selectedFilePath ||
      fileCache[selectedFilePath] ||
      !shareKey
    ) {
      return;
    }

    let cancelled = false;
    setFileLoading(true);
    fetch(
      `/api/repo-share?key=${encodeURIComponent(
        shareKey
      )}&file=${encodeURIComponent(selectedFilePath)}`,
      { cache: "no-store" }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.file) {
          setFileCache((prev) => ({
            ...prev,
            [selectedFilePath]: data.file as SharedFileDetail,
          }));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setFileLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, repoData?.includeCode, selectedFilePath, fileCache, shareKey]);

  const filteredFiles = useMemo(() => {
    const files = repoData?.files || [];
    const q = fileFilter.trim().toLowerCase();
    if (!q) return files;
    return files.filter((f) => f.path.toLowerCase().includes(q));
  }, [repoData?.files, fileFilter]);

  const activeFileDetail = selectedFilePath
    ? fileCache[selectedFilePath] || null
    : null;

  async function copyCurrentFile() {
    if (!activeFileDetail) return;
    try {
      await navigator.clipboard.writeText(activeFileDetail.content);
      setCopiedFile(true);
      setTimeout(() => setCopiedFile(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0F1035] flex items-center justify-center p-6 text-white text-sm font-semibold">
        Loading Samanvay Private Repository Viewer...
      </div>
    );
  }

  if (errorState || !repoData) {
    const isPaused = errorState?.code === "LINK_PAUSED";
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#0F1035] via-[#181240] to-[#38286E] p-4 sm:p-8 flex items-center justify-center">
        <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-[#E2E8F0] overflow-hidden">
          <div
            style={{ backgroundImage: "var(--samanvay-gradient)" }}
            className="h-1.5 w-full"
          />
          <div className="p-7 space-y-5">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 border border-slate-200 p-1.5 flex items-center justify-center shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/brand/samanvay-icon.png"
                  alt="Samanvay"
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div>
                <h1 className="font-samanvay-heading text-lg font-extrabold text-[#181240]">
                  {isPaused
                    ? "Repository Share Link Paused"
                    : "Private Repository — Link Required"}
                </h1>
                <p className="text-xs text-[#4A5568]">
                  parag-suthar94-dev / Samanvay
                </p>
              </div>
            </div>

            <div
              data-testid="repo-share-locked"
              className={`rounded-2xl border p-4 flex items-start gap-3 text-xs leading-relaxed ${
                isPaused
                  ? "bg-amber-50 border-amber-200 text-amber-900"
                  : "bg-slate-50 border-slate-200 text-slate-700"
              }`}
            >
              {isPaused ? (
                <PauseCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              ) : (
                <Lock className="w-5 h-5 text-[#181240] shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-bold text-slate-900 mb-0.5">
                  {isPaused ? "Temporarily Disabled by Owner" : "Restricted Access"}
                </div>
                <p>{errorState?.message}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-1 text-xs">
              <Link
                href="/login"
                className="font-semibold text-[#2573B8] hover:underline"
              >
                Go to Samanvay Live Portal →
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F7FA] text-slate-900">
      {/* Top Repository Header */}
      <header className="bg-[#0F1035] text-white border-b border-white/10">
        <div
          style={{ backgroundImage: "var(--samanvay-gradient)" }}
          className="h-1.5 w-full"
        />
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-white p-1.5 flex items-center justify-center shadow-md shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/samanvay-icon.png"
                alt="Samanvay"
                className="max-h-full max-w-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-samanvay-heading text-base sm:text-lg font-extrabold tracking-[0.03em] truncate">
                  {repoData.ownerLogin} / {repoData.repoName}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-teal-500/20 text-teal-200 border border-teal-400/30">
                  <ShieldCheck className="w-3 h-3" />
                  <span>Private • Secret Link Access</span>
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5 truncate">
                {repoData.description}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {repoData.includeCode && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 text-xs font-semibold text-slate-200 border border-white/10">
                <GitBranch className="w-3.5 h-3.5 text-[#1CA39E]" />
                <span>main · {repoData.files.length} files</span>
              </span>
            )}
            <a
              href={repoData.liveDemoUrl}
              target="_blank"
              rel="noreferrer"
              className="px-4 py-2 rounded-xl bg-[#1CA39E] hover:bg-[#168985] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition"
            >
              <span>Open Live Cloud Demo</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* View Switch Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex p-1 rounded-2xl bg-white border border-slate-200 shadow-2xs">
            <button
              type="button"
              onClick={() => setActiveTab("readme")}
              className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition ${
                activeTab === "readme"
                  ? "bg-[#181240] text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>README.md Showcase</span>
            </button>
            {repoData.includeCode && (
              <button
                type="button"
                onClick={() => setActiveTab("code")}
                className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition ${
                  activeTab === "code"
                    ? "bg-[#181240] text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>Code Explorer ({repoData.files.length})</span>
              </button>
            )}
          </div>

          <div className="text-[11px] text-slate-500">
            Read-only shared snapshot · GitHub repository stays private
          </div>
        </div>

        {activeTab === "readme" ? (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8">
            <MarkdownReadmeRenderer
              markdown={repoData.readme}
              shareKey={shareKey}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* File Tree Column */}
            <aside className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
              <div className="p-3 border-b border-slate-200 space-y-2 bg-slate-50/70">
                <div className="flex items-center justify-between text-xs font-bold text-[#181240]">
                  <span className="inline-flex items-center gap-1.5">
                    <FolderTree className="w-3.5 h-3.5 text-[#2573B8]" />
                    <span>Repository Files</span>
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">
                    {filteredFiles.length}/{repoData.files.length}
                  </span>
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={fileFilter}
                    onChange={(e) => setFileFilter(e.target.value)}
                    placeholder="Filter path (e.g. login, prisma, api)..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#2573B8]"
                  />
                </div>
              </div>
              <div className="max-h-[600px] overflow-y-auto divide-y divide-slate-100">
                {filteredFiles.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500">
                    No matching files found.
                  </div>
                ) : (
                  filteredFiles.map((file) => {
                    const active = selectedFilePath === file.path;
                    return (
                      <button
                        key={file.path}
                        type="button"
                        onClick={() => setSelectedFilePath(file.path)}
                        className={`w-full text-left px-3.5 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer transition ${
                          active
                            ? "bg-[#181240] text-white"
                            : "hover:bg-slate-50 text-slate-700"
                        }`}
                      >
                        <span className="font-mono text-[11px] truncate flex items-center gap-1.5 min-w-0">
                          <FileCode2
                            className={`w-3.5 h-3.5 shrink-0 ${
                              active ? "text-[#1CA39E]" : "text-slate-400"
                            }`}
                          />
                          <span className="truncate">{file.path}</span>
                        </span>
                        <span
                          className={`text-[10px] font-mono shrink-0 ${
                            active ? "text-teal-200" : "text-slate-400"
                          }`}
                        >
                          {file.lines}L
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* File Content Viewer */}
            <section className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
              {selectedFilePath ? (
                <>
                  <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-bold text-[#181240] truncate">
                        {selectedFilePath}
                      </div>
                      {activeFileDetail && (
                        <div className="text-[11px] text-slate-500 font-mono">
                          {activeFileDetail.lines} lines ·{" "}
                          {formatBytes(activeFileDetail.size)}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={!activeFileDetail}
                      onClick={() => void copyCurrentFile()}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedFile ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Code</span>
                        </>
                      )}
                    </button>
                  </div>
                  {fileLoading && !activeFileDetail ? (
                    <div className="p-6 text-xs text-slate-500">
                      Loading file contents...
                    </div>
                  ) : activeFileDetail ? (
                    <div className="max-h-[600px] overflow-auto bg-[#0F1035] text-slate-100 p-4 font-mono text-[11.5px] leading-relaxed">
                      <table className="w-full border-collapse">
                        <tbody>
                          {activeFileDetail.content
                            .split(/\r?\n/)
                            .map((lineText, idx) => (
                              <tr key={idx} className="hover:bg-white/5">
                                <td className="select-none pr-4 text-right text-slate-500 align-top w-10">
                                  {idx + 1}
                                </td>
                                <td className="whitespace-pre text-slate-100">
                                  {lineText || " "}
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="p-6 text-xs text-slate-500">
                      Select a file from the left tree to view its source code.
                    </div>
                  )}
                </>
              ) : (
                <div className="p-6 text-xs text-slate-500">
                  Select a file to inspect source code.
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

export default function RepoSharePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#0F1035] flex items-center justify-center text-white text-sm font-semibold">
          Loading Samanvay Private Repository Viewer...
        </div>
      }
    >
      <RepoShareContent />
    </Suspense>
  );
}

import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import {
  getPrimaryGithubOwner,
  verifyDemoControlAccess,
} from "@/lib/demo-control";

const PRIVATE_KB_DOCS = [
  {
    id: "agents-guide",
    title: "AI Developer & Repository Guide",
    relPath: "AGENTS.md",
  },
  {
    id: "auto-index",
    title: "Auto-Generated Codebase Index",
    relPath: path.join("docs", "AUTO_KNOWLEDGE_INDEX.md"),
  },
  {
    id: "knowledge-base",
    title: "Master Knowledge Base & RBAC",
    relPath: path.join("docs", "KNOWLEDGE_BASE.md"),
  },
  {
    id: "modules-workflows",
    title: "Modules & Business Workflows",
    relPath: path.join("docs", "MODULES_AND_WORKFLOWS.md"),
  },
  {
    id: "architecture-db",
    title: "Architecture & 29-Model Schema",
    relPath: path.join("docs", "ARCHITECTURE_AND_DATABASE.md"),
  },
  {
    id: "cloud-deploy",
    title: "Multi-Host Cloud & GitHub Sync",
    relPath: path.join("docs", "CLOUD_DEPLOY_AND_GITHUB_SYNC.md"),
  },
] as const;

export async function GET() {
  const auth = await verifyDemoControlAccess();
  if (!auth.authorized || !auth.owner) {
    return NextResponse.json(
      {
        error: `Unauthorized. Only GitHub repository owner (@${getPrimaryGithubOwner()}) can view the private Knowledge Base.`,
      },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const owner = auth.owner;
  const rootDir = process.cwd();
  const documents = PRIVATE_KB_DOCS.map((doc) => {
    const absPath = path.join(rootDir, doc.relPath);
    let content = "";
    try {
      if (fs.existsSync(absPath)) {
        content = fs.readFileSync(absPath, "utf8");
      }
    } catch {
      content = "";
    }
    return {
      id: doc.id,
      title: doc.title,
      path: doc.relPath.replace(/\\/g, "/"),
      content:
        content ||
        `Document ${doc.relPath.replace(/\\/g, "/")} is kept strictly local-only (excluded from public GitHub via .gitignore) for owner (@${owner.githubLogin}) privacy. Open it in your local workspace or run locally to view.`,
    };
  });

  return NextResponse.json(
    {
      ok: true,
      owner,
      documents,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

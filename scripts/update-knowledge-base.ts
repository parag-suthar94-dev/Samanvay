import fs from "fs";
import path from "path";
import zlib from "zlib";

const ROOT = process.cwd();
const OUT_FILE = path.join(ROOT, "docs", "AUTO_KNOWLEDGE_INDEX.md");
const REPO_SHARE_SNAPSHOT_FILE = path.join(
  ROOT,
  "prisma",
  "repo-share-snapshot.json.gz"
);

function walkFiles(dir: string, matcher: (relPath: string) => boolean): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];

  function walk(current: string) {
    const entries = fs
      .readdirSync(current, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (
        entry.name === "node_modules" ||
        entry.name === ".next" ||
        entry.name === ".git"
      ) {
        continue;
      }
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else {
        const rel = path.relative(ROOT, fullPath).replace(/\\/g, "/");
        if (matcher(rel)) {
          results.push(rel);
        }
      }
    }
  }

  walk(dir);
  return results.sort((a, b) => a.localeCompare(b));
}

function parsePrismaModels(): Array<{ name: string; fields: string[] }> {
  const schemaPath = path.join(ROOT, "prisma", "schema.prisma");
  if (!fs.existsSync(schemaPath)) return [];
  const raw = fs.readFileSync(schemaPath, "utf8");
  const lines = raw.split(/\r?\n/);

  const models: Array<{ name: string; fields: string[] }> = [];
  let current: { name: string; fields: string[] } | null = null;

  for (const line of lines) {
    const startMatch = line.match(/^\s*model\s+([A-Za-z0-9_]+)\s*\{/);
    if (startMatch) {
      current = { name: startMatch[1], fields: [] };
      continue;
    }
    if (current && /^\s*\}/.test(line)) {
      models.push(current);
      current = null;
      continue;
    }
    if (current) {
      const trimmed = line.trim();
      if (
        !trimmed ||
        trimmed.startsWith("//") ||
        trimmed.startsWith("@@")
      ) {
        continue;
      }
      const fieldMatch = trimmed.match(/^([A-Za-z0-9_]+)\s+/);
      if (fieldMatch) {
        current.fields.push(fieldMatch[1]);
      }
    }
  }

  return models;
}

function parseApiRoutes(): Array<{
  endpoint: string;
  methods: string[];
  file: string;
}> {
  const files = walkFiles(
    path.join(ROOT, "src", "app", "api"),
    (rel) => rel.endsWith("/route.ts") || rel.endsWith("/route.js")
  );
  return files.map((file) => {
    const content = fs.readFileSync(path.join(ROOT, file), "utf8");
    const methods: string[] = [];
    for (const m of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
      const re = new RegExp(
        `export\\s+(?:async\\s+)?function\\s+${m}\\b|export\\s+const\\s+${m}\\s*=`,
        "m"
      );
      if (re.test(content)) methods.push(m);
    }
    const endpoint =
      "/" +
      file
        .replace(/^src\/app\//, "")
        .replace(/\/route\.(ts|js)$/, "");
    return {
      endpoint,
      methods: methods.length > 0 ? methods : ["HANDLER"],
      file,
    };
  });
}

function parsePageRoutes(): Array<{ route: string; file: string }> {
  const files = walkFiles(
    path.join(ROOT, "src", "app"),
    (rel) => rel.endsWith("/page.tsx") || rel === "src/app/page.tsx"
  );
  return files.map((file) => {
    const stripped = file
      .replace(/^src\/app/, "")
      .replace(/\/page\.tsx$/, "");
    return {
      route: stripped || "/",
      file,
    };
  });
}

function parseModules(dir: string): Array<{
  file: string;
  lines: number;
  exportsList: string[];
}> {
  const files = walkFiles(
    dir,
    (rel) => rel.endsWith(".ts") || rel.endsWith(".tsx")
  );
  return files.map((file) => {
    const content = fs.readFileSync(path.join(ROOT, file), "utf8");
    const lines = content.split(/\r?\n/).length;
    const exportsSet = new Set<string>();
    const exportMatches = content.matchAll(
      /^export\s+(?:default\s+)?(?:async\s+)?(?:function|const|class|interface|type)\s+([A-Za-z0-9_]+)/gm
    );
    for (const match of exportMatches) {
      exportsSet.add(match[1]);
    }
    return {
      file,
      lines,
      exportsList: Array.from(exportsSet).slice(0, 8),
    };
  });
}

function readPackageScripts(): Record<string, string> {
  const pkgPath = path.join(ROOT, "package.json");
  if (!fs.existsSync(pkgPath)) return {};
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as {
      scripts?: Record<string, string>;
    };
    return pkg.scripts || {};
  } catch {
    return {};
  }
}

function isExcludedFromRepoShare(relPath: string): boolean {
  const norm = relPath.replace(/\\/g, "/");
  if (
    norm === "AGENTS.md" ||
    norm === "GEMINI.md" ||
    norm === "src/lib/demo-control.ts" ||
    norm === "src/lib/repo-share.ts" ||
    norm.startsWith(".agents/") ||
    norm.startsWith("docs/") ||
    norm.startsWith("src/app/demo-control/") ||
    norm.startsWith("src/app/api/demo-control/") ||
    norm.startsWith("src/app/repo-share/") ||
    norm.startsWith("src/app/api/repo-share/") ||
    norm.startsWith(".git/") ||
    norm.startsWith("node_modules/") ||
    norm.startsWith(".next/") ||
    norm.startsWith(".vercel/")
  ) {
    return true;
  }

  const base = path.basename(norm);
  if (base.startsWith(".env") && norm !== ".env.example") {
    return true;
  }

  const lower = norm.toLowerCase();
  if (
    /\.(db|db-journal|db-wal|db-shm|sqlite|sqlite3|gz|zip|png|jpe?g|webp|gif|ico|bmp|pdf|woff2?|ttf|eot|mp4|mp3|wav)$/.test(
      lower
    )
  ) {
    return true;
  }

  return false;
}

function buildRepoShareSnapshot() {
  const rootFiles = [
    "README.md",
    "package.json",
    "tsconfig.json",
    "next.config.ts",
    "postcss.config.mjs",
    "Dockerfile",
    "docker-compose.yml",
    "wrangler.jsonc",
    ".env.example",
  ].filter((rel) => fs.existsSync(path.join(ROOT, rel)));

  const prismaFiles = ["prisma/schema.prisma", "prisma/seed.ts"].filter(
    (rel) => fs.existsSync(path.join(ROOT, rel))
  );

  const scriptFiles = walkFiles(path.join(ROOT, "scripts"), (rel) =>
    /\.(ts|tsx|js|mjs|sh|json)$/.test(rel)
  );

  const srcFiles = walkFiles(path.join(ROOT, "src"), (rel) =>
    /\.(ts|tsx|js|jsx|mjs|css|json)$/.test(rel)
  );

  const candidatePaths = Array.from(
    new Set([...rootFiles, ...prismaFiles, ...scriptFiles, ...srcFiles])
  )
    .filter((rel) => !isExcludedFromRepoShare(rel))
    .sort((a, b) => a.localeCompare(b));

  const files: Array<{
    path: string;
    size: number;
    lines: number;
    content: string;
  }> = [];

  for (const rel of candidatePaths) {
    const abs = path.join(ROOT, rel);
    try {
      const stat = fs.statSync(abs);
      if (!stat.isFile() || stat.size > 512 * 1024) continue;
      const content = fs.readFileSync(abs, "utf8");
      if (content.includes("\u0000")) continue;
      files.push({
        path: rel,
        size: Buffer.byteLength(content, "utf8"),
        lines: content.split(/\r?\n/).length,
        content,
      });
    } catch {
      // Skip unreadable file
    }
  }

  const readmePath = path.join(ROOT, "README.md");
  const readme = fs.existsSync(readmePath)
    ? fs.readFileSync(readmePath, "utf8")
    : "";

  const payload = {
    version: 1,
    repoName: "Samanvay",
    ownerLogin: "parag-suthar94-dev",
    readme,
    files,
  };

  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(payload), "utf8"), {
    level: 9,
  });
  fs.mkdirSync(path.dirname(REPO_SHARE_SNAPSHOT_FILE), { recursive: true });
  fs.writeFileSync(REPO_SHARE_SNAPSHOT_FILE, gz);
  console.log(
    `Updated ${path.relative(ROOT, REPO_SHARE_SNAPSHOT_FILE)} (${files.length} shared read-only files, ${gz.byteLength} bytes gz)`
  );
}

function main() {
  const models = parsePrismaModels();
  const pages = parsePageRoutes();
  const apis = parseApiRoutes();
  const libs = parseModules(path.join(ROOT, "src", "lib"));
  const components = parseModules(path.join(ROOT, "src", "components"));
  const scripts = readPackageScripts();

  const out: string[] = [
    "# Samanvay — Live Codebase & Knowledge Index (Auto-Generated)",
    "",
    "> **Auto-maintained by `scripts/update-knowledge-base.ts`** (triggered automatically via `.githooks/pre-commit` and `npm run github:sync`, or manually via `npm run kb:update`).",
    "> Deterministic snapshot of the current repository structure — safe for AI assistants and developers to rely on before making edits.",
    "",
    "---",
    "",
    "## 1. Quick Commands (`package.json`)",
    "",
    "| Command | Purpose |",
    "|---|---|",
  ];

  for (const [name, cmd] of Object.entries(scripts)) {
    out.push(`| \`npm run ${name}\` | \`${cmd}\` |`);
  }

  out.push(
    "",
    "---",
    "",
    `## 2. Prisma Data Models (${models.length} Total in \`prisma/schema.prisma\`)`,
    "",
    "| Model | Field Count | Key Columns / Relations |",
    "|---|---:|---|"
  );

  for (const m of models) {
    const preview =
      m.fields.slice(0, 8).join(", ") +
      (m.fields.length > 8 ? `, … (+${m.fields.length - 8} more)` : "");
    out.push(`| \`${m.name}\` | ${m.fields.length} | ${preview} |`);
  }

  out.push(
    "",
    "---",
    "",
    `## 3. App Router Pages (${pages.length} Routes)`,
    "",
    "| Route | File |",
    "|---|---|"
  );
  for (const p of pages) {
    out.push(`| \`${p.route}\` | \`${p.file}\` |`);
  }

  out.push(
    "",
    "---",
    "",
    `## 4. API Endpoints (${apis.length} Route Handlers)`,
    "",
    "| Endpoint | HTTP Methods | File |",
    "|---|---|---|"
  );
  for (const a of apis) {
    out.push(`| \`${a.endpoint}\` | ${a.methods.join(", ")} | \`${a.file}\` |`);
  }

  out.push(
    "",
    "---",
    "",
    `## 5. Core Domain & Utility Libraries (${libs.length} Files in \`src/lib/\`)`,
    "",
    "| File | Lines | Key Exports |",
    "|---|---:|---|"
  );
  for (const lib of libs) {
    out.push(
      `| \`${lib.file}\` | ${lib.lines} | ${
        lib.exportsList.map((e) => `\`${e}\``).join(", ") || "—"
      } |`
    );
  }

  out.push(
    "",
    "---",
    "",
    `## 6. UI Components (${components.length} Files in \`src/components/\`)`,
    "",
    "| Component File | Lines | Primary Exports |",
    "|---|---:|---|"
  );
  for (const comp of components) {
    out.push(
      `| \`${comp.file}\` | ${comp.lines} | ${
        comp.exportsList.map((e) => `\`${e}\``).join(", ") || "—"
      } |`
    );
  }

  out.push("");
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, out.join("\n"), "utf8");
  console.log(
    `Updated ${path.relative(ROOT, OUT_FILE)} (${models.length} models, ${pages.length} pages, ${apis.length} API routes, ${libs.length} libs, ${components.length} components)`
  );
  buildRepoShareSnapshot();
}

main();

import crypto from "crypto";
import fs from "fs";
import path from "path";
import zlib from "zlib";

export const DEFAULT_REPO_SHARE_SEED = "samanvay-share-v1";
export const REPO_SHARE_SNAPSHOT_RELATIVE_PATH =
  "prisma/repo-share-snapshot.json.gz";

export interface RepoShareFileEntry {
  path: string;
  size: number;
  lines: number;
  content: string;
}

export interface RepoShareBundle {
  version: number;
  repoName: string;
  ownerLogin: string;
  readme: string;
  files: RepoShareFileEntry[];
}

const ALLOWED_SCREENSHOT_NAME_RE = /^(0[1-9]|10)-[a-z0-9-]+\.png$/;

const globalForRepoShare = globalThis as unknown as {
  __samanvayRepoShareCache?: {
    filePath: string;
    mtimeMs: number;
    size: number;
    bundle: RepoShareBundle;
  };
};

function getShareSecret(): string {
  return (
    process.env.JWT_SECRET ||
    "stock-attendance-super-secret-jwt-key-change-in-production-2026"
  );
}

export function computeRepoShareKey(seed?: string): string {
  const effectiveSeed = (seed || "").trim() || DEFAULT_REPO_SHARE_SEED;
  return crypto
    .createHmac("sha256", getShareSecret())
    .update(`samanvay-repo-share:${effectiveSeed}`)
    .digest("base64url")
    .slice(0, 32);
}

export function verifyRepoShareKey(
  providedKey: string,
  seed?: string
): boolean {
  const candidate = (providedKey || "").trim();
  if (!candidate) return false;
  const expected = computeRepoShareKey(seed);
  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function loadRepoShareBundle(): RepoShareBundle {
  const rootDir = process.cwd();
  const snapshotPath = path.join(rootDir, REPO_SHARE_SNAPSHOT_RELATIVE_PATH);

  try {
    if (fs.existsSync(snapshotPath)) {
      const stat = fs.statSync(snapshotPath);
      const cached = globalForRepoShare.__samanvayRepoShareCache;
      if (
        cached &&
        cached.filePath === snapshotPath &&
        cached.mtimeMs === stat.mtimeMs &&
        cached.size === stat.size
      ) {
        return cached.bundle;
      }

      const compressed = fs.readFileSync(snapshotPath);
      const jsonText = zlib.gunzipSync(compressed).toString("utf8");
      const parsed = JSON.parse(jsonText) as Partial<RepoShareBundle>;
      if (parsed && typeof parsed.readme === "string") {
        const bundle: RepoShareBundle = {
          version: Number(parsed.version || 1),
          repoName: String(parsed.repoName || "Samanvay"),
          ownerLogin: String(parsed.ownerLogin || "parag-suthar94-dev"),
          readme: parsed.readme,
          files: Array.isArray(parsed.files) ? parsed.files : [],
        };
        globalForRepoShare.__samanvayRepoShareCache = {
          filePath: snapshotPath,
          mtimeMs: stat.mtimeMs,
          size: stat.size,
          bundle,
        };
        return bundle;
      }
    }
  } catch (err) {
    console.warn("Could not read bundled repo-share snapshot:", err);
  }

  let readmeFallback =
    "# SAMANVAY — Unified Operations Portal\n\nLive multi-device demo: https://samanvay-delta.vercel.app\n";
  try {
    const readmePath = path.join(rootDir, "README.md");
    if (fs.existsSync(readmePath)) {
      readmeFallback = fs.readFileSync(readmePath, "utf8");
    }
  } catch {
    // Keep fallback string
  }

  return {
    version: 1,
    repoName: "Samanvay",
    ownerLogin: "parag-suthar94-dev",
    readme: readmeFallback,
    files: [],
  };
}

export function resolveAllowedScreenshotBuffer(name: string): Buffer | null {
  const cleanName = path.basename((name || "").trim());
  if (!cleanName || cleanName !== (name || "").trim()) return null;
  if (!ALLOWED_SCREENSHOT_NAME_RE.test(cleanName)) return null;

  const screenshotsDir = path.resolve(process.cwd(), "docs", "screenshots");
  const absPath = path.resolve(screenshotsDir, cleanName);
  if (!absPath.startsWith(screenshotsDir + path.sep)) return null;

  try {
    if (!fs.existsSync(absPath)) return null;
    return fs.readFileSync(absPath);
  } catch {
    return null;
  }
}

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

const SITE_SRC = path.join(ROOT_DIR, "site");
const SCREENSHOTS_SRC = path.join(ROOT_DIR, "docs", "screenshots");
const BRAND_SRC = path.join(ROOT_DIR, "public", "brand");

const OUT_DIR = path.join(ROOT_DIR, "_site");
const OUT_SCREENSHOTS = path.join(OUT_DIR, "screenshots");
const OUT_BRAND = path.join(OUT_DIR, "brand");

const ALLOWED_IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const BLOCKED_SCREENSHOTS = new Set(["11-demo-on-off-remote.png"]);

function assertDirExists(dirPath, label) {
  if (!fs.existsSync(dirPath) || !fs.statSync(dirPath).isDirectory()) {
    throw new Error(`Required ${label} directory not found: ${dirPath}`);
  }
}

function copyRecursive(srcDir, destDir, copiedList, filterFn = () => true) {
  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });

  for (const entry of entries) {
    if (entry.name === ".DS_Store") continue;
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);

    if (entry.isDirectory()) {
      copyRecursive(srcPath, destPath, copiedList, filterFn);
    } else if (entry.isFile()) {
      if (!filterFn(entry.name, srcPath)) continue;
      fs.copyFileSync(srcPath, destPath);
      copiedList.push(path.relative(OUT_DIR, destPath));
    }
  }
}

function collectAllFiles(dirPath, results = []) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      collectAllFiles(fullPath, results);
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results;
}

function main() {
  assertDirExists(SITE_SRC, "site");
  assertDirExists(SCREENSHOTS_SRC, "docs/screenshots");
  assertDirExists(BRAND_SRC, "public/brand");

  // Clean and recreate _site/
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // 1. Copy site/ -> _site/ (never copy .md files)
  const siteFiles = [];
  copyRecursive(SITE_SRC, OUT_DIR, siteFiles, (name) => {
    return path.extname(name).toLowerCase() !== ".md";
  });

  // 2. Copy allowed PNG/JPG/WEBP images from docs/screenshots/ -> _site/screenshots/
  fs.mkdirSync(OUT_SCREENSHOTS, { recursive: true });
  const screenshotFiles = [];
  const skippedScreenshots = [];
  for (const entry of fs.readdirSync(SCREENSHOTS_SRC, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const lowerName = entry.name.toLowerCase();
    const ext = path.extname(lowerName);

    if (BLOCKED_SCREENSHOTS.has(lowerName) || !ALLOWED_IMAGE_EXTS.has(ext)) {
      skippedScreenshots.push(entry.name);
      continue;
    }

    const destPath = path.join(OUT_SCREENSHOTS, entry.name);
    fs.copyFileSync(path.join(SCREENSHOTS_SRC, entry.name), destPath);
    screenshotFiles.push(path.relative(OUT_DIR, destPath));
  }
  screenshotFiles.sort();

  // 3. Copy public/brand/ -> _site/brand/
  const brandFiles = [];
  copyRecursive(BRAND_SRC, OUT_BRAND, brandFiles, (name) => {
    return path.extname(name).toLowerCase() !== ".md";
  });
  brandFiles.sort();

  // 4. Assertions
  const indexHtml = path.join(OUT_DIR, "index.html");
  if (!fs.existsSync(indexHtml)) {
    throw new Error("Assertion failed: _site/index.html is missing.");
  }

  const brandIcon = path.join(OUT_BRAND, "samanvay-icon.png");
  if (!fs.existsSync(brandIcon)) {
    throw new Error("Assertion failed: _site/brand/samanvay-icon.png is missing.");
  }

  const pngScreenshots = screenshotFiles.filter((f) => f.toLowerCase().endsWith(".png"));
  if (pngScreenshots.length < 15) {
    throw new Error(
      `Assertion failed: expected at least 15 PNGs in _site/screenshots/, found ${pngScreenshots.length}.`
    );
  }

  const allOutputFiles = collectAllFiles(OUT_DIR);
  const leakedMarkdown = allOutputFiles.filter((f) => f.toLowerCase().endsWith(".md"));
  if (leakedMarkdown.length > 0) {
    throw new Error(
      `Assertion failed: found .md file(s) in _site/: ${leakedMarkdown.map((f) => path.relative(OUT_DIR, f)).join(", ")}`
    );
  }

  // 5. Print summary
  console.log("GitHub Pages bundle built at _site/");
  console.log(`  site/        : ${siteFiles.length} file(s) (${siteFiles.sort().join(", ")})`);
  console.log(`  brand/       : ${brandFiles.length} file(s)`);
  console.log(`  screenshots/ : ${screenshotFiles.length} image(s) (${pngScreenshots.length} PNGs)`);
  if (skippedScreenshots.length > 0) {
    console.log(`  skipped      : ${skippedScreenshots.join(", ")}`);
  }
  console.log(`  total        : ${allOutputFiles.length} file(s), 0 .md files`);
}

try {
  main();
} catch (err) {
  console.error(`[build-pages-site] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}

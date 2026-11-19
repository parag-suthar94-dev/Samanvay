import fs from "fs/promises";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { ensureBootstrapped } from "@/lib/prisma";
import { getActiveOrganizationContext } from "@/lib/organization-store";
import { resolveOrganizationFavicon } from "@/lib/payslip-config";

const MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function parseDataUrl(
  raw: string
): { mime: string; bytes: Uint8Array } | null {
  const commaIdx = raw.indexOf(",");
  if (commaIdx === -1) return null;
  const header = raw.slice(5, commaIdx);
  const payload = raw.slice(commaIdx + 1);
  const parts = header.split(";").filter(Boolean);
  const mime =
    parts[0] && parts[0].includes("/") ? parts[0] : "image/png";
  const isBase64 = parts.some((p) => p.toLowerCase() === "base64");
  try {
    const buf = isBase64
      ? Buffer.from(payload, "base64")
      : Buffer.from(decodeURIComponent(payload), "utf8");
    return { mime, bytes: new Uint8Array(buf) };
  } catch {
    return null;
  }
}

async function readDefaultBrandIcon(): Promise<{
  mime: string;
  bytes: Uint8Array;
} | null> {
  try {
    const fallbackPath = path.join(
      process.cwd(),
      "public",
      "brand",
      "samanvay-icon.png"
    );
    const data = await fs.readFile(fallbackPath);
    return { mime: "image/png", bytes: new Uint8Array(data) };
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const explicitOrgId = req.nextUrl.searchParams.get("org");
  const orgCtx = await getActiveOrganizationContext({ explicitOrgId });
  const iconSrc = resolveOrganizationFavicon(orgCtx.activeOrganization);

  if (iconSrc.startsWith("data:")) {
    const parsed = parseDataUrl(iconSrc);
    if (parsed) {
      return new NextResponse(Buffer.from(parsed.bytes), {
        status: 200,
        headers: {
          "Content-Type": parsed.mime,
          "Cache-Control": "no-store, must-revalidate",
        },
      });
    }
  }

  if (iconSrc.startsWith("http://") || iconSrc.startsWith("https://")) {
    return NextResponse.redirect(iconSrc);
  }

  if (iconSrc.startsWith("/")) {
    const publicRoot = path.resolve(process.cwd(), "public");
    const rel = iconSrc.replace(/^\/+/, "").split("?")[0];
    const targetPath = path.resolve(publicRoot, rel);
    if (targetPath.startsWith(publicRoot + path.sep)) {
      try {
        const data = await fs.readFile(targetPath);
        const ext = path.extname(targetPath).toLowerCase();
        return new NextResponse(Buffer.from(data), {
          status: 200,
          headers: {
            "Content-Type": MIME_BY_EXT[ext] || "image/png",
            "Cache-Control": "no-store, must-revalidate",
          },
        });
      } catch {
        // Fall back to official Samanvay icon
      }
    }
  }

  const fallback = await readDefaultBrandIcon();
  if (fallback) {
    return new NextResponse(Buffer.from(fallback.bytes), {
      status: 200,
      headers: {
        "Content-Type": fallback.mime,
        "Cache-Control": "no-store, must-revalidate",
      },
    });
  }

  return NextResponse.json({ error: "Favicon not found" }, { status: 404 });
}

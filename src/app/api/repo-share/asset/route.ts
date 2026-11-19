import { NextRequest, NextResponse } from "next/server";
import { ensureBootstrapped } from "@/lib/prisma";
import { getDemoControlState } from "@/lib/demo-control";
import {
  resolveAllowedScreenshotBuffer,
  verifyRepoShareKey,
} from "@/lib/repo-share";

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const state = await getDemoControlState();
  const key = req.nextUrl.searchParams.get("key") || "";

  if (!verifyRepoShareKey(key, state.repoShareSeed)) {
    return NextResponse.json(
      { error: "Invalid share link key.", code: "INVALID_KEY" },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!state.repoShareEnabled) {
    return NextResponse.json(
      { error: "Repository share link is paused.", code: "LINK_PAUSED" },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  const name = req.nextUrl.searchParams.get("name") || "";
  const buffer = resolveAllowedScreenshotBuffer(name);
  if (!buffer) {
    return NextResponse.json(
      { error: "Screenshot asset not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, max-age=300",
    },
  });
}

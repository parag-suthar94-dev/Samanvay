import { NextRequest, NextResponse } from "next/server";
import { ensureBootstrapped } from "@/lib/prisma";
import {
  getDemoControlState,
  getPrimaryGithubOwner,
} from "@/lib/demo-control";
import { loadRepoShareBundle, verifyRepoShareKey } from "@/lib/repo-share";

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const state = await getDemoControlState();
  const key = req.nextUrl.searchParams.get("key") || "";

  if (!verifyRepoShareKey(key, state.repoShareSeed)) {
    return NextResponse.json(
      {
        error:
          "Private repository — a valid share link from the repository owner is required.",
        code: "INVALID_KEY",
      },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!state.repoShareEnabled) {
    return NextResponse.json(
      {
        error:
          "Repository link access is currently paused by the repository owner.",
        code: "LINK_PAUSED",
      },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  const bundle = loadRepoShareBundle();
  const requestedFile = req.nextUrl.searchParams.get("file");

  if (requestedFile !== null) {
    if (!state.repoShareIncludeCode) {
      return NextResponse.json(
        {
          error:
            "Source code browsing is disabled for this share link. Only README showcase is enabled.",
          code: "CODE_DISABLED",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    const match = bundle.files.find((entry) => entry.path === requestedFile);
    if (!match) {
      return NextResponse.json(
        { error: "File not found in shared repository." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { ok: true, file: match },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      repoName: bundle.repoName,
      ownerLogin: getPrimaryGithubOwner(),
      description:
        "Samanvay — Unified Multi-Organization ERP, HRMS, Attendance, Payroll, Loans, Stock & Invoicing Portal",
      liveDemoUrl: "https://samanvay-delta.vercel.app",
      includeCode: state.repoShareIncludeCode,
      readme: bundle.readme,
      files: state.repoShareIncludeCode
        ? bundle.files.map(({ path, size, lines }) => ({
            path,
            size,
            lines,
          }))
        : [],
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

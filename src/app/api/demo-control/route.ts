import { NextRequest, NextResponse } from "next/server";
import { ensureBootstrapped } from "@/lib/prisma";
import {
  getDemoControlState,
  getDemoOwnerSession,
  getGithubOAuthConfig,
  getPrimaryGithubOwner,
  updateDemoControlState,
  verifyDemoControlAccess,
} from "@/lib/demo-control";
import { computeRepoShareKey } from "@/lib/repo-share";

export async function GET() {
  await ensureBootstrapped();
  const owner = await getDemoOwnerSession();
  const basePayload = {
    isOwnerAuthenticated: Boolean(owner),
    owner,
    expectedOwnerLogin: getPrimaryGithubOwner(),
    githubOAuthConfigured: getGithubOAuthConfig().configured,
  };

  if (!owner) {
    return NextResponse.json(basePayload, {
      headers: { "Cache-Control": "no-store" },
    });
  }

  const state = await getDemoControlState();
  return NextResponse.json(
    {
      ...state,
      ...basePayload,
      repoShareKey: computeRepoShareKey(state.repoShareSeed),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  await ensureBootstrapped();
  try {
    const auth = await verifyDemoControlAccess();
    if (!auth.authorized || !auth.owner) {
      return NextResponse.json(
        {
          error: `Unauthorized. Only GitHub repository owner (@${getPrimaryGithubOwner()}) can control Demo ON/OFF.`,
        },
        { status: 401 }
      );
    }

    const body = (await req.json()) as {
      enabled?: boolean;
      pausedMessage?: string;
      repoShareEnabled?: boolean;
      repoShareIncludeCode?: boolean;
      rotateRepoShareKey?: boolean;
    };

    const updated = await updateDemoControlState({
      enabled:
        typeof body.enabled === "boolean" ? body.enabled : undefined,
      pausedMessage:
        body.pausedMessage !== undefined
          ? String(body.pausedMessage)
          : undefined,
      repoShareEnabled:
        typeof body.repoShareEnabled === "boolean"
          ? body.repoShareEnabled
          : undefined,
      repoShareIncludeCode:
        typeof body.repoShareIncludeCode === "boolean"
          ? body.repoShareIncludeCode
          : undefined,
      rotateRepoShareKey: Boolean(body.rotateRepoShareKey),
      updatedBy: auth.actorName,
    });

    return NextResponse.json({
      ok: true,
      state: updated,
      repoShareKey: computeRepoShareKey(updated.repoShareSeed),
      isOwnerAuthenticated: true,
      owner: auth.owner,
    });
  } catch (err) {
    console.error("Demo control error:", err);
    return NextResponse.json(
      { error: "Failed to update Demo Control state." },
      { status: 500 }
    );
  }
}

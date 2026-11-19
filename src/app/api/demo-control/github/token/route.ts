import { NextRequest, NextResponse } from "next/server";
import {
  DEMO_OWNER_COOKIE,
  signDemoOwnerToken,
  verifyGithubAccessTokenWithApi,
} from "@/lib/demo-control";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { token?: string };
    const rawToken = String(body.token || "").trim();

    const verified = await verifyGithubAccessTokenWithApi(rawToken);
    if (!verified.ok) {
      return NextResponse.json(
        { error: verified.error },
        { status: verified.status }
      );
    }

    const ownerJwt = await signDemoOwnerToken(verified.owner);
    const res = NextResponse.json({
      ok: true,
      owner: verified.owner,
    });
    res.cookies.set(DEMO_OWNER_COOKIE, ownerJwt, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
    return res;
  } catch {
    return NextResponse.json(
      { error: "Failed to verify GitHub token." },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(DEMO_OWNER_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}

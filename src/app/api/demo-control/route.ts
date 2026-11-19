import { NextRequest, NextResponse } from "next/server";
import { ensureBootstrapped } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { isSystemAdminRole } from "@/lib/rbac";
import {
  finalizeUserLoginSession,
  setAuthSessionCookie,
} from "@/lib/auth-emails";
import {
  getDemoControlState,
  updateDemoControlState,
  verifyDemoControlAccess,
} from "@/lib/demo-control";

export async function GET() {
  await ensureBootstrapped();
  const [state, session] = await Promise.all([
    getDemoControlState(),
    getSessionUser().catch(() => null),
  ]);
  const isAdminSession = Boolean(session && isSystemAdminRole(session.role));

  return NextResponse.json({
    ...state,
    isAdminSession,
  });
}

export async function POST(req: NextRequest) {
  await ensureBootstrapped();
  try {
    const body = await req.json();
    const auth = await verifyDemoControlAccess({
      pin: body.pin,
      email: body.email,
      password: body.password,
    });

    if (!auth.authorized) {
      return NextResponse.json(
        {
          error:
            "Unauthorized. Sign in as Admin or enter valid Admin credentials / Demo PIN.",
        },
        { status: 401 }
      );
    }

    if (
      body.newPin !== undefined &&
      !body.clearPin &&
      String(body.newPin).trim().length > 0 &&
      String(body.newPin).trim().length < 4
    ) {
      return NextResponse.json(
        { error: "Quick Demo PIN must be at least 4 characters." },
        { status: 400 }
      );
    }

    const updated = await updateDemoControlState({
      enabled:
        typeof body.enabled === "boolean" ? body.enabled : undefined,
      pausedMessage:
        body.pausedMessage !== undefined ? String(body.pausedMessage) : undefined,
      newPin: body.newPin !== undefined ? String(body.newPin) : undefined,
      clearPin: Boolean(body.clearPin),
      updatedBy: auth.actorName,
    });

    const res = NextResponse.json({
      ok: true,
      state: updated,
      isAdminSession: Boolean(auth.adminUserId),
    });

    // If Admin unlocked directly with email + password, also set session cookie
    if (body.email && body.password && auth.adminUserId) {
      const session = await finalizeUserLoginSession(auth.adminUserId);
      setAuthSessionCookie(res, session.token);
    }

    return res;
  } catch (err) {
    console.error("Demo control error:", err);
    return NextResponse.json(
      { error: "Failed to update Demo Control state." },
      { status: 500 }
    );
  }
}

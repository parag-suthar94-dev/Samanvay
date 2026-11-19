import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { AUTH_COOKIE, signSessionToken } from "@/lib/auth";
import { getFirstAllowedHref, normalizeModuleAccess } from "@/lib/rbac";

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const token = req.nextUrl.searchParams.get("token") || "";
  if (!token) {
    return NextResponse.json(
      { valid: false, error: "Invitation token is missing." },
      { status: 400 }
    );
  }

  const [user, policy] = await Promise.all([
    prisma.user.findUnique({
      where: { inviteToken: token },
      include: {
        employee: {
          select: { empCode: true, department: true, designation: true },
        },
      },
    }),
    prisma.attendancePolicy.findUnique({ where: { id: "default" } }),
  ]);

  if (!user) {
    return NextResponse.json(
      {
        valid: false,
        error:
          "This invitation link is invalid or has already been used to set a password.",
      },
      { status: 404 }
    );
  }

  if (user.inviteExpiresAt && user.inviteExpiresAt.getTime() < Date.now()) {
    return NextResponse.json(
      {
        valid: false,
        error:
          "This invitation link has expired. Please ask HR or your Administrator to resend the invite.",
      },
      { status: 410 }
    );
  }

  return NextResponse.json({
    valid: true,
    user: {
      name: user.name,
      email: user.email,
      role: user.role,
      empCode: user.employee?.empCode || null,
      department: user.employee?.department || null,
      designation: user.employee?.designation || null,
    },
    organization: {
      brandName: policy?.brandName || "OpsPulse",
      companyName: policy?.companyName || "OpsPulse Enterprises Pvt. Ltd.",
      companyLogo: policy?.companyLogo || null,
    },
  });
}

export async function POST(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const body = await req.json();
    const token = String(body.token || "").trim();
    const password = String(body.password || "");
    const nameInput = body.name ? String(body.name).trim() : "";

    if (!token) {
      return NextResponse.json(
        { error: "Missing invitation token." },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: "Password must be at least 6 characters long." },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { inviteToken: token },
    });

    if (!user) {
      return NextResponse.json(
        { error: "Invalid or already accepted invitation link." },
        { status: 404 }
      );
    }

    if (user.inviteExpiresAt && user.inviteExpiresAt.getTime() < Date.now()) {
      return NextResponse.json(
        {
          error:
            "Invitation link has expired. Please contact your Administrator for a fresh invite.",
        },
        { status: 410 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        name: nameInput || user.name,
        passwordHash,
        status: "ACTIVE",
        inviteToken: null,
        inviteExpiresAt: null,
        lastLoginAt: new Date(),
      },
    });

    const rolePerm = await prisma.rolePermission.findUnique({
      where: { roleName: updated.role },
    });
    const moduleAccess = normalizeModuleAccess(
      rolePerm?.moduleAccessJson,
      updated.role
    );
    const redirectTo = getFirstAllowedHref(moduleAccess, updated.role);

    const sessionUser = {
      id: updated.id,
      name: updated.name,
      email: updated.email,
      role: updated.role,
      employeeId: updated.employeeId ?? null,
    };

    const jwt = await signSessionToken(sessionUser);
    const res = NextResponse.json({
      ok: true,
      user: sessionUser,
      redirectTo,
    });
    res.cookies.set(AUTH_COOKIE, jwt, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    console.error("Accept invite error:", err);
    return NextResponse.json(
      { error: "Failed to activate account." },
      { status: 500 }
    );
  }
}

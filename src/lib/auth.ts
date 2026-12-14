import crypto from "crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";

export const AUTH_COOKIE = "stock_att_session";
export const OAUTH_STATE_COOKIE = "stock_att_oauth_state";

function getSecretKey() {
  const secret =
    process.env.JWT_SECRET ||
    "stock-attendance-super-secret-jwt-key-change-in-production-2026";
  return new TextEncoder().encode(secret);
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: string;
  employeeId?: string | null;
}

export async function signSessionToken(user: SessionUser): Promise<string> {
  return await new SignJWT({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    employeeId: user.employeeId ?? null,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getSecretKey());
}

export async function verifySessionToken(
  token: string
): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (!payload.id || !payload.email) return null;
    return {
      id: String(payload.id),
      name: String(payload.name || "User"),
      email: String(payload.email),
      role: String(payload.role || "EMPLOYEE"),
      employeeId: payload.employeeId ? String(payload.employeeId) : null,
    };
  } catch {
    return null;
  }
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const cookieToken = cookieStore.get(AUTH_COOKIE)?.value;
  if (cookieToken) {
    const cookieUser = await verifySessionToken(cookieToken);
    if (cookieUser) return cookieUser;
  }

  try {
    const headerStore = await headers();
    const authHeader = headerStore.get("authorization") || "";
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const bearerToken = bearerMatch?.[1]?.trim();
    if (bearerToken) {
      return await verifySessionToken(bearerToken);
    }
  } catch {
    // headers() unavailable outside a request context
  }

  return null;
}

export function computePasswordFingerprint(passwordHash: string): string {
  return crypto
    .createHash("sha256")
    .update(passwordHash || "")
    .digest("hex")
    .slice(0, 16);
}

export async function signEmailVerificationToken(payload: {
  userId: string;
  email: string;
  nonce: string;
}): Promise<string> {
  return await new SignJWT({
    purpose: "VERIFY_SIGNUP_EMAIL",
    userId: payload.userId,
    email: payload.email.trim().toLowerCase(),
    nonce: payload.nonce,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("24h")
    .sign(getSecretKey());
}

export async function verifyEmailVerificationToken(
  token: string
): Promise<{ userId: string; email: string; nonce: string } | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (payload.purpose !== "VERIFY_SIGNUP_EMAIL") return null;
    if (!payload.userId || !payload.email || !payload.nonce) return null;
    return {
      userId: String(payload.userId),
      email: String(payload.email).trim().toLowerCase(),
      nonce: String(payload.nonce),
    };
  } catch {
    return null;
  }
}

export async function signPasswordResetToken(payload: {
  userId: string;
  email: string;
  pwdFingerprint: string;
}): Promise<string> {
  return await new SignJWT({
    purpose: "PASSWORD_RESET",
    userId: payload.userId,
    email: payload.email.trim().toLowerCase(),
    pwdFingerprint: payload.pwdFingerprint,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(getSecretKey());
}

export async function verifyPasswordResetToken(
  token: string
): Promise<{ userId: string; email: string; pwdFingerprint: string } | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (payload.purpose !== "PASSWORD_RESET") return null;
    if (!payload.userId || !payload.email || payload.pwdFingerprint === undefined)
      return null;
    return {
      userId: String(payload.userId),
      email: String(payload.email).trim().toLowerCase(),
      pwdFingerprint: String(payload.pwdFingerprint),
    };
  } catch {
    return null;
  }
}

export async function signOAuthStateToken(
  mode: "login" | "signup"
): Promise<string> {
  return await new SignJWT({
    purpose: "GOOGLE_OAUTH_STATE",
    mode,
    nonce: crypto.randomBytes(12).toString("hex"),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(getSecretKey());
}

export async function verifyOAuthStateToken(
  token: string
): Promise<{ mode: "login" | "signup" } | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (payload.purpose !== "GOOGLE_OAUTH_STATE") return null;
    const mode = payload.mode === "signup" ? "signup" : "login";
    return { mode };
  } catch {
    return null;
  }
}

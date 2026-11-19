import crypto from "crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { DEFAULT_REPO_SHARE_SEED } from "@/lib/repo-share";

const DEMO_CONTROL_MODULE = "SYSTEM";
const DEMO_CONTROL_CATEGORY = "DEMO_ACCESS_CONTROL";
const DEMO_CONTROL_TITLE = "Live Demo Access Control";
const CACHE_TTL_MS = 2000;

export const DEMO_OWNER_COOKIE = "samanvay_demo_owner";
export const DEMO_OWNER_OAUTH_STATE_COOKIE = "samanvay_demo_gh_state";
const DEFAULT_GITHUB_OWNER_LOGIN = "parag-suthar94-dev";

export const DEFAULT_DEMO_PAUSED_MESSAGE =
  "This live demo is currently paused by the owner. Please check back when demo access is turned ON.";

export interface DemoControlState {
  enabled: boolean;
  pausedMessage: string;
  repoShareEnabled: boolean;
  repoShareIncludeCode: boolean;
  repoShareSeed: string;
  updatedBy: string;
  updatedAt: string;
}

export interface DemoOwnerSession {
  githubLogin: string;
  githubId: string;
  name: string;
  avatarUrl: string | null;
}

interface StoredDemoControlMeta {
  enabled?: boolean;
  pausedMessage?: string;
  repoShareEnabled?: boolean;
  repoShareIncludeCode?: boolean;
  repoShareSeed?: string;
  updatedBy?: string;
  updatedAt?: string;
}

const globalForDemoControl = globalThis as unknown as {
  __opspulseDemoControlCache?: {
    expiresAt: number;
    state: DemoControlState;
  };
};

function getJwtSecretKey() {
  const secret =
    process.env.JWT_SECRET ||
    "stock-attendance-super-secret-jwt-key-change-in-production-2026";
  return new TextEncoder().encode(secret);
}

export function getAllowedGithubOwners(): string[] {
  const raw =
    process.env.DEMO_OWNER_GITHUB_LOGIN || DEFAULT_GITHUB_OWNER_LOGIN;
  const list = raw
    .split(",")
    .map((s) => s.trim().replace(/^@/, "").toLowerCase())
    .filter(Boolean);
  return list.length > 0 ? list : [DEFAULT_GITHUB_OWNER_LOGIN];
}

export function getPrimaryGithubOwner(): string {
  const raw =
    process.env.DEMO_OWNER_GITHUB_LOGIN || DEFAULT_GITHUB_OWNER_LOGIN;
  const first = raw
    .split(",")
    .map((s) => s.trim().replace(/^@/, ""))
    .find(Boolean);
  return first || DEFAULT_GITHUB_OWNER_LOGIN;
}

export function getGithubOAuthConfig(): {
  configured: boolean;
  clientId: string;
  clientSecret: string;
} {
  const clientId = (
    process.env.GITHUB_OAUTH_CLIENT_ID ||
    process.env.GITHUB_CLIENT_ID ||
    ""
  ).trim();
  const clientSecret = (
    process.env.GITHUB_OAUTH_CLIENT_SECRET ||
    process.env.GITHUB_CLIENT_SECRET ||
    ""
  ).trim();
  return {
    configured: Boolean(clientId && clientSecret),
    clientId,
    clientSecret,
  };
}

export function clearDemoControlCache() {
  globalForDemoControl.__opspulseDemoControlCache = undefined;
}

function parseMeta(raw?: string | null): StoredDemoControlMeta {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as StoredDemoControlMeta)
      : {};
  } catch {
    return {};
  }
}

async function loadRawDemoRecord(): Promise<{
  recordId: string | null;
  state: DemoControlState;
}> {
  const rec = await prisma.hrRecord.findFirst({
    where: {
      module: DEMO_CONTROL_MODULE,
      category: DEMO_CONTROL_CATEGORY,
    },
    orderBy: { createdAt: "asc" },
  });

  if (!rec) {
    const defaultState: DemoControlState = {
      enabled: true,
      pausedMessage: DEFAULT_DEMO_PAUSED_MESSAGE,
      repoShareEnabled: true,
      repoShareIncludeCode: true,
      repoShareSeed: DEFAULT_REPO_SHARE_SEED,
      updatedBy: `@${getPrimaryGithubOwner()}`,
      updatedAt: new Date(0).toISOString(),
    };
    return { recordId: null, state: defaultState };
  }

  const meta = parseMeta(rec.metaJson);
  const enabled =
    typeof meta.enabled === "boolean"
      ? meta.enabled
      : rec.status !== "PAUSED";
  const repoShareEnabled =
    typeof meta.repoShareEnabled === "boolean" ? meta.repoShareEnabled : true;
  const repoShareIncludeCode =
    typeof meta.repoShareIncludeCode === "boolean"
      ? meta.repoShareIncludeCode
      : true;
  const repoShareSeed =
    String(meta.repoShareSeed || "").trim() || DEFAULT_REPO_SHARE_SEED;
  const state: DemoControlState = {
    enabled,
    pausedMessage:
      String(meta.pausedMessage || "").trim() || DEFAULT_DEMO_PAUSED_MESSAGE,
    repoShareEnabled,
    repoShareIncludeCode,
    repoShareSeed,
    updatedBy: String(meta.updatedBy || `@${getPrimaryGithubOwner()}`),
    updatedAt:
      String(meta.updatedAt || "") || rec.updatedAt.toISOString(),
  };
  return { recordId: rec.id, state };
}

export async function getDemoControlState(): Promise<DemoControlState> {
  const cached = globalForDemoControl.__opspulseDemoControlCache;
  if (cached && cached.expiresAt > Date.now()) {
    return cached.state;
  }

  try {
    const loaded = await loadRawDemoRecord();
    globalForDemoControl.__opspulseDemoControlCache = {
      expiresAt: Date.now() + CACHE_TTL_MS,
      state: loaded.state,
    };
    return loaded.state;
  } catch {
    return {
      enabled: true,
      pausedMessage: DEFAULT_DEMO_PAUSED_MESSAGE,
      repoShareEnabled: true,
      repoShareIncludeCode: true,
      repoShareSeed: DEFAULT_REPO_SHARE_SEED,
      updatedBy: "Fallback",
      updatedAt: new Date().toISOString(),
    };
  }
}

export async function signDemoOwnerToken(
  owner: DemoOwnerSession
): Promise<string> {
  return await new SignJWT({
    purpose: "DEMO_REPO_OWNER",
    githubLogin: owner.githubLogin,
    githubId: owner.githubId,
    name: owner.name,
    avatarUrl: owner.avatarUrl ?? null,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(getJwtSecretKey());
}

export async function verifyDemoOwnerToken(
  token: string
): Promise<DemoOwnerSession | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecretKey());
    if (payload.purpose !== "DEMO_REPO_OWNER") return null;
    const githubLogin = String(payload.githubLogin || "").trim();
    if (!githubLogin) return null;
    const allowed = getAllowedGithubOwners();
    if (!allowed.includes(githubLogin.toLowerCase())) {
      return null;
    }
    return {
      githubLogin,
      githubId: String(payload.githubId || ""),
      name: String(payload.name || githubLogin),
      avatarUrl: payload.avatarUrl ? String(payload.avatarUrl) : null,
    };
  } catch {
    return null;
  }
}

export async function signGithubOAuthState(): Promise<string> {
  return await new SignJWT({
    purpose: "GITHUB_DEMO_OWNER_OAUTH",
    nonce: crypto.randomBytes(12).toString("hex"),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(getJwtSecretKey());
}

export async function verifyGithubOAuthState(token: string): Promise<boolean> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecretKey());
    return payload.purpose === "GITHUB_DEMO_OWNER_OAUTH";
  } catch {
    return false;
  }
}

export async function getDemoOwnerSession(): Promise<DemoOwnerSession | null> {
  try {
    const cookieStore = await cookies();
    const raw = cookieStore.get(DEMO_OWNER_COOKIE)?.value;
    if (!raw) return null;
    return await verifyDemoOwnerToken(raw);
  } catch {
    return null;
  }
}

export async function isDemoRepoOwnerRequest(): Promise<boolean> {
  const owner = await getDemoOwnerSession();
  return Boolean(owner);
}

export async function verifyGithubAccessTokenWithApi(
  accessToken: string
): Promise<
  | { ok: true; owner: DemoOwnerSession }
  | { ok: false; error: string; status: number }
> {
  const cleanToken = accessToken.trim();
  if (!cleanToken) {
    return {
      ok: false,
      error: "GitHub access token is required.",
      status: 400,
    };
  }

  try {
    const userRes = await fetch("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${cleanToken}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "Samanvay-Operations-Portal",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      cache: "no-store",
    });

    if (!userRes.ok) {
      return {
        ok: false,
        error:
          userRes.status === 401
            ? "Invalid or expired GitHub token. Please check your token and try again."
            : `GitHub verification failed (HTTP ${userRes.status}).`,
        status: 401,
      };
    }

    const profile = (await userRes.json()) as {
      id?: number | string;
      login?: string;
      name?: string;
      avatar_url?: string;
    };

    const login = String(profile.login || "").trim();
    if (!login) {
      return {
        ok: false,
        error: "Could not read GitHub username from verified account.",
        status: 401,
      };
    }

    const allowed = getAllowedGithubOwners();
    if (!allowed.includes(login.toLowerCase())) {
      return {
        ok: false,
        error: `Access denied: signed in as "@${login}", but Demo Control is restricted exclusively to GitHub repository owner "@${getPrimaryGithubOwner()}".`,
        status: 403,
      };
    }

    return {
      ok: true,
      owner: {
        githubLogin: login,
        githubId: String(profile.id || ""),
        name: String(profile.name || login),
        avatarUrl: profile.avatar_url ? String(profile.avatar_url) : null,
      },
    };
  } catch {
    return {
      ok: false,
      error: "Unable to reach GitHub API to verify owner identity.",
      status: 502,
    };
  }
}

export async function verifyDemoControlAccess(): Promise<{
  authorized: boolean;
  actorName: string;
  owner: DemoOwnerSession | null;
}> {
  const owner = await getDemoOwnerSession();
  if (owner) {
    return {
      authorized: true,
      actorName: `@${owner.githubLogin}`,
      owner,
    };
  }
  return { authorized: false, actorName: "", owner: null };
}

export async function updateDemoControlState(params: {
  enabled?: boolean;
  pausedMessage?: string;
  repoShareEnabled?: boolean;
  repoShareIncludeCode?: boolean;
  rotateRepoShareKey?: boolean;
  updatedBy: string;
}): Promise<DemoControlState> {
  const existing = await prisma.hrRecord.findFirst({
    where: {
      module: DEMO_CONTROL_MODULE,
      category: DEMO_CONTROL_CATEGORY,
    },
    orderBy: { createdAt: "asc" },
  });

  const existingMeta = parseMeta(existing?.metaJson);
  const nextEnabled =
    typeof params.enabled === "boolean"
      ? params.enabled
      : typeof existingMeta.enabled === "boolean"
      ? existingMeta.enabled
      : true;

  const nextPausedMessage =
    params.pausedMessage !== undefined
      ? String(params.pausedMessage).trim() || DEFAULT_DEMO_PAUSED_MESSAGE
      : String(existingMeta.pausedMessage || "").trim() ||
        DEFAULT_DEMO_PAUSED_MESSAGE;

  const nextRepoShareEnabled =
    typeof params.repoShareEnabled === "boolean"
      ? params.repoShareEnabled
      : typeof existingMeta.repoShareEnabled === "boolean"
      ? existingMeta.repoShareEnabled
      : true;

  const nextRepoShareIncludeCode =
    typeof params.repoShareIncludeCode === "boolean"
      ? params.repoShareIncludeCode
      : typeof existingMeta.repoShareIncludeCode === "boolean"
      ? existingMeta.repoShareIncludeCode
      : true;

  const nextRepoShareSeed = params.rotateRepoShareKey
    ? crypto.randomBytes(12).toString("hex")
    : String(existingMeta.repoShareSeed || "").trim() || DEFAULT_REPO_SHARE_SEED;

  const nowIso = new Date().toISOString();
  const nextMeta: StoredDemoControlMeta = {
    enabled: nextEnabled,
    pausedMessage: nextPausedMessage,
    repoShareEnabled: nextRepoShareEnabled,
    repoShareIncludeCode: nextRepoShareIncludeCode,
    repoShareSeed: nextRepoShareSeed,
    updatedBy: params.updatedBy || `@${getPrimaryGithubOwner()}`,
    updatedAt: nowIso,
  };

  if (existing) {
    await prisma.hrRecord.update({
      where: { id: existing.id },
      data: {
        status: nextEnabled ? "ACTIVE" : "PAUSED",
        subtitle: nextEnabled ? "Demo Live" : "Demo Paused",
        metaJson: JSON.stringify(nextMeta),
      },
    });
  } else {
    await prisma.hrRecord.create({
      data: {
        module: DEMO_CONTROL_MODULE,
        category: DEMO_CONTROL_CATEGORY,
        title: DEMO_CONTROL_TITLE,
        subtitle: nextEnabled ? "Demo Live" : "Demo Paused",
        status: nextEnabled ? "ACTIVE" : "PAUSED",
        metaJson: JSON.stringify(nextMeta),
      },
    });
  }

  clearDemoControlCache();
  return getDemoControlState();
}

import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { isSystemAdminRole } from "@/lib/rbac";

const DEMO_CONTROL_MODULE = "SYSTEM";
const DEMO_CONTROL_CATEGORY = "DEMO_ACCESS_CONTROL";
const DEMO_CONTROL_TITLE = "Live Demo Access Control";
const CACHE_TTL_MS = 2000;

export const DEFAULT_DEMO_PAUSED_MESSAGE =
  "This live demo is currently paused by the administrator. Please check back when demo access is turned ON.";

export interface DemoControlState {
  enabled: boolean;
  pausedMessage: string;
  hasCustomPin: boolean;
  updatedBy: string;
  updatedAt: string;
}

interface StoredDemoControlMeta {
  enabled?: boolean;
  pausedMessage?: string;
  pinHash?: string | null;
  updatedBy?: string;
  updatedAt?: string;
}

const globalForDemoControl = globalThis as unknown as {
  __opspulseDemoControlCache?: {
    expiresAt: number;
    state: DemoControlState;
    pinHash: string | null;
  };
};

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
  pinHash: string | null;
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
      hasCustomPin: Boolean(process.env.DEMO_CONTROL_PIN?.trim()),
      updatedBy: "System Default",
      updatedAt: new Date(0).toISOString(),
    };
    return { recordId: null, state: defaultState, pinHash: null };
  }

  const meta = parseMeta(rec.metaJson);
  const pinHash = typeof meta.pinHash === "string" && meta.pinHash ? meta.pinHash : null;
  const enabled =
    typeof meta.enabled === "boolean"
      ? meta.enabled
      : rec.status !== "PAUSED";
  const state: DemoControlState = {
    enabled,
    pausedMessage:
      String(meta.pausedMessage || "").trim() || DEFAULT_DEMO_PAUSED_MESSAGE,
    hasCustomPin: Boolean(pinHash || process.env.DEMO_CONTROL_PIN?.trim()),
    updatedBy: String(meta.updatedBy || "Administrator"),
    updatedAt:
      String(meta.updatedAt || "") || rec.updatedAt.toISOString(),
  };
  return { recordId: rec.id, state, pinHash };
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
      pinHash: loaded.pinHash,
    };
    return loaded.state;
  } catch {
    return {
      enabled: true,
      pausedMessage: DEFAULT_DEMO_PAUSED_MESSAGE,
      hasCustomPin: Boolean(process.env.DEMO_CONTROL_PIN?.trim()),
      updatedBy: "Fallback",
      updatedAt: new Date().toISOString(),
    };
  }
}

export async function verifyDemoControlAccess(input: {
  pin?: string;
  email?: string;
  password?: string;
}): Promise<{
  authorized: boolean;
  actorName: string;
  adminUserId?: string;
}> {
  // 1. Existing logged-in ADMIN session
  const session = await getSessionUser();
  if (session && isSystemAdminRole(session.role)) {
    return {
      authorized: true,
      actorName: session.name || session.email,
      adminUserId: session.id,
    };
  }

  // 2. PIN check (env var DEMO_CONTROL_PIN or stored bcrypt pinHash)
  const cleanPin = String(input.pin || "").trim();
  if (cleanPin) {
    const envPin = (process.env.DEMO_CONTROL_PIN || "").trim();
    if (envPin && cleanPin === envPin) {
      return { authorized: true, actorName: "Quick PIN Unlock" };
    }
    const { pinHash } = await loadRawDemoRecord();
    if (pinHash && (await bcrypt.compare(cleanPin, pinHash))) {
      return { authorized: true, actorName: "Quick PIN Unlock" };
    }
  }

  // 3. Admin Email + Password check
  const cleanEmail = String(input.email || "").trim().toLowerCase();
  const cleanPass = String(input.password || "");
  if (cleanEmail && cleanPass) {
    const user = await prisma.user.findUnique({ where: { email: cleanEmail } });
    if (
      user &&
      user.status === "ACTIVE" &&
      isSystemAdminRole(user.role) &&
      user.passwordHash &&
      (await bcrypt.compare(cleanPass, user.passwordHash))
    ) {
      return {
        authorized: true,
        actorName: user.name || user.email,
        adminUserId: user.id,
      };
    }
  }

  return { authorized: false, actorName: "" };
}

export async function updateDemoControlState(params: {
  enabled?: boolean;
  pausedMessage?: string;
  newPin?: string;
  clearPin?: boolean;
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

  let nextPinHash: string | null =
    typeof existingMeta.pinHash === "string" && existingMeta.pinHash
      ? existingMeta.pinHash
      : null;

  if (params.clearPin) {
    nextPinHash = null;
  } else if (params.newPin && params.newPin.trim().length >= 4) {
    nextPinHash = await bcrypt.hash(params.newPin.trim(), 10);
  }

  const nowIso = new Date().toISOString();
  const nextMeta: StoredDemoControlMeta = {
    enabled: nextEnabled,
    pausedMessage: nextPausedMessage,
    pinHash: nextPinHash,
    updatedBy: params.updatedBy || "Administrator",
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

import { NextRequest, NextResponse } from "next/server";
import { ensureBootstrapped, prisma } from "@/lib/prisma";
import { getAccessContext } from "@/lib/server-access";
import { canWriteOnRoute, getSubItemAccess } from "@/lib/rbac";
import {
  getBuiltInHolidayIconOption,
  getHolidayThemeByKey,
  type HolidayArtMode,
  type HolidayIconCategory,
} from "@/lib/holiday-icons";
import { loadCustomHolidayIconsFromDb } from "@/lib/holiday-icons-server";
import { slugify } from "@/lib/utils";

const VALID_CATEGORIES = new Set<HolidayIconCategory>([
  "INDIAN_FESTIVAL",
  "REGIONAL_HARVEST",
  "NATIONAL_CIVIC",
  "SPIRITUAL_FAITH",
  "GLOBAL_OTHER",
  "COMPANY_SPECIAL",
]);

const VALID_TYPES = new Set<"PUBLIC" | "FESTIVAL" | "COMPANY" | "OPTIONAL">([
  "PUBLIC",
  "FESTIVAL",
  "COMPANY",
  "OPTIONAL",
]);

async function resolveIconAccess() {
  const ctx = await getAccessContext();
  if (!ctx) {
    return { ctx: null, canManageIcons: false };
  }
  const pubHolAccess = getSubItemAccess(
    ctx.moduleAccess,
    "holidays",
    "public-holidays",
    ctx.role
  );
  const holCfgAccess = getSubItemAccess(
    ctx.moduleAccess,
    "holidays",
    "configuration",
    ctx.role
  );
  const attCfgAccess = getSubItemAccess(
    ctx.moduleAccess,
    "attendance",
    "configuration",
    ctx.role
  );
  const canManageIcons = Boolean(
    ctx.isFullAccess ||
      canWriteOnRoute(pubHolAccess) ||
      canWriteOnRoute(holCfgAccess) ||
      canWriteOnRoute(attCfgAccess)
  );
  return { ctx, canManageIcons };
}

export async function GET() {
  try {
    await ensureBootstrapped();
    const [{ canManageIcons }, icons] = await Promise.all([
      resolveIconAccess(),
      loadCustomHolidayIconsFromDb(),
    ]);
    return NextResponse.json({ icons, canManageIcons });
  } catch (err) {
    console.error("Load custom holiday icons error:", err);
    return NextResponse.json(
      { error: "Failed to load festive icons." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const { ctx, canManageIcons } = await resolveIconAccess();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!canManageIcons) {
      return NextResponse.json(
        { error: "You do not have permission to add or edit festive icons." },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawId =
      typeof body.id === "string" ? body.id.trim().toLowerCase() : "";
    const label = String(body.label || "").trim().slice(0, 80);
    if (!label) {
      return NextResponse.json(
        { error: "Festive icon title is required." },
        { status: 400 }
      );
    }

    let targetId = "";
    let isBuiltinOverride = false;
    const builtinBase = rawId ? getBuiltInHolidayIconOption(rawId) : undefined;

    if (rawId) {
      if (builtinBase) {
        targetId = builtinBase.id;
        isBuiltinOverride = true;
      } else if (/^custom-[a-z0-9][a-z0-9-_]{0,60}$/.test(rawId)) {
        targetId = rawId;
        isBuiltinOverride = false;
      } else {
        return NextResponse.json(
          { error: "Invalid festive icon ID." },
          { status: 400 }
        );
      }
    } else {
      const baseSlug = slugify(label).slice(0, 40) || "festive";
      let candidate = `custom-${baseSlug}`;
      const existing = await prisma.holidayCustomIcon.findUnique({
        where: { id: candidate },
        select: { id: true },
      });
      if (existing) {
        candidate = `custom-${baseSlug.slice(0, 32)}-${Date.now()
          .toString(36)
          .slice(-4)}`;
      }
      targetId = candidate;
      isBuiltinOverride = false;
    }

    const rawCategory = String(
      body.category || builtinBase?.category || "INDIAN_FESTIVAL"
    )
      .trim()
      .toUpperCase();
    const category = VALID_CATEGORIES.has(rawCategory as HolidayIconCategory)
      ? rawCategory
      : "INDIAN_FESTIVAL";

    const rawType = String(
      body.defaultType || builtinBase?.defaultType || "FESTIVAL"
    )
      .trim()
      .toUpperCase();
    const defaultType = VALID_TYPES.has(
      rawType as "PUBLIC" | "FESTIVAL" | "COMPANY" | "OPTIONAL"
    )
      ? rawType
      : "FESTIVAL";

    const defaultSubtitle =
      String(
        body.defaultSubtitle ??
          builtinBase?.defaultSubtitle ??
          "Festive Celebration & Holiday"
      )
        .trim()
        .slice(0, 140) || "Festive Celebration & Holiday";

    const themeKey = getHolidayThemeByKey(
      typeof body.themeKey === "string"
        ? body.themeKey
        : builtinBase?.themeKey
    ).key;

    const rawArtMode = String(body.artMode || "svg")
      .trim()
      .toLowerCase();
    const artMode: HolidayArtMode =
      rawArtMode === "emoji" || rawArtMode === "image" ? rawArtMode : "svg";

    let artValue = String(body.artValue || "").trim();
    if (artMode === "svg") {
      const validSvg = getBuiltInHolidayIconOption(artValue);
      artValue =
        validSvg?.id ||
        (isBuiltinOverride ? targetId : "diwali");
    } else if (artMode === "emoji") {
      artValue = artValue.slice(0, 12) || "🪔";
    } else if (artMode === "image") {
      if (!artValue.startsWith("data:image/")) {
        return NextResponse.json(
          { error: "Uploaded icon must be a valid PNG, JPG, WebP, or SVG image." },
          { status: 400 }
        );
      }
      if (artValue.length > 300_000) {
        return NextResponse.json(
          { error: "Uploaded icon image is too large. Please use a smaller image." },
          { status: 400 }
        );
      }
    }

    const rawKeywords: unknown[] = Array.isArray(body.keywords)
      ? body.keywords
      : [];
    const keywords = Array.from(
      new Set(
        [
          label.toLowerCase(),
          ...rawKeywords.map((k) => String(k || "").trim().toLowerCase()),
        ].filter(Boolean)
      )
    );

    await prisma.holidayCustomIcon.upsert({
      where: { id: targetId },
      update: {
        label,
        category,
        defaultType,
        defaultSubtitle,
        keywordsJson: JSON.stringify(keywords),
        themeKey,
        artMode,
        artValue,
        isBuiltinOverride,
        updatedBy: ctx.userName || ctx.userEmail || ctx.role,
      },
      create: {
        id: targetId,
        label,
        category,
        defaultType,
        defaultSubtitle,
        keywordsJson: JSON.stringify(keywords),
        themeKey,
        artMode,
        artValue,
        isBuiltinOverride,
        updatedBy: ctx.userName || ctx.userEmail || ctx.role,
      },
    });

    const icons = await loadCustomHolidayIconsFromDb();
    const saved = icons.find((i) => i.id === targetId) || null;
    return NextResponse.json(
      { icon: saved, icons },
      { status: rawId ? 200 : 201 }
    );
  } catch (err) {
    console.error("Save custom holiday icon error:", err);
    return NextResponse.json(
      { error: "Failed to save festive icon." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const { ctx, canManageIcons } = await resolveIconAccess();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!canManageIcons) {
      return NextResponse.json(
        { error: "You do not have permission to delete or reset festive icons." },
        { status: 403 }
      );
    }

    const id = String(req.nextUrl.searchParams.get("id") || "")
      .trim()
      .toLowerCase();
    if (!id) {
      return NextResponse.json(
        { error: "Festive icon ID is required." },
        { status: 400 }
      );
    }

    await prisma.holidayCustomIcon.deleteMany({
      where: { id },
    });

    const icons = await loadCustomHolidayIconsFromDb();
    return NextResponse.json({ icons });
  } catch (err) {
    console.error("Delete custom holiday icon error:", err);
    return NextResponse.json(
      { error: "Failed to reset/delete festive icon." },
      { status: 500 }
    );
  }
}

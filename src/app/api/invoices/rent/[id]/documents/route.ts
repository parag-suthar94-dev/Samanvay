import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalizePaidBy, round2, type RentDocCategory } from "@/lib/rent-payroll";
import {
  isOrgScopedMatch,
  resolveRentRouteContext,
  serializeRentDocumentMeta,
} from "@/lib/rent-server";

const ALLOWED_CATEGORIES = new Set<RentDocCategory>([
  "PHOTO",
  "AGREEMENT",
  "POLICE_VERIFICATION",
  "OTHER",
  "MAINTENANCE_SLIP",
  "ELECTRICITY_BILL",
  "MUNICIPAL_TAX_BILL",
]);

function inferMimeType(fileName: string, mimeType: string): string {
  const cleanMime = String(mimeType || "").trim().toLowerCase();
  if (cleanMime && cleanMime !== "application/octet-stream") return cleanMime;
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  return cleanMime || "application/octet-stream";
}

function isAllowedRentMime(mimeType: string, category: RentDocCategory): boolean {
  const lower = mimeType.toLowerCase();
  if (category === "PHOTO") {
    return lower.startsWith("image/");
  }
  return lower.startsWith("image/") || lower === "application/pdf";
}

function resolveDefaultPaidBy(
  category: RentDocCategory,
  property: {
    maintenancePaidBy: string;
    electricityPaidBy: string;
    municipalTaxPaidBy: string;
  }
) {
  if (category === "MAINTENANCE_SLIP") {
    return normalizePaidBy(property.maintenancePaidBy, "ORGANIZATION");
  }
  if (category === "ELECTRICITY_BILL") {
    return normalizePaidBy(property.electricityPaidBy, "ORGANIZATION");
  }
  if (category === "MUNICIPAL_TAX_BILL") {
    return normalizePaidBy(property.municipalTaxPaidBy, "OWNER");
  }
  return "ORGANIZATION";
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const resolved = await resolveRentRouteContext(req, {
      section: "invoices",
      requireWrite: true,
    });
    if ("errorResponse" in resolved) return resolved.errorResponse;

    const { id: propertyId } = await context.params;
    const property = await prisma.rentProperty.findUnique({
      where: { id: propertyId },
    });
    if (!property || !isOrgScopedMatch(property.organizationId, resolved.activeOrg)) {
      return NextResponse.json({ error: "Rent record not found." }, { status: 404 });
    }

    const contentType = req.headers.get("content-type") || "";
    const uploadedEntries: Array<{
      title: string;
      fileName: string;
      mimeType: string;
      fileSize: number;
      fileData: string;
      billingMonth: string;
      billAmount: number;
      paidBy: string;
      notes: string;
    }> = [];

    let rawCategory = "";
    let defaultTitle = "";
    let defaultBillingMonth = "";
    let defaultBillAmount = 0;
    let defaultPaidBy = "";
    let defaultNotes = "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      rawCategory = String(formData.get("category") || "").toUpperCase();
      defaultTitle = String(formData.get("title") || "").trim();
      defaultBillingMonth = String(formData.get("billingMonth") || "").trim();
      defaultBillAmount = round2(Math.max(0, Number(formData.get("billAmount") || 0)));
      defaultPaidBy = String(formData.get("paidBy") || "").trim();
      defaultNotes = String(formData.get("notes") || "").trim();

      const fileItems = formData
        .getAll("files")
        .concat(formData.getAll("file"))
        .filter((f): f is File => f instanceof File && f.size > 0);

      for (const file of fileItems) {
        const bytes = Buffer.from(await file.arrayBuffer());
        const mimeType = inferMimeType(file.name, file.type);
        const base64 = bytes.toString("base64");
        uploadedEntries.push({
          title: defaultTitle || file.name.replace(/\.[^.]+$/, ""),
          fileName: file.name,
          mimeType,
          fileSize: bytes.length,
          fileData: `data:${mimeType};base64,${base64}`,
          billingMonth: defaultBillingMonth,
          billAmount: defaultBillAmount,
          paidBy: defaultPaidBy,
          notes: defaultNotes,
        });
      }
    } else {
      const body = await req.json();
      rawCategory = String(body.category || "").toUpperCase();
      defaultTitle = String(body.title || "").trim();
      defaultBillingMonth = String(body.billingMonth || "").trim();
      defaultBillAmount = round2(Math.max(0, Number(body.billAmount || 0)));
      defaultPaidBy = String(body.paidBy || "").trim();
      defaultNotes = String(body.notes || "").trim();

      const rawFiles = Array.isArray(body.files)
        ? body.files
        : body.fileData
        ? [body]
        : [];

      for (const item of rawFiles) {
        if (!item || typeof item !== "object") continue;
        const entry = item as Record<string, unknown>;
        const fileData = String(entry.fileData || "").trim();
        if (!fileData) continue;
        const fileName = String(entry.fileName || "document.bin").trim();
        const dataUrlMatch = fileData.match(/^data:([^;]+);base64,([\s\S]+)$/);
        const mimeType = inferMimeType(
          fileName,
          String(entry.mimeType || (dataUrlMatch ? dataUrlMatch[1] : ""))
        );
        const rawBase64 = dataUrlMatch ? dataUrlMatch[2] : fileData;
        const byteLen = Buffer.from(rawBase64, "base64").length;
        const normalizedDataUrl = dataUrlMatch
          ? fileData
          : `data:${mimeType};base64,${rawBase64}`;

        uploadedEntries.push({
          title:
            String(entry.title || "").trim() ||
            defaultTitle ||
            fileName.replace(/\.[^.]+$/, ""),
          fileName,
          mimeType,
          fileSize: byteLen,
          fileData: normalizedDataUrl,
          billingMonth: String(entry.billingMonth || defaultBillingMonth || "").trim(),
          billAmount: round2(
            Math.max(0, Number(entry.billAmount ?? defaultBillAmount ?? 0))
          ),
          paidBy: String(entry.paidBy || defaultPaidBy || "").trim(),
          notes: String(entry.notes || defaultNotes || "").trim(),
        });
      }
    }

    if (!ALLOWED_CATEGORIES.has(rawCategory as RentDocCategory)) {
      return NextResponse.json(
        { error: "Invalid document category." },
        { status: 400 }
      );
    }
    const category = rawCategory as RentDocCategory;

    if (!uploadedEntries.length) {
      return NextResponse.json(
        { error: "Please attach at least one image or PDF file." },
        { status: 400 }
      );
    }

    for (const item of uploadedEntries) {
      if (!isAllowedRentMime(item.mimeType, category)) {
        return NextResponse.json(
          {
            error:
              category === "PHOTO"
                ? `Property photo "${item.fileName}" must be an image (PNG, JPG, WebP, GIF).`
                : `File "${item.fileName}" must be an image or PDF document.`,
          },
          { status: 400 }
        );
      }
      if (item.fileSize > 12 * 1024 * 1024) {
        return NextResponse.json(
          { error: `File "${item.fileName}" exceeds 12 MB upload limit.` },
          { status: 400 }
        );
      }
    }

    const fallbackPaidBy = resolveDefaultPaidBy(category, property);
    const createdDocs = [];

    for (const entry of uploadedEntries) {
      const created = await prisma.rentDocument.create({
        data: {
          propertyId: property.id,
          organizationId: property.organizationId,
          category,
          title: entry.title || entry.fileName,
          billingMonth: entry.billingMonth,
          billAmount: entry.billAmount,
          paidBy: entry.paidBy
            ? normalizePaidBy(entry.paidBy, fallbackPaidBy)
            : fallbackPaidBy,
          fileName: entry.fileName,
          mimeType: entry.mimeType,
          fileSize: entry.fileSize,
          fileData: entry.fileData,
          notes: entry.notes,
          uploadedByName: resolved.ctx.userName || resolved.ctx.userEmail,
        },
      });
      createdDocs.push(serializeRentDocumentMeta(created));
    }

    return NextResponse.json({ documents: createdDocs }, { status: 201 });
  } catch (err) {
    console.error("Failed to upload rent documents:", err);
    return NextResponse.json(
      { error: "Failed to upload rent document(s)." },
      { status: 500 }
    );
  }
}

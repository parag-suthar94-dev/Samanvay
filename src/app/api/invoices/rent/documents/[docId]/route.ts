import { NextRequest, NextResponse } from "next/server";
import { ensurePdfFileName } from "@/lib/pdf-export";
import { prisma } from "@/lib/prisma";
import {
  dataUrlToBuffer,
  mergeRentDocumentsToPdfBuffer,
} from "@/lib/rent-pdf-merger";
import { isOrgScopedMatch, resolveRentRouteContext } from "@/lib/rent-server";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ docId: string }> }
) {
  const resolved = await resolveRentRouteContext(req, { section: "invoices" });
  if ("errorResponse" in resolved) return resolved.errorResponse;

  const { docId } = await context.params;
  const doc = await prisma.rentDocument.findUnique({
    where: { id: docId },
  });

  if (!doc || !isOrgScopedMatch(doc.organizationId, resolved.activeOrg)) {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }

  const format = (req.nextUrl.searchParams.get("format") || "").toLowerCase();
  const isInline = req.nextUrl.searchParams.get("inline") === "1";

  if (format === "pdf") {
    const { buffer } = await mergeRentDocumentsToPdfBuffer([doc]);
    const pdfName = ensurePdfFileName(doc.title || doc.fileName, "rent-document");
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${pdfName}"`,
        "Cache-Control": "private, no-store",
      },
    });
  }

  const { buffer, mimeType } = dataUrlToBuffer(doc.fileData);
  const resolvedMime = doc.mimeType || mimeType || "application/octet-stream";
  const safeName = (doc.fileName || "rent-document").replace(/"/g, "");

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": resolvedMime,
      "Content-Disposition": `${isInline ? "inline" : "attachment"}; filename="${safeName}"`,
      "Cache-Control": "private, max-age=60",
    },
  });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ docId: string }> }
) {
  try {
    const resolved = await resolveRentRouteContext(req, {
      section: "invoices",
      requireWrite: true,
    });
    if ("errorResponse" in resolved) return resolved.errorResponse;

    const { docId } = await context.params;
    const doc = await prisma.rentDocument.findUnique({ where: { id: docId } });
    if (!doc || !isOrgScopedMatch(doc.organizationId, resolved.activeOrg)) {
      return NextResponse.json({ error: "Document not found." }, { status: 404 });
    }

    await prisma.rentDocument.delete({ where: { id: docId } });
    return NextResponse.json({ deleted: true, id: docId });
  } catch (err) {
    console.error("Failed to delete rent document:", err);
    return NextResponse.json(
      { error: "Failed to delete rent document." },
      { status: 500 }
    );
  }
}

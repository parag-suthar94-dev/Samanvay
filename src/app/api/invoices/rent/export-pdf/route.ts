import { NextRequest, NextResponse } from "next/server";
import { ensurePdfFileName } from "@/lib/pdf-export";
import { prisma } from "@/lib/prisma";
import { getScopedRentWhere } from "@/lib/rent-payroll";
import { mergeRentDocumentsToPdfBuffer } from "@/lib/rent-pdf-merger";
import { resolveRentRouteContext } from "@/lib/rent-server";

export async function POST(req: NextRequest) {
  try {
    const resolved = await resolveRentRouteContext(req, { section: "invoices" });
    if ("errorResponse" in resolved) return resolved.errorResponse;

    const body = await req.json();
    const documentIds: string[] = Array.isArray(body.documentIds)
      ? Array.from(
          new Set<string>(
            body.documentIds
              .map((id: unknown) => String(id || "").trim())
              .filter((id: string): id is string => Boolean(id))
          )
        )
      : [];

    if (!documentIds.length) {
      return NextResponse.json(
        { error: "Select at least one document to export as PDF." },
        { status: 400 }
      );
    }

    const scopeWhere = getScopedRentWhere(resolved.activeOrg);
    const docs = await prisma.rentDocument.findMany({
      where: {
        id: { in: documentIds },
        ...scopeWhere,
      },
    });

    if (!docs.length) {
      return NextResponse.json(
        { error: "No matching documents found in this organization." },
        { status: 404 }
      );
    }

    const byId = new Map(docs.map((d) => [d.id, d]));
    const ordered = documentIds
      .map((id) => byId.get(id))
      .filter((d): d is (typeof docs)[number] => Boolean(d));

    const { buffer, pageCount } = await mergeRentDocumentsToPdfBuffer(ordered);
    const pdfName = ensurePdfFileName(
      String(body.fileName || "").trim() ||
        (ordered.length === 1 ? ordered[0].title || ordered[0].fileName : "rent-documents-bundle"),
      "rent-documents"
    );

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${pdfName}"`,
        "X-Merged-Document-Count": String(ordered.length),
        "X-Merged-Page-Count": String(pageCount),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("Failed to export rent PDF:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to merge selected documents into PDF.",
      },
      { status: 500 }
    );
  }
}

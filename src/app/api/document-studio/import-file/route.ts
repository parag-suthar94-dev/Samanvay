import { NextRequest, NextResponse } from "next/server";
import { ensureBootstrapped } from "@/lib/prisma";
import { getAccessContext } from "@/lib/server-access";
import { canWriteOnRoute, getSubItemAccess } from "@/lib/rbac";
import { importDocumentToHtmlBlocks } from "@/lib/document-file-importer";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const studioAcc = getSubItemAccess(
    ctx.moduleAccess,
    "documents",
    "document-studio",
    ctx.role
  );
  if (!ctx.isFullAccess && !canWriteOnRoute(studioAcc)) {
    return NextResponse.json(
      {
        error:
          "Only Admin, Manager, or roles with Document Studio Write access can import external PDF / Word files into letterhead.",
      },
      { status: 403 }
    );
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!file || typeof file === "string") {
      return NextResponse.json(
        { error: "Please attach a valid PDF, Word (.docx / .doc), RTF, HTML, or TXT file." },
        { status: 400 }
      );
    }

    const blob = file as File;
    if (blob.size > 15 * 1024 * 1024) {
      return NextResponse.json(
        { error: "File exceeds 15 MB limit. Please upload a smaller file." },
        { status: 400 }
      );
    }

    const arrayBuf = await blob.arrayBuffer();
    const buf = Buffer.from(arrayBuf);
    const imported = await importDocumentToHtmlBlocks(
      buf,
      blob.name || "Imported Document",
      blob.type || ""
    );

    return NextResponse.json({
      ok: true,
      title: imported.title,
      blocks: imported.blocks,
      format: imported.format,
    });
  } catch (err) {
    console.error("Import file into letterhead error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not extract formatted content from the uploaded file.",
      },
      { status: 500 }
    );
  }
}

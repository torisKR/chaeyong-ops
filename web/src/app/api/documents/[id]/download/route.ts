import { documentsCore, documentError } from "@/lib/documents-core.mjs";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await ctx.params,
      format = new URL(req.url).searchParams.get("format") || "pdf";
    const c = await documentsCore(),
      artifact = c.documentArtifact(c.documentDataRoot(), id, format);
    return new Response(artifact, {
      headers: {
        "Content-Type":
          format === "pdf"
            ? "application/pdf"
            : format === "html"
              ? "text/html; charset=utf-8"
              : "application/json",
        "Content-Disposition": `attachment; filename="document-${id}.${format === "record" ? "json" : format}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy":
          "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:",
      },
    });
  } catch (e) {
    return documentError(e);
  }
}

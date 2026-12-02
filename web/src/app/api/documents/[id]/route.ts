import { documentsCore, documentError } from "@/lib/documents-core.mjs";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    const c = await documentsCore();
    return new Response(
      c.documentArtifact(c.documentDataRoot(), (await ctx.params).id, "record"),
      {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (e) {
    return documentError(e);
  }
}

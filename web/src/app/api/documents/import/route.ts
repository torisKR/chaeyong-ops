import { documentsCore, documentError } from "@/lib/documents-core.mjs";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const c = await documentsCore();
    return Response.json(c.importDocumentCv(c.documentDataRoot()));
  } catch (e) {
    return documentError(e);
  }
}

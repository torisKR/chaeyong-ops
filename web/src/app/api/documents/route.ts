import {
  documentsCore,
  documentJson,
  documentError,
} from "@/lib/documents-core.mjs";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const c = await documentsCore(),
      root = c.documentDataRoot();
    return Response.json({
      profile: c.readDocumentProfile(root),
      images: c.listDocumentImages(root),
      documents: c.listDocuments(root),
      kinds: c.DOCUMENT_KINDS,
      templates: c.DOCUMENT_TEMPLATES,
      sources: c.documentSources(root),
    });
  } catch (e) {
    return documentError(e);
  }
}
export async function POST(req: Request) {
  try {
    const c = await documentsCore();
    return Response.json(
      await c.generateDocument(c.documentDataRoot(), await documentJson(req)),
    );
  } catch (e) {
    return documentError(e);
  }
}

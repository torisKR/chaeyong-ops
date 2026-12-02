import {
  documentsCore,
  documentJson,
  documentError,
} from "@/lib/documents-core.mjs";
export const runtime = "nodejs";
export async function POST(req: Request) {
  try {
    const c = await documentsCore();
    return Response.json(
      await c.previewDocument(c.documentDataRoot(), await documentJson(req)),
    );
  } catch (e) {
    return documentError(e);
  }
}

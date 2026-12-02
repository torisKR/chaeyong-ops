import {
  documentsCore,
  documentJson,
  documentError,
} from "@/lib/documents-core.mjs";
export const runtime = "nodejs";
export async function PUT(req: Request) {
  try {
    const body = await documentJson(req);
    if (
      !body ||
      Object.keys(body).some((k) => !["data", "revision"].includes(k))
    )
      throw Error("허용되지 않은 입력입니다.");
    const c = await documentsCore();
    return Response.json(
      await c.saveDocumentProfile(
        c.documentDataRoot(),
        body.data,
        body.revision,
      ),
    );
  } catch (e) {
    return documentError(e);
  }
}

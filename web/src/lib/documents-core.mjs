// Load the installed shared engine at runtime, independently of the user DATA_ROOT.
// Avoid bundling the engine's filesystem/browser dependencies into Next's output.
import path from "node:path";
import { pathToFileURL } from "node:url";
export async function documentsCore() {
  const moduleUrl = pathToFileURL(
    path.resolve(process.cwd(), "../documents-service.mjs"),
  ).href;
  return import(
    /* webpackIgnore: true */ /* turbopackIgnore: true */ moduleUrl
  );
}
export async function documentJson(request) {
  if (Number(request.headers.get("content-length") || 0) > 1048576)
    throw Error("입력은 1MB 이하여야 합니다.");
  const raw = await request.text();
  if (Buffer.byteLength(raw) > 1048576)
    throw Error("입력은 1MB 이하여야 합니다.");
  return JSON.parse(raw);
}
export function documentError(error) {
  return Response.json(
    {
      error:
        error instanceof Error ? error.message : "문서 작업이 실패했습니다.",
    },
    {
      status: /충돌/.test(error?.message) ? 409 : 400,
      headers: { "Cache-Control": "no-store" },
    },
  );
}

import path from "node:path";
import { pathToFileURL } from "node:url";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// The private-session and Origin checks in proxy.ts protect this mutation.
// Takes no commands, paths, provider IDs or agent prompts from the browser.
export async function POST(request: Request) {
  const body = await request.text();
  if (body.trim()) {
    try {
      const parsed = JSON.parse(body);
      if (
        !parsed ||
        Array.isArray(parsed) ||
        typeof parsed !== "object" ||
        Object.keys(parsed).length
      )
        throw Error();
    } catch {
      return Response.json(
        { error: "추가 실행 옵션은 허용되지 않습니다." },
        { status: 400 },
      );
    }
  }
  try {
    const moduleUrl = pathToFileURL(
      path.resolve(process.cwd(), "../lib/portal-refresh.mjs"),
    ).href;
    const { refreshPortalInbox } = await import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ moduleUrl
    );
    return Response.json(await refreshPortalInbox(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error ? error.message : "공고 수집에 실패했습니다.",
      },
      { status: 502 },
    );
  }
}

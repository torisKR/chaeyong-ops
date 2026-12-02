// Run against an already-built private local server on a fictional DATA_ROOT.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fictionalProfile } from "./fixtures/documents-fictional.mjs";
const origin = process.env.DOCUMENT_WEB_ORIGIN || "http://127.0.0.1:3147";
const log = fs.readFileSync(
  process.env.DOCUMENT_WEB_SERVER_LOG || "plan/offline-documents/server.log",
  "utf8",
);
const token = log.match(/\/_session\?token=([a-f0-9]{64})/)?.[1];
assert.ok(token, "private server session");
const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({
    viewport: { width: 1200, height: 900 },
    reducedMotion: "reduce",
  });
  let external = 0;
  await context.route("**/*", (route) => {
    if (new URL(route.request().url()).origin !== origin) {
      external++;
      return route.abort();
    }
    return route.continue();
  });
  const page = await context.newPage(),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  assert.equal(
    (await context.request.get(`${origin}/api/documents`)).status(),
    401,
  );
  assert.equal(
    (
      await context.request.get(
        `${origin}/api/documents/0123456789abcdef0123456789abcdef/download?format=pdf`,
      )
    ).status(),
    401,
  );
  await page.goto(`${origin}/_session?token=${token}`);
  const initial = await (
    await context.request.get(`${origin}/api/documents`)
  ).json();
  assert.equal(
    initial.profile.data.candidate.email,
    "fiction@example.invalid",
    "browser QA requires the fictional DATA_ROOT",
  );
  assert.equal(
    (
      await context.request.put(`${origin}/api/documents/profile`, {
        data: { data: fictionalProfile(), revision: initial.profile.revision },
      })
    ).status(),
    200,
  );
  await page.goto(`${origin}/documents`);
  await page.getByRole("button", { name: "미리보기 만들기" }).waitFor();
  await page
    .getByLabel("이름", { exact: true })
    .fill("가상 지원자 화면 검증 " + Date.now());
  await page
    .getByLabel("직접 입력하거나 원문과 대조한 내용입니다.", { exact: false })
    .check();
  let releaseSave;
  const saveGate = new Promise((resolve) => {
    releaseSave = resolve;
  });
  let received;
  const saveReceived = new Promise((resolve) => {
    received = resolve;
  });
  await page.route(
    "**/api/documents/profile",
    async (route) => {
      received();
      await saveGate;
      await route.continue();
    },
    { times: 1 },
  );
  await page.getByRole("button", { name: "확인한 기록 저장" }).click();
  await saveReceived;
  try {
    assert.equal(
      await page.getByLabel("이름", { exact: true }).isDisabled(),
      true,
      "editor disabled during an in-flight save",
    );
  } finally {
    releaseSave();
  }
  await page
    .getByRole("status")
    .filter({ hasText: "문서 기록을 저장했습니다." })
    .waitFor();
  await page.getByRole("button", { name: "미리보기 만들기" }).click();
  await page.getByTitle("문서 미리보기").waitFor();
  await page
    .getByRole("button", { name: "HTML·PDF 생성", exact: true })
    .click();
  await page
    .getByRole("status")
    .filter({ hasText: "HTML·PDF와 생성 기록을 저장했습니다." })
    .waitFor({ timeout: 60000 });
  const list = await (
    await context.request.get(`${origin}/api/documents`)
  ).json();
  assert.ok(list.documents.length >= 4);
  assert.ok(list.profile.revision);
  const id = list.documents[0].id;
  for (const format of ["pdf", "html", "record"]) {
    const r = await context.request.get(
      `${origin}/api/documents/${id}/download?format=${format}`,
    );
    assert.equal(r.status(), 200);
    assert.match(r.headers()["content-disposition"], /attachment/);
  }
  assert.equal(
    (
      await context.request.get(
        `${origin}/api/documents/${id}/download?format=../../cv.md`,
      )
    ).status(),
    400,
  );
  assert.equal(
    (
      await context.request.post(`${origin}/api/documents`, {
        data: {
          kind: "resume",
          html: "<script>bad</script>",
          path: "/tmp/out",
        },
      })
    ).status(),
    400,
  );
  const stale = await context.request.put(`${origin}/api/documents/profile`, {
    data: { data: list.profile.data, revision: "stale" },
  });
  assert.equal(stale.status(), 409);
  for (const kind of [
    "resume",
    "portfolio",
    "career-description",
    "employment-certificate-draft",
  ]) {
    await page
      .getByLabel("문서 종류", { exact: false })
      .first()
      .selectOption(kind);
    await page.getByRole("button", { name: "미리보기 만들기" }).click();
    await page.getByTitle("문서 미리보기").waitFor();
    if (kind === "employment-certificate-draft")
      await page.getByText("발급기관 검토용 초안", { exact: true }).waitFor();
  }
  await page
    .getByRole("group", { name: "프로젝트 1", exact: true })
    .getByRole("button", { name: "기록 삭제" })
    .click();
  await page
    .getByLabel("직접 입력하거나 원문과 대조한 내용입니다.", { exact: false })
    .check();
  const saveResponse = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/documents/profile") &&
      r.request().method() === "PUT",
  );
  await page.getByRole("button", { name: "확인한 기록 저장" }).click();
  assert.equal(
    (await saveResponse).status(),
    200,
    "deleting a linked project removes experience references",
  );
  await page
    .getByRole("status")
    .filter({ hasText: "문서 기록을 저장했습니다." })
    .waitFor();
  await page.screenshot({
    path: "plan/offline-documents/browser-desktop.png",
    fullPage: false,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    ),
    false,
  );
  await page.screenshot({
    path: "plan/offline-documents/browser-mobile.png",
    fullPage: false,
  });
  assert.deepEqual(errors, []);
  assert.equal(external, 0);
  console.log(
    "Private session, form editing/save, 4 previews, generation/downloads, stale-write conflict, input rejection, mobile bounds, reduced motion, no external browser requests: PASS",
  );
} finally {
  await browser.close();
}

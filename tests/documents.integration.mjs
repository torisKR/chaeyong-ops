// Real offline Chromium, fictional Korean data. Keeps artifacts for visual review.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { fictionalProfile } from "./fixtures/documents-fictional.mjs";
import {
  saveDocumentProfile,
  readDocumentProfile,
  generateDocument,
  listDocuments,
  documentArtifact,
  listDocumentImages,
} from "../documents-service.mjs";
import { auditAts, isPass } from "../verify-ats.mjs";
const root =
  process.env.DOCUMENT_TEST_ROOT ||
  fs.mkdtempSync(
    path.join(fs.realpathSync(os.tmpdir()), "chaeyong-documents-"),
  );
fs.mkdirSync(path.join(root, "config"), { recursive: true });
fs.mkdirSync(path.join(root, "data"), { recursive: true });
fs.writeFileSync(
  path.join(root, "cv.md"),
  "# 가상 지원자\n\n가상 프로젝트: 입력 검증과 검색 화면 설계 및 구현\n",
);
fs.writeFileSync(path.join(root, "data/applications.md"), "tracker sentinel");
fs.writeFileSync(path.join(root, "data/pdf-index.tsv"), "index sentinel");
fs.mkdirSync(path.join(root, "documents/images"), { recursive: true });
const imageBrowser = await chromium.launch({ headless: true });
try {
  const context = await imageBrowser.newContext({
    offline: true,
    viewport: { width: 800, height: 450 },
  });
  const page = await context.newPage();
  await page.setContent(
    '<meta charset="utf-8"><body style="font-family:sans-serif;background:#e8eef2;padding:60px"><h1>가상 프로젝트</h1><p>입력 검증과 검색 화면 구현 예시 · 가상 검증 자료</p></body>',
  );
  await page.screenshot({
    path: path.join(root, "documents/images/fictional-project.png"),
  });
} finally {
  await imageBrowser.close();
}
const data = fictionalProfile();
data.projects[0].images = [listDocumentImages(root)[0].id];
await saveDocumentProfile(root, data, readDocumentProfile(root).revision);
// No AI CLI in PATH, no provider keys or login configuration passed to child.
const env = {
  HOME: os.homedir(),
  PATH: "/nonexistent",
  CAREER_OPS_ROOT: root,
  CAREER_OPS_DATA_DIR: root,
};
if (process.env.PLAYWRIGHT_BROWSERS_PATH)
  env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH;
const cli = fileURLToPath(new URL("../documents.mjs", import.meta.url));
const kinds = [
  "resume",
  "portfolio",
  "career-description",
  "employment-certificate-draft",
];
for (const kind of kinds) {
  const receipt = JSON.parse(
    execFileSync(process.execPath, [cli, "generate", "--kind", kind], {
      env,
      encoding: "utf8",
      timeout: 60000,
    }),
  );
  assert.ok(receipt.pageCount >= 1);
  const pdf = path.join(root, "output/documents", receipt.id, "document.pdf");
  const extracted = execFileSync(
    process.env.PDFTOTEXT || "pdftotext",
    ["-layout", pdf, "-"],
    { encoding: "utf8" },
  );
  assert.match(extracted, /가상 지원자/);
  assert.doesNotMatch(extracted, /\uFFFD/);
  assert.ok(documentArtifact(root, receipt.id, "pdf").length > 5000);
  if (kind === "resume") {
    assert.equal(
      isPass(auditAts(documentArtifact(root, receipt.id, "html")), 90),
      true,
    );
    for (const label of ["소개", "경력", "프로젝트", "학력", "기술"])
      assert.ok(extracted.includes(label));
    assert.ok(extracted.indexOf("가상회사") < extracted.indexOf("가상대학교"));
  }
  if (kind === "employment-certificate-draft") {
    assert.match(extracted, /발급기관 검토용 초안/);
    assert.match(extracted, /2023-01/);
    assert.doesNotMatch(extracted, /2023-01-01/);
  }
  const bbox = execFileSync(
    process.env.PDFTOTEXT || "pdftotext",
    ["-bbox", pdf, "-"],
    { encoding: "utf8" },
  );
  for (const m of bbox.matchAll(
    /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)"/g,
  )) {
    assert.ok(+m[1] >= 45 && +m[3] < 550, "A4 horizontal margin");
    assert.ok(+m[2] >= 30 && +m[4] < 812, "A4 vertical margin");
  }
  console.log(
    `${kind}: ${receipt.pageCount} page(s), Korean text and A4 bounds verified`,
  );
}
assert.equal(listDocuments(root).length, 4);
assert.equal(
  fs.readFileSync(path.join(root, "data/applications.md"), "utf8"),
  "tracker sentinel",
);
assert.equal(
  fs.readFileSync(path.join(root, "data/pdf-index.tsv"), "utf8"),
  "index sentinel",
);
const long = fictionalProfile();
long.experiences[0].duties = Array.from(
  { length: 90 },
  (_, i) =>
    `검증항목${String(i).padStart(3, "0")} 사용자 입력 검증과 오류 처리 기준을 구현하고, 저장된 자료를 보존하는 동작을 확인했습니다. 문서가 여러 페이지로 나뉘어도 본문이 빠지지 않는지 확인하는 가상 자료입니다.`,
);
await saveDocumentProfile(root, long, readDocumentProfile(root).revision);
const receipt = await generateDocument(root, {
  kind: "career-description",
  template: "ko-compact",
});
assert.ok(receipt.pageCount > 2);
const longPdf = path.join(root, "output/documents", receipt.id, "document.pdf"),
  text = execFileSync(
    process.env.PDFTOTEXT || "pdftotext",
    ["-layout", longPdf, "-"],
    { encoding: "utf8" },
  );
for (let i = 0; i < 90; i++)
  assert.ok(
    text.includes(`검증항목${String(i).padStart(3, "0")}`),
    `paragraph ${i} retained`,
  );
console.log(
  `long career-description: ${receipt.pageCount} pages, all 90 paragraphs retained`,
);
console.log(`ARTIFACT_ROOT=${root}`);

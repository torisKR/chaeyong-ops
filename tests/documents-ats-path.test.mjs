import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { auditAts, isPass } from "../verify-ats.mjs";
import {
  isWorkspaceOutputPath,
  workspaceRelativeManifestPath,
} from "../generate-pdf.mjs";
function html(
  extra = "",
  font = "var(--body-font)",
  decl = "--body-font: 'Noto Sans KR', 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif;",
) {
  return `<!doctype html><meta charset="utf-8"><style>:root{${decl}}body{font-family:${font}}</style><h1>가상 지원자</h1><p>fiction@example.invalid · 010-0000-0000</p><h2>소개</h2><p>${"확인된 업무 경험을 바탕으로 입력 검증과 서비스 구현을 담당했습니다. ".repeat(20)}</p><h2>경력</h2><p>기능 구현</p><h2>프로젝트</h2><p>코드 검토</p><h2>학력</h2><p>가상대학교</p><h2>기술 스택</h2><p>JavaScript</p>${extra}`;
}
test("Korean headings, comments and CSS font variables do not cause false ATS failures", () => {
  const r = auditAts(
    html('<!-- <img src="fake.png"><table></table><h2>fake</h2> -->'),
  );
  assert.equal(isPass(r, 90), true);
  assert.deepEqual(r.issues, []);
});
test("ATS still detects short text, missing contacts, unsafe variable fonts and actual images", () => {
  assert.equal(
    isPass(auditAts("<h2>경력</h2><h2>학력</h2><h2>기술</h2>")),
    false,
  );
  assert.ok(
    auditAts(html('<img src="real.png">')).issues.some((i) =>
      /image/.test(i.message),
    ),
  );
  assert.ok(
    auditAts(html("", "var(--font)", "--font: Wingdings;")).issues.some((i) =>
      /Wingdings/i.test(i.message),
    ),
  );
  assert.ok(
    auditAts(html("", "var(--missing)")).issues.some((i) =>
      /font/i.test(i.message),
    ),
  );
});
test("PDF paths accept realpath aliases and reject outside or symlink escapes", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "document-path-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const real = path.join(dir, "real"),
    alias = path.join(dir, "alias"),
    outside = path.join(dir, "outside");
  fs.mkdirSync(real);
  fs.mkdirSync(outside);
  fs.symlinkSync(real, alias);
  fs.symlinkSync(outside, path.join(real, "escape"));
  assert.equal(
    isWorkspaceOutputPath(
      path.join(alias, "output/new.pdf"),
      fs.realpathSync(real),
    ),
    true,
  );
  assert.equal(
    workspaceRelativeManifestPath(
      path.join(alias, "output/new.pdf"),
      fs.realpathSync(real),
    ),
    "output/new.pdf",
  );
  assert.equal(
    isWorkspaceOutputPath(path.join(real, "escape/new.pdf"), alias),
    false,
  );
  assert.equal(
    isWorkspaceOutputPath(path.join(outside, "x.pdf"), alias),
    false,
  );
});

test("nested document data stays private while fictional upgrade fixtures remain addable", async () => {
  const { spawnSync } = await import("node:child_process");
  const repo = new URL("../", import.meta.url);
  const names = [
    "career-data/config/profile.yml",
    "career-data/output/documents/example/document.pdf",
    "career-data/documents/images/local.png",
    "career-data/config/.profile-test.tmp",
    "test-fixtures/upgrade/state-v1.18/config/profile.yml",
  ];
  const r = spawnSync("git", ["check-ignore", "--no-index", "--stdin"], {
    cwd: repo,
    input: names.join("\n") + "\n",
    encoding: "utf8",
  });
  assert.equal(r.status, 0);
  assert.deepEqual(r.stdout.trim().split("\n"), names.slice(0, 4));
});

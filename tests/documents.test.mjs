import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as yaml from "js-yaml";
const core = await import("../documents-service.mjs").catch(() => ({}));
export function fixture() {
  return {
    version: 1,
    candidate: {
      name: "가상 지원자",
      email: "fiction@example.invalid",
      phone: "010-0000-0000",
      location: "서울",
      summary: "확인된 경험을 바탕으로 사용자의 문제를 해결하는 개발자입니다.",
    },
    skills: ["JavaScript", "테스트"],
    experiences: [
      {
        id: "exp-1",
        company: "가상회사",
        role: "개발자",
        start: "2023-01",
        end: "2025-06",
        current: false,
        confirmed: true,
        duties: ["서비스 기능 구현과 코드 검토를 담당했습니다."],
        achievements: ["테스트 자동화를 구현했습니다."],
        projectIds: ["project-1"],
        issuer: {
          name: "가상회사 인사팀",
          address: "서울 가상주소",
          contact: "hr@example.invalid",
        },
      },
    ],
    projects: [
      {
        id: "project-1",
        name: "가상 프로젝트",
        problem: "반복적인 자료 입력이 필요했습니다.",
        role: "기능 설계 및 구현",
        implementation: ["입력 검증과 검색 기능을 구현했습니다."],
        results: ["반복 작업을 자동화했습니다."],
        skills: ["JavaScript"],
        links: ["https://example.invalid/project"],
        images: [],
        confirmed: true,
        evidence: { file: "cv.md", quote: "가상 프로젝트: 기능 설계 및 구현" },
      },
    ],
    education: [
      {
        id: "edu-1",
        school: "가상대학교",
        degree: "컴퓨터학 학사",
        start: "2019-03",
        end: "2023-02",
        confirmed: true,
      },
    ],
  };
}
function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "documents-test-"));
  fs.mkdirSync(path.join(root, "config"));
  fs.writeFileSync(
    path.join(root, "cv.md"),
    "# 가상 지원자\n가상 프로젝트: 기능 설계 및 구현",
  );
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}
test("document service is available without an AI dependency", () =>
  assert.equal(typeof core.generateDocument, "function"));
test("profile save preserves unrelated settings, backs up, detects stale edits and invalid dates", async (t) => {
  const root = setup(t);
  fs.writeFileSync(
    path.join(root, "config/profile.yml"),
    "target_roles:\n  primary: [기존 직무]\n",
  );
  const before = core.readDocumentProfile(root);
  await core.saveDocumentProfile(root, fixture(), before.revision);
  const after = core.readDocumentProfile(root);
  assert.deepEqual(
    yaml.load(fs.readFileSync(path.join(root, "config/profile.yml"), "utf8"))
      .target_roles.primary,
    ["기존 직무"],
  );
  assert.ok(
    fs.readdirSync(path.join(root, "config")).some((f) => f.includes(".bak-")),
  );
  await assert.rejects(
    core.saveDocumentProfile(root, fixture(), before.revision),
    /다른|충돌/,
  );
  const invalid = fixture();
  invalid.experiences[0].end = "2022-12";
  await assert.rejects(
    core.saveDocumentProfile(root, invalid, after.revision),
    /기간/,
  );
});
test("all document kinds validate selection, escape HTML and preserve month precision", async (t) => {
  const root = setup(t);
  await core.saveDocumentProfile(
    root,
    fixture(),
    core.readDocumentProfile(root).revision,
  );
  for (const kind of [
    "resume",
    "portfolio",
    "career-description",
    "employment-certificate-draft",
  ]) {
    const preview = await core.previewDocument(root, {
      kind,
      experienceIds: ["exp-1"],
      projectIds: ["project-1"],
      educationIds: ["edu-1"],
      template: "ko-standard",
      certificateFields: ["company", "period", "role"],
    });
    assert.match(preview.html, /가상 지원자/);
    if (kind !== "portfolio") assert.match(preview.html, /2023-01/);
    assert.doesNotMatch(preview.html, /2023-01-01/);
    if (kind === "employment-certificate-draft")
      assert.match(preview.html, /발급기관 검토용 초안/);
  }
  await assert.rejects(
    core.previewDocument(root, { kind: "resume", path: "/tmp/evil" }),
    /허용|옵션/,
  );
  await assert.rejects(
    core.previewDocument(root, { kind: "portfolio", projectIds: ["unknown"] }),
    /선택|기록/,
  );
  const x = fixture();
  x.candidate.summary = "<script>alert(1)</script>";
  await core.saveDocumentProfile(
    root,
    x,
    core.readDocumentProfile(root).revision,
  );
  assert.match(
    (
      await core.previewDocument(root, {
        kind: "resume",
        experienceIds: ["exp-1"],
      })
    ).html,
    /&lt;script&gt;/,
  );
});
test("generation commits only successful bundles and retries are idempotent", async (t) => {
  const root = setup(t);
  await core.saveDocumentProfile(
    root,
    fixture(),
    core.readDocumentProfile(root).revision,
  );
  const request = { kind: "resume", experienceIds: ["exp-1"] };
  await assert.rejects(
    core.generateDocument(root, request, {
      render: async () => {
        throw Error("render failed");
      },
    }),
    /render failed/,
  );
  assert.deepEqual(core.listDocuments(root), []);
  const renderer = async (html, file) => {
    fs.writeFileSync(file, "%PDF-1.4\nfixture");
    return { pageCount: 1 };
  };
  const [a, b] = await Promise.all([
    core.generateDocument(root, request, { render: renderer }),
    core.generateDocument(root, request, { render: renderer }),
  ]);
  assert.equal(a.id, b.id);
  assert.equal(core.listDocuments(root).length, 1);
  assert.ok(core.documentArtifact(root, a.id, "html").includes("가상 지원자"));
  assert.throws(
    () => core.documentArtifact(root, "../../etc/passwd", "pdf"),
    /문서/,
  );
  assert.throws(() => core.documentArtifact(root, a.id, "../../cv.md"), /형식/);
});
test("unconfirmed facts, evidence drift, current/end conflicts and symlink escapes fail closed", async (t) => {
  const root = setup(t);
  const f = fixture();
  f.projects[0].evidence.quote = "없는 저작 주장";
  await assert.rejects(
    core.saveDocumentProfile(root, f, core.readDocumentProfile(root).revision),
    /근거/,
  );
  f.projects = [];
  f.experiences[0].projectIds = [];
  f.experiences[0].current = true;
  await assert.rejects(
    core.saveDocumentProfile(root, f, core.readDocumentProfile(root).revision),
    /재직|종료/,
  );
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "documents-outside-"));
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  fs.symlinkSync(outside, path.join(root, "output"));
  await assert.rejects(core.generateDocument(root, { kind: "resume" }), /경로/);
  assert.deepEqual(fs.readdirSync(outside), []);
});
test("certificate includes only requested facts and blocks missing requested fields", async (t) => {
  const root = setup(t),
    d = fixture();
  d.experiences[0].role = "";
  await core.saveDocumentProfile(
    root,
    d,
    core.readDocumentProfile(root).revision,
  );
  const request = {
    kind: "employment-certificate-draft",
    experienceIds: ["exp-1"],
    certificateFields: ["company", "period"],
  };
  const preview = await core.previewDocument(root, request);
  assert.doesNotMatch(preview.html, /<dt>직무<\/dt>|010-0000|fiction@example/);
  await assert.rejects(
    core.previewDocument(root, {
      ...request,
      certificateFields: ["company", "period", "role"],
    }),
    /직무/,
  );
  d.experiences[0].role = "개발자";
  d.experiences[0].duties = [];
  await core.saveDocumentProfile(
    root,
    d,
    core.readDocumentProfile(root).revision,
  );
  await assert.rejects(
    core.previewDocument(root, {
      ...request,
      certificateFields: ["company", "period", "duties"],
    }),
    /담당 업무/,
  );
});
test("invalid YAML, unconfirmed selection, impossible days and artifact tampering surface errors", async (t) => {
  const root = setup(t);
  fs.writeFileSync(path.join(root, "config/profile.yml"), "candidate: [broken");
  assert.throws(() => core.readDocumentProfile(root));
  fs.unlinkSync(path.join(root, "config/profile.yml"));
  const d = fixture();
  d.experiences[0].confirmed = false;
  await core.saveDocumentProfile(
    root,
    d,
    core.readDocumentProfile(root).revision,
  );
  await assert.rejects(core.previewDocument(root, { kind: "resume" }), /확인/);
  d.experiences[0].start = "2024-02-30";
  await assert.rejects(
    core.saveDocumentProfile(root, d, core.readDocumentProfile(root).revision),
    /날짜/,
  );
});
test("current and parallel employment preserve entered dates and warn without inventing duration", async (t) => {
  const root = setup(t),
    d = fixture();
  d.experiences[0].current = true;
  d.experiences[0].end = "";
  d.experiences.push({
    ...d.experiences[0],
    id: "exp-2",
    company: "병행회사",
    start: "2024-01",
    end: "2024-12",
    current: false,
  });
  await core.saveDocumentProfile(
    root,
    d,
    core.readDocumentProfile(root).revision,
  );
  const p = await core.previewDocument(root, { kind: "career-description" });
  assert.equal(p.warnings.length, 1);
  assert.match(p.html, /2023-01 ~ 재직 중/);
  assert.match(p.html, /2024-01 ~ 2024-12/);
});
test("local images use server IDs and embedded content; unselected images cannot be injected as paths", async (t) => {
  const root = setup(t);
  fs.mkdirSync(path.join(root, "documents/images"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "documents/images/sample.png"),
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQ0AAAAASUVORK5CYII=",
      "base64",
    ),
  );
  const image = core.listDocumentImages(root)[0];
  const d = fixture();
  d.projects[0].images = [image.id];
  await core.saveDocumentProfile(
    root,
    d,
    core.readDocumentProfile(root).revision,
  );
  const p = await core.previewDocument(root, { kind: "portfolio" });
  assert.match(p.html, /data:image\/png;base64/);
  d.projects[0].images = ["../../outside"];
  await assert.rejects(
    core.saveDocumentProfile(root, d, core.readDocumentProfile(root).revision),
    /ID/,
  );
});
test("artifact modification fails verification and an unsuccessful rerun preserves prior bundles", async (t) => {
  const root = setup(t);
  await core.saveDocumentProfile(
    root,
    fixture(),
    core.readDocumentProfile(root).revision,
  );
  const request = { kind: "resume" };
  const r = await core.generateDocument(root, request, {
    render: async (_html, file) => {
      fs.writeFileSync(file, "%PDF-1.4\nfixture");
      return { pageCount: 1 };
    },
  });
  const pdf = path.join(root, "output/documents", r.id, "document.pdf");
  fs.appendFileSync(pdf, "tamper");
  assert.throws(() => core.documentArtifact(root, r.id, "pdf"), /다릅니다/);
  await assert.rejects(core.generateDocument(root, request), /다릅니다/);
  assert.equal(fs.readFileSync(pdf, "utf8"), "%PDF-1.4\nfixturetamper");
});
test("using a tool is not proof of authorship and current education is labeled as enrollment", async (t) => {
  const root = setup(t),
    d = fixture();
  fs.appendFileSync(path.join(root, "cv.md"), "\n기술: React\n");
  d.projects[0] = {
    ...d.projects[0],
    name: "React",
    role: "React 원저자 및 전체 프레임워크 개발",
    evidence: { file: "cv.md", quote: "React" },
  };
  await assert.rejects(
    core.saveDocumentProfile(root, d, core.readDocumentProfile(root).revision),
    /근거/,
  );
  const valid = fixture();
  valid.education[0].current = true;
  valid.education[0].end = "";
  await core.saveDocumentProfile(
    root,
    valid,
    core.readDocumentProfile(root).revision,
  );
  const p = await core.previewDocument(root, { kind: "resume" });
  assert.match(p.html, /2019-03 ~ 재학 중/);
});

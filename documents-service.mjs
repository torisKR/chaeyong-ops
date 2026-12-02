/** Deterministic Korean documents. No model, CLI subprocess, tracker or network dependency. */
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import * as yaml from "js-yaml";
import { getCareerOpsRoot } from "./path-resolver.mjs";
export { getCareerOpsRoot as documentDataRoot };
export const DOCUMENT_KINDS = Object.freeze({
  resume: "이력서",
  portfolio: "포트폴리오",
  "career-description": "경력기술서",
  "employment-certificate-draft": "경력증명서 초안",
});
export const DOCUMENT_TEMPLATES = ["ko-standard", "ko-compact"];
const digest = (x) => createHash("sha256").update(x).digest("hex");
const esc = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const inside = (root, file) => {
  const rel = path.relative(root, file);
  return (
    rel !== "" &&
    rel !== ".." &&
    !rel.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(rel)
  );
};
/** Realpath the nearest existing ancestor, including dangling symlinks (fail closed). */
export function containedPath(root, rel) {
  const base = fs.realpathSync(root),
    target = path.resolve(base, rel);
  if (!inside(base, target)) throw Error("허용되지 않은 문서 경로입니다.");
  let probe = target;
  const tail = [];
  while (true) {
    try {
      fs.lstatSync(probe);
      break;
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
      tail.unshift(path.basename(probe));
      probe = path.dirname(probe);
    }
  }
  const canonical = path.resolve(fs.realpathSync(probe), ...tail);
  if (!inside(base, canonical))
    throw Error("데이터 루트를 벗어난 문서 경로입니다.");
  return canonical;
}
function readOptional(root, rel) {
  try {
    return fs.readFileSync(containedPath(root, rel), "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return "";
    throw e;
  }
}
function parseProfile(raw) {
  const p = raw.trim() ? yaml.load(raw) : {};
  if (!p || typeof p !== "object" || Array.isArray(p))
    throw Error("프로필은 YAML 객체여야 합니다.");
  return p;
}
export function emptyDocumentProfile() {
  return {
    version: 1,
    candidate: { name: "", email: "", phone: "", location: "", summary: "" },
    skills: [],
    experiences: [],
    projects: [],
    education: [],
  };
}
export function readDocumentProfile(root = getCareerOpsRoot()) {
  const raw = readOptional(root, "config/profile.yml"),
    profile = parseProfile(raw);
  const data = profile.documents ?? {
    ...emptyDocumentProfile(),
    candidate: {
      ...emptyDocumentProfile().candidate,
      name: profile.candidate?.full_name || "",
      email: profile.candidate?.email || "",
      location: profile.candidate?.location || "",
    },
  };
  return {
    data,
    revision: digest(raw),
    template: DOCUMENT_TEMPLATES.includes(profile.cv?.template)
      ? profile.cv.template
      : "ko-standard",
  };
}
function object(v, label) {
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw Error(`${label}: 객체가 필요합니다.`);
}
function keys(v, allowed, label) {
  object(v, label);
  for (const k of Object.keys(v))
    if (!allowed.includes(k)) throw Error(`${label}: 허용되지 않은 항목 ${k}`);
}
function text(v, label, required = false) {
  if (v === undefined && !required) return;
  if (
    typeof v !== "string" ||
    v.length > 12000 ||
    (required && !v.trim()) ||
    /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v)
  )
    throw Error(`${label}: 텍스트를 확인해 주세요.`);
}
function texts(v, label) {
  if (v === undefined) return;
  if (!Array.isArray(v) || v.length > 200)
    throw Error(`${label}: 목록이 필요합니다.`);
  v.forEach((x) => text(x, label, true));
}
function id(v) {
  if (typeof v !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(v))
    throw Error("기록 ID를 확인해 주세요.");
}
function date(v, label) {
  if (
    typeof v !== "string" ||
    !/^\d{4}-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?$/.test(v)
  )
    throw Error(`${label}: YYYY-MM 또는 YYYY-MM-DD 날짜가 필요합니다.`);
  if (
    v.length === 10 &&
    new Date(v + "T00:00:00Z").toISOString().slice(0, 10) !== v
  )
    throw Error(`${label}: 유효하지 않은 날짜입니다.`);
}
function period(r, required = false) {
  if (r.current !== undefined && typeof r.current !== "boolean")
    throw Error("재직 중 여부를 확인해 주세요.");
  if (r.start || required) date(r.start, "시작일");
  if (r.current && r.end)
    throw Error("재직 중인 경력에는 종료일을 입력하지 마세요.");
  if (!r.current && (r.end || required)) date(r.end, "종료일");
  if (r.start && r.end && (r.start.length !== r.end.length || r.end < r.start))
    throw Error("기간이 역전되었거나 날짜 정밀도가 다릅니다.");
}
function url(v) {
  text(v, "링크", true);
  try {
    if (!["https:", "http:"].includes(new URL(v).protocol)) throw Error();
  } catch {
    throw Error("링크는 http 또는 https 주소여야 합니다.");
  }
}
function evidence(root, p) {
  keys(p.evidence, ["file", "quote"], "프로젝트 근거");
  if (!["cv.md", "article-digest.md"].includes(p.evidence.file))
    throw Error(
      "프로젝트 기여 근거는 cv.md 또는 article-digest.md에 있어야 합니다.",
    );
  text(p.evidence.quote, "프로젝트 기여 근거", true);
  text(p.name, "프로젝트 이름", true);
  text(p.role, "프로젝트 역할", true);
  if (
    !p.evidence.quote.includes(p.name) ||
    !p.evidence.quote.includes(p.role) ||
    !readOptional(root, p.evidence.file).includes(p.evidence.quote)
  )
    throw Error("프로젝트 이름과 기여가 명시된 원문 근거를 확인해 주세요.");
}
export function validateDocumentProfile(root, data, { complete = false } = {}) {
  keys(
    data,
    ["version", "candidate", "skills", "experiences", "projects", "education"],
    "문서 기록",
  );
  if (data.version !== 1) throw Error("지원하지 않는 문서 기록 버전입니다.");
  keys(
    data.candidate,
    ["name", "email", "phone", "location", "summary", "links"],
    "연락처",
  );
  for (const k of ["name", "email", "phone", "location", "summary"])
    text(data.candidate[k], k, complete && k === "name");
  texts(data.candidate.links, "연락처 링크");
  data.candidate.links?.forEach(url);
  texts(data.skills, "기술");
  for (const group of ["experiences", "projects", "education"]) {
    if (!Array.isArray(data[group]) || data[group].length > 100)
      throw Error(`${group}: 최대 100개의 기록 목록이 필요합니다.`);
    const ids = new Set();
    for (const r of data[group]) {
      const allowed =
        group === "experiences"
          ? [
              "id",
              "company",
              "role",
              "start",
              "end",
              "current",
              "confirmed",
              "duties",
              "achievements",
              "projectIds",
              "issuer",
            ]
          : group === "projects"
            ? [
                "id",
                "name",
                "problem",
                "role",
                "implementation",
                "results",
                "skills",
                "links",
                "images",
                "confirmed",
                "evidence",
              ]
            : [
                "id",
                "school",
                "degree",
                "start",
                "end",
                "current",
                "confirmed",
              ];
      keys(r, allowed, group);
      id(r.id);
      if (ids.has(r.id)) throw Error("중복된 기록 ID입니다.");
      ids.add(r.id);
      if (typeof r.confirmed !== "boolean")
        throw Error("사실 확인 여부가 필요합니다.");
      if (complete && !r.confirmed)
        throw Error(`${r.id}: 사실 확인이 필요합니다.`);
      for (const k of [
        "company",
        "role",
        "name",
        "problem",
        "school",
        "degree",
      ])
        if (k in r) text(r[k], k);
      if (group !== "projects") period(r, complete);
      if (group === "experiences") {
        texts(r.duties, "담당 업무");
        texts(r.achievements, "성과");
        texts(r.projectIds, "연결 프로젝트");
        r.projectIds?.forEach(id);
        if (r.issuer) {
          keys(r.issuer, ["name", "address", "contact"], "발급기관");
          Object.values(r.issuer).forEach((v) => text(v, "발급기관"));
        }
      }
      if (group === "projects") {
        for (const k of [
          "implementation",
          "results",
          "skills",
          "links",
          "images",
        ])
          texts(r[k], k);
        r.links?.forEach(url);
        r.images?.forEach(id);
        if (r.confirmed) evidence(root, r);
      }
    }
  }
  for (const e of data.experiences)
    for (const p of e.projectIds || [])
      if (!data.projects.some((r) => r.id === p))
        throw Error(`${e.id}: 연결 프로젝트 기록이 없습니다.`);
  return data;
}
async function lock(root, rel, fn) {
  const file = containedPath(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  let fd;
  for (let n = 0; n < 600; n++) {
    try {
      fd = fs.openSync(file, "wx", 0o600);
      break;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  if (fd === undefined)
    throw Error("다른 작업이 진행 중입니다. 잠시 후 다시 시도하세요.");
  try {
    return await fn();
  } finally {
    fs.closeSync(fd);
    fs.unlinkSync(file);
  }
}
export async function saveDocumentProfile(root, data, expectedRevision) {
  validateDocumentProfile(root, data);
  return lock(root, "config/.document-profile.lock", async () => {
    const raw = readOptional(root, "config/profile.yml");
    if (digest(raw) !== expectedRevision)
      throw Error("다른 편집과 충돌했습니다. 새로 불러온 후 다시 저장하세요.");
    const profile = parseProfile(raw);
    profile.documents = data;
    const file = containedPath(root, "config/profile.yml"),
      temp = containedPath(root, `config/.profile-${randomUUID()}.tmp`);
    if (raw)
      fs.writeFileSync(
        containedPath(
          root,
          `config/profile.yml.bak-${Date.now()}-${randomUUID()}`,
        ),
        raw,
        { flag: "wx", mode: 0o600 },
      );
    try {
      fs.writeFileSync(
        temp,
        yaml.dump(profile, { lineWidth: 110, noRefs: true }),
        { flag: "wx", mode: 0o600 },
      );
      fs.renameSync(temp, file);
    } finally {
      fs.rmSync(temp, { force: true });
    }
    return readDocumentProfile(root);
  });
}
/** Conservative suggestions only. Never writes a primary source or confirms a record. */
export function importDocumentCv(root) {
  const cv = readOptional(root, "cv.md"),
    d = emptyDocumentProfile();
  d.candidate.name = cv.match(/^#\s+([^\n]+)$/m)?.[1]?.trim() || "";
  d.candidate.email = cv.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0] || "";
  d.candidate.phone = cv.match(/\b01[016789][- ]\d{3,4}[- ]\d{4}\b/)?.[0] || "";
  const skills = cv.match(
    /^##\s+(?:Skills|기술|기술 스택)\s*\n([\s\S]*?)(?=^##\s|$(?![\s\S]))/im,
  )?.[1];
  if (skills)
    d.skills = skills
      .split(/[\n,]/)
      .map((s) => s.replace(/^[-*]\s*/, "").trim())
      .filter(Boolean);
  // Explicit table: 회사 | 직무 | 시작 | 종료. Free-form narratives remain for manual entry.
  for (const line of cv.split("\n")) {
    const c = line
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean);
    if (
      c.length === 4 &&
      /^\d{4}-\d{2}(?:-\d{2})?$/.test(c[2]) &&
      (/^(?:현재|재직 중)$/.test(c[3]) || /^\d{4}-\d{2}(?:-\d{2})?$/.test(c[3]))
    )
      d.experiences.push({
        id: `cv-exp-${d.experiences.length + 1}`,
        company: c[0],
        role: c[1],
        start: c[2],
        end: /현재|재직 중/.test(c[3]) ? "" : c[3],
        current: /현재|재직 중/.test(c[3]),
        confirmed: false,
        duties: [],
        achievements: [],
        projectIds: [],
      });
  }
  return {
    data: d,
    notice:
      "명확한 이름·연락처·기술 목록 및 회사 | 직무 | 시작 | 종료 표만 제안했습니다. 원문과 비교해 확인한 뒤 저장하세요.",
  };
}
function imageType(buf) {
  if (buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
    return "image/png";
  if (buf[0] === 255 && buf[1] === 216 && buf[2] === 255) return "image/jpeg";
  if (
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  )
    return "image/webp";
  throw Error("PNG, JPEG, WebP 이미지만 지원합니다.");
}
export function listDocumentImages(root) {
  const dir = containedPath(root, "documents/images");
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw e;
  }
  return entries
    .filter((e) => e.isFile() && /\.(png|jpe?g|webp)$/i.test(e.name))
    .map((e) => ({ id: digest(e.name).slice(0, 24), name: e.name }));
}
function image(root, imageId) {
  const a = listDocumentImages(root).find((a) => a.id === imageId);
  if (!a) throw Error("선택한 이미지가 없습니다.");
  const file = containedPath(root, `documents/images/${a.name}`);
  if (fs.statSync(file).size > 5 * 1024 * 1024)
    throw Error("이미지는 5MB 이하여야 합니다.");
  const b = fs.readFileSync(file);
  return `<figure><img src="data:${imageType(b)};base64,${b.toString("base64")}" alt="${esc(a.name)}"><figcaption>${esc(a.name)}</figcaption></figure>`;
}
const periodLabel = (r, currentLabel = "재직 중") =>
  `${esc(r.start)} ~ ${r.current ? currentLabel : esc(r.end)}`;
const bullets = (a) =>
  a?.length ? `<ul>${a.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>` : "";
const section = (title, body) =>
  body ? `<section><h2>${title}</h2>${body}</section>` : "";
const requiredText = (v, label) => text(v, label, true);
function select(all, ids, label) {
  if (ids === undefined) return [...all];
  if (
    !Array.isArray(ids) ||
    ids.length > 100 ||
    new Set(ids).size !== ids.length
  )
    throw Error(`${label}: 선택 목록을 확인해 주세요.`);
  return ids.map((k) => {
    id(k);
    const r = all.find((r) => r.id === k);
    if (!r) throw Error(`${label}: 선택한 기록이 없습니다.`);
    return r;
  });
}
export async function previewDocument(root, request) {
  keys(
    request,
    [
      "kind",
      "experienceIds",
      "projectIds",
      "educationIds",
      "template",
      "certificateFields",
    ],
    "생성 옵션",
  );
  if (!Object.hasOwn(DOCUMENT_KINDS, request.kind))
    throw Error("문서 종류를 선택하세요.");
  const profile = readDocumentProfile(root),
    d = profile.data,
    kind = request.kind,
    template = request.template || profile.template;
  if (!DOCUMENT_TEMPLATES.includes(template))
    throw Error("허용되지 않은 템플릿입니다.");
  const experiences = select(d.experiences, request.experienceIds, "경력"),
    projects = select(d.projects, request.projectIds, "프로젝트"),
    education = select(d.education, request.educationIds, "학력");
  const fields = request.certificateFields || ["company", "period", "role"];
  if (
    !Array.isArray(fields) ||
    new Set(fields).size !== fields.length ||
    fields.some(
      (k) =>
        !["company", "period", "role", "duties", "achievements"].includes(k),
    )
  )
    throw Error("증명서 기재 항목을 확인하세요.");
  const selected = {
    ...d,
    experiences: kind === "portfolio" ? [] : experiences,
    projects: kind === "employment-certificate-draft" ? [] : projects,
    education: kind === "resume" ? education : [],
  };
  // A record may reference a project omitted from this particular output.
  validateDocumentProfile(
    root,
    {
      ...selected,
      experiences: selected.experiences.map((e) => ({ ...e, projectIds: [] })),
    },
    { complete: true },
  );
  requiredText(d.candidate.name, "이름");
  if (kind !== "employment-certificate-draft") {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.candidate.email || ""))
      throw Error("연락처 이메일이 필요합니다.");
  }
  if (kind === "resume") {
    requiredText(d.candidate.summary, "소개");
    if (!d.skills?.length) throw Error("기술을 입력하세요.");
    if (!experiences.length && !projects.length)
      throw Error("경력 또는 프로젝트를 선택하세요.");
  }
  if (kind === "portfolio" && !projects.length)
    throw Error("프로젝트를 선택하세요.");
  if (kind === "career-description" && !experiences.length)
    throw Error("경력을 선택하세요.");
  for (const e of selected.experiences) {
    requiredText(e.company, "회사");
    if (kind !== "employment-certificate-draft" || fields.includes("role"))
      requiredText(e.role, "직무");
    if (kind === "career-description" && !e.duties?.length)
      throw Error("담당 업무를 입력하세요.");
  }
  for (const p of selected.projects) {
    for (const k of ["name", "problem", "role"])
      requiredText(p[k], `프로젝트 ${k}`);
    if (!p.implementation?.length)
      throw Error("프로젝트 구현 내용을 입력하세요.");
  }
  for (const e of selected.education) {
    requiredText(e.school, "학교");
    requiredText(e.degree, "학위/과정");
  }
  let body = "";
  if (kind === "employment-certificate-draft") {
    if (experiences.length !== 1)
      throw Error("증명서 초안은 회사 경력 한 개를 선택하세요.");
    if (!fields.includes("company") || !fields.includes("period"))
      throw Error("회사와 기간은 필수 기재 항목입니다.");
    const e = experiences[0];
    for (const k of ["duties", "achievements"])
      if (fields.includes(k) && !e[k]?.length)
        throw Error(
          k === "duties" ? "담당 업무를 입력하세요." : "성과를 입력하세요.",
        );
    for (const k of ["name", "address", "contact"])
      requiredText(e.issuer?.[k], `발급기관 ${k}`);
    body = `<p class="draft">발급기관 검토용 초안</p><p>요청한 사항에 대해 발급기관이 재직 사실을 확인하고 검토하기 위한 초안입니다.</p><dl><dt>성명</dt><dd>${esc(d.candidate.name)}</dd>${fields.map((k) => `<dt>${{ company: "회사", period: "재직 기간", role: "직무", duties: "담당 업무", achievements: "성과" }[k]}</dt><dd>${k === "period" ? periodLabel(e) : Array.isArray(e[k]) ? bullets(e[k]) : esc(e[k])}</dd>`).join("")}</dl>${section("발급기관 정보", `<p>${esc(e.issuer.name)}</p><p>${esc(e.issuer.address)}</p><p>${esc(e.issuer.contact)}</p>`)}<p class="draft">발급기관 검토용 초안 · 발급기관의 사실 확인과 정식 발급이 필요합니다.</p>`;
  } else {
    const c = d.candidate;
    body = `<div class="contact">${[c.email, c.phone, c.location].filter(Boolean).map(esc).join(" · ")}${c.links?.length ? `<p>${c.links.map((l) => `<a href="${esc(l)}">${esc(l)}</a>`).join(" · ")}</p>` : ""}</div>`;
    if (kind === "resume") body += section("소개", `<p>${esc(c.summary)}</p>`);
    if (kind !== "portfolio")
      body += section(
        "경력",
        experiences
          .map(
            (e) =>
              `<article><h3>${esc(e.company)} · ${esc(e.role)}</h3><p class="period">${periodLabel(e)}</p>${kind === "career-description" ? "<h4>담당 업무</h4>" : ""}${bullets(e.duties)}${e.achievements?.length ? `<h4>성과</h4>${bullets(e.achievements)}` : ""}${
                kind === "career-description"
                  ? section(
                      "관련 프로젝트",
                      projects
                        .filter((p) => e.projectIds?.includes(p.id))
                        .map(
                          (p) =>
                            `<p>${esc(p.name)} · ${esc(p.role)}</p>${bullets(p.implementation)}`,
                        )
                        .join(""),
                    )
                  : ""
              }</article>`,
          )
          .join(""),
      );
    if (kind !== "career-description")
      body += section(
        "프로젝트",
        projects
          .map(
            (p) =>
              `<article><h3>${esc(p.name)}</h3><h4>문제</h4><p>${esc(p.problem)}</p><h4>본인 역할·기여</h4><p>${esc(p.role)}</p><h4>구현 내용</h4>${bullets(p.implementation)}${p.results?.length ? `<h4>확인된 결과</h4>${bullets(p.results)}` : ""}<p>${(p.skills || []).map(esc).join(" · ")}</p>${(p.links || []).map((l) => `<p><a href="${esc(l)}">${esc(l)}</a></p>`).join("")}${kind === "portfolio" ? (p.images || []).map((i) => image(root, i)).join("") : ""}</article>`,
          )
          .join(""),
      );
    if (kind === "resume")
      body +=
        section(
          "학력",
          education
            .map(
              (e) =>
                `<article><h3>${esc(e.school)} · ${esc(e.degree)}</h3><p>${periodLabel(e, "재학 중")}</p></article>`,
            )
            .join(""),
        ) + section("기술", `<p>${(d.skills || []).map(esc).join(" · ")}</p>`);
  }
  const title = DOCUMENT_KINDS[kind];
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src 'none'; base-uri 'none'; form-action 'none'"><title>${esc(d.candidate.name)} · ${title}</title><style>
 @page {size:A4;margin:18mm 17mm;}*{box-sizing:border-box;font-variant-ligatures:none}body{font-family:Arial,'Noto Sans CJK KR','Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;font-size:${template === "ko-compact" ? "10" : "11"}pt;line-height:1.6;color:#202c35;margin:0;overflow-wrap:anywhere}main{max-width:176mm;margin:auto}h1{font-size:25pt;margin:0 0 4mm}h2{font-size:15pt;border-bottom:1px solid #aab8bd;padding-bottom:2mm;margin:7mm 0 3mm;break-after:avoid}h3{font-size:12pt;margin:5mm 0 1mm;break-after:avoid}h4{font-size:10pt;margin:2mm 0 1mm;break-after:avoid}p,ul{margin:1mm 0 3mm}li{orphans:3;widows:3;break-inside:avoid}p{orphans:3;widows:3}a{color:#18506b}article{margin-bottom:5mm}ul{padding-left:5mm}.contact,.period{color:#425564}.draft{font-weight:bold;border:2px solid #9c563b;padding:3mm;color:#713c28}dt{font-weight:bold;margin-top:3mm}dd{margin:0}figure{margin:4mm 0;break-inside:avoid}img{max-width:100%;max-height:190mm;object-fit:contain}figcaption{font-size:9pt}@media screen{body{padding:20px;background:#edf1f3}main{background:white;padding:24px;max-width:210mm}}@media print{body{padding:0}main{padding:0}a{text-decoration:none}}
 </style></head><body><main><h1>${esc(d.candidate.name)}</h1><p>${title}</p>${body}</main></body></html>`;
  return {
    html,
    kind,
    template,
    title,
    profileRevision: profile.revision,
    warnings: overlaps(experiences),
  };
}
function overlaps(records) {
  const warnings = [];
  for (let i = 0; i < records.length; i++)
    for (let j = i + 1; j < records.length; j++) {
      const a = records[i],
        b = records[j];
      if (
        a.start <= (b.current ? "9999-12" : b.end) &&
        b.start <= (a.current ? "9999-12" : a.end)
      )
        warnings.push(
          `${a.company} / ${b.company}: 기간이 겹칩니다. 병행 경력인지 확인하세요.`,
        );
    }
  return warnings;
}
/** Native Chromium text PDF; all resource requests blocked, images embedded locally. */
export async function renderDocumentPdf(html, file) {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      offline: true,
      serviceWorkers: "block",
    });
    await context.route("**/*", (route) => route.abort());
    const page = await context.newPage();
    await page.emulateMedia({ media: "print" });
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(async () => {
      for (const img of document.images) await img.decode();
    });
    const overflow = await page.evaluate(() => {
      const main = document.querySelector("main");
      return main.scrollWidth > main.clientWidth + 1;
    });
    if (overflow) throw Error("문서 가로 영역이 넘칩니다. 내용을 확인하세요.");
    const pdf = await page.pdf({
      path: file,
      format: "A4",
      preferCSSPageSize: true,
      printBackground: true,
      tagged: true,
    });
    if (!pdf.subarray(0, 5).equals(Buffer.from("%PDF-")))
      throw Error("PDF 생성 결과가 올바르지 않습니다.");
    const pageCount = (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || [])
      .length;
    if (!pageCount) throw Error("PDF 페이지를 확인할 수 없습니다.");
    return { pageCount };
  } finally {
    await browser.close();
  }
}
export function listDocuments(root) {
  const dir = containedPath(root, "output/documents");
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw e;
  }
  return names
    .filter((n) => /^[a-f0-9]{32}$/.test(n))
    .map((n) => readReceipt(root, n))
    .filter(Boolean)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
function readReceipt(root, documentId) {
  if (typeof documentId !== "string" || !/^[a-f0-9]{32}$/.test(documentId))
    throw Error("유효하지 않은 문서 ID입니다.");
  let raw;
  try {
    raw = fs.readFileSync(
      containedPath(root, `output/documents/${documentId}/record.json`),
      "utf8",
    );
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
  const r = JSON.parse(raw);
  if (r.id !== documentId || r.status !== "complete" || !DOCUMENT_KINDS[r.kind])
    throw Error("문서 생성 기록이 올바르지 않습니다.");
  return r;
}
export function documentArtifact(root, documentId, format) {
  if (!["html", "pdf", "record"].includes(format))
    throw Error("지원하지 않는 문서 형식입니다.");
  const r = readReceipt(root, documentId);
  if (!r) throw Error("문서 생성 기록이 없습니다.");
  if (format === "record") return Buffer.from(JSON.stringify(r, null, 2));
  const name = `document.${format}`;
  const b = fs.readFileSync(
    containedPath(root, `output/documents/${documentId}/${name}`),
  );
  if (digest(b) !== r.hashes[format])
    throw Error("문서 파일이 생성 기록과 다릅니다. 다시 생성하세요.");
  return format === "html" ? b.toString("utf8") : b;
}
export async function generateDocument(
  root,
  request,
  { render = renderDocumentPdf } = {},
) {
  // Validate the storage boundary even when input is incomplete.
  const store = containedPath(root, "output/documents");
  const preview = await previewDocument(root, request);
  const documentId = digest(preview.html).slice(0, 32);
  fs.mkdirSync(store, { recursive: true, mode: 0o700 });
  return lock(root, `data/document-locks/${documentId}.lock`, async () => {
    const existing = readReceipt(root, documentId);
    if (existing) {
      documentArtifact(root, documentId, "html");
      documentArtifact(root, documentId, "pdf");
      return existing;
    }
    const stage = fs.mkdtempSync(path.join(store, ".pending-"));
    fs.chmodSync(stage, 0o700);
    try {
      const htmlFile = path.join(stage, "document.html"),
        pdfFile = path.join(stage, "document.pdf");
      fs.writeFileSync(htmlFile, preview.html, { mode: 0o600 });
      const rendered = await render(preview.html, pdfFile);
      const pdf = fs.readFileSync(pdfFile);
      if (
        !pdf.subarray(0, 5).equals(Buffer.from("%PDF-")) ||
        !Number.isInteger(rendered.pageCount) ||
        rendered.pageCount < 1
      )
        throw Error("PDF 검증에 실패했습니다.");
      fs.chmodSync(pdfFile, 0o600);
      const receipt = {
        id: documentId,
        kind: preview.kind,
        title: preview.title,
        template: preview.template,
        status: "complete",
        createdAt: new Date().toISOString(),
        pageCount: rendered.pageCount,
        profileRevision: preview.profileRevision,
        warnings: preview.warnings,
        hashes: { html: digest(preview.html), pdf: digest(pdf) },
      };
      fs.writeFileSync(
        path.join(stage, "record.json"),
        JSON.stringify(receipt, null, 2),
        { mode: 0o600 },
      );
      fs.renameSync(
        stage,
        containedPath(root, `output/documents/${documentId}`),
      );
      return receipt;
    } finally {
      fs.rmSync(stage, { recursive: true, force: true });
    }
  });
}

export function documentSources(root) {
  return {
    "cv.md": readOptional(root, "cv.md"),
    "article-digest.md": readOptional(root, "article-digest.md"),
  };
}

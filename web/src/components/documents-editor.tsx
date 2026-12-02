"use client";
import { useEffect, useRef, useState } from "react";
type Entry = { id: string; confirmed: boolean; [key: string]: any };
type Records = {
  version: number;
  candidate: Record<string, any>;
  skills: string[];
  experiences: Entry[];
  projects: Entry[];
  education: Entry[];
};
type Group = "experiences" | "projects" | "education";
type Receipt = {
  id: string;
  title: string;
  pageCount: number;
  createdAt: string;
  warnings: string[];
};
type Bundle = {
  profile: { data: Records; revision: string; template: string };
  images: { id: string; name: string }[];
  documents: Receipt[];
  kinds: Record<string, string>;
  sources: Record<string, string>;
};
const names: Record<Group, string> = {
  experiences: "경력",
  projects: "프로젝트",
  education: "학력",
};
const labels: Record<string, string> = {
  name: "이름",
  email: "이메일",
  phone: "전화번호",
  location: "지역",
  summary: "소개",
  company: "회사",
  role: "직무 / 본인 역할·기여",
  start: "시작일",
  end: "종료일",
  problem: "해결할 문제",
  school: "학교",
  degree: "학위 / 과정",
  duties: "담당 업무",
  achievements: "확인된 성과",
  implementation: "구현 내용",
  results: "확인된 결과",
  skills: "기술",
  links: "링크",
};
const input =
  "w-full rounded-md border border-[var(--border)] bg-[var(--bg)] p-2 text-sm";
const button =
  "rounded-md border border-[var(--border)] px-4 py-2 text-sm font-medium disabled:opacity-50";
async function api(url: string, method = "GET", body?: unknown) {
  const r = await fetch(url, {
    method,
    ...(body
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const d = await r.json();
  if (!r.ok) throw Error(d.error || "작업 실패");
  return d;
}
function Field({
  label,
  value,
  onChange,
  multi = false,
  hint,
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
  multi?: boolean;
  hint?: string;
}) {
  return (
    <label className="grid gap-1 text-sm">
      <span>{label}</span>
      {multi ? (
        <textarea
          className={input}
          value={value}
          rows={3}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          className={input}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}{" "}
      {hint && <span className="text-xs">{hint}</span>}
    </label>
  );
}
// Preserve typing newlines in state; remove blank list entries only on explicit save.
function clean(d: Records): Records {
  return JSON.parse(JSON.stringify(d), (_key, v) =>
    Array.isArray(v) && v.every((x) => typeof x === "string")
      ? v.map((x) => x.trim()).filter(Boolean)
      : v,
  );
}
export function DocumentsEditor() {
  const [bundle, setBundle] = useState<Bundle | null>(null),
    [data, setData] = useState<Records | null>(null),
    [revision, setRevision] = useState("");
  const [kind, setKind] = useState("resume"),
    [template, setTemplate] = useState("ko-standard"),
    [selected, setSelected] = useState<Record<Group, string[]>>({
      experiences: [],
      projects: [],
      education: [],
    }),
    [fields, setFields] = useState(["company", "period", "role"]);
  const [dirty, setDirty] = useState(false),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [preview, setPreview] = useState<{
      html: string;
      warnings: string[];
    } | null>(null),
    [receipt, setReceipt] = useState<Receipt | null>(null);
  const flight = useRef(false);
  useEffect(() => {
    api("/api/documents")
      .then((b: Bundle) => {
        setBundle(b);
        setData(b.profile.data);
        setRevision(b.profile.revision);
        setTemplate(b.profile.template);
        setSelected({
          experiences: b.profile.data.experiences.map((e) => e.id),
          projects: b.profile.data.projects.map((e) => e.id),
          education: b.profile.data.education.map((e) => e.id),
        });
      })
      .catch((e) => setError(e.message));
  }, []);
  function invalidate() {
    setPreview(null);
    setReceipt(null);
    setError("");
    setMessage("");
  }
  function edit(next: Records) {
    setData(next);
    setDirty(true);
    setConfirmed(false);
    invalidate();
  }
  async function run(fn: () => Promise<void>) {
    if (flight.current) return;
    flight.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "작업 실패");
    } finally {
      flight.current = false;
      setBusy(false);
    }
  }
  function patch(group: Group, index: number, key: string, value: unknown) {
    if (data)
      edit({
        ...data,
        [group]: data[group].map((e, i) =>
          i === index ? { ...e, [key]: value } : e,
        ),
      });
  }
  function add(group: Group) {
    if (!data) return;
    const id = `${group}-${crypto.randomUUID()}`;
    const common = { id, confirmed: false };
    const e =
      group === "experiences"
        ? {
            ...common,
            company: "",
            role: "",
            start: "",
            end: "",
            current: false,
            duties: [],
            achievements: [],
            projectIds: [],
            issuer: { name: "", address: "", contact: "" },
          }
        : group === "projects"
          ? {
              ...common,
              name: "",
              problem: "",
              role: "",
              implementation: [],
              results: [],
              skills: [],
              links: [],
              images: [],
              evidence: { file: "cv.md", quote: "" },
            }
          : {
              ...common,
              school: "",
              degree: "",
              start: "",
              end: "",
              current: false,
            };
    edit({ ...data, [group]: [...data[group], e] });
    setSelected({ ...selected, [group]: [...selected[group], id] });
  }
  function toggle(group: Group, id: string) {
    setSelected({
      ...selected,
      [group]: selected[group].includes(id)
        ? selected[group].filter((x) => x !== id)
        : [...selected[group], id],
    });
    invalidate();
  }
  function move(group: Group, index: number, delta: number) {
    if (!data) return;
    const entries = [...data[group]],
      other = index + delta;
    if (other < 0 || other >= entries.length) return;
    [entries[index], entries[other]] = [entries[other], entries[index]];
    edit({ ...data, [group]: entries });
    const ids = new Set(selected[group]);
    setSelected({
      ...selected,
      [group]: entries.filter((e) => ids.has(e.id)).map((e) => e.id),
    });
  }
  const request = {
    kind,
    template,
    experienceIds: selected.experiences,
    projectIds: selected.projects,
    educationIds: selected.education,
    certificateFields: fields,
  };
  return (
    <main className="mx-auto grid w-full max-w-5xl gap-6 p-4 sm:p-8">
      <div>
        <p className="text-sm">한국어 지원 문서</p>
        <h1 className="text-2xl font-semibold">내 기록으로 문서 만들기</h1>
        <p className="mt-2 text-sm">
          확인한 경력과 프로젝트를 입력하면 AI 연결 없이 HTML·PDF로 저장합니다.
        </p>
      </div>
      <noscript>
        편집 화면에는 JavaScript가 필요합니다. 터미널에서 node documents.mjs
        help로 같은 기능을 이용할 수 있습니다.
      </noscript>
      {error && (
        <p role="alert" className="rounded border border-red-400 p-3 text-sm">
          {error}
        </p>
      )}
      <p role="status" aria-live="polite" className="text-sm">
        {busy ? "작업 중입니다. 완료 결과를 기다려 주세요." : message}
      </p>
      {!bundle || !data ? (
        <p>기록을 불러오는 중입니다.</p>
      ) : (
        <fieldset disabled={busy} className="grid min-w-0 gap-6">
          <legend className="sr-only">문서 편집 및 생성</legend>
          <fieldset className="grid gap-3">
            <legend className="mb-3 text-lg font-semibold">
              1. 문서 종류 선택
            </legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm">
                문서 종류
                <select
                  className={input}
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value);
                    invalidate();
                  }}
                >
                  {Object.entries(bundle.kinds).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                템플릿
                <select
                  className={input}
                  value={template}
                  onChange={(e) => {
                    setTemplate(e.target.value);
                    invalidate();
                  }}
                >
                  <option value="ko-standard">한국어 표준</option>
                  <option value="ko-compact">한국어 간결</option>
                </select>
              </label>
            </div>
            {kind === "employment-certificate-draft" && (
              <div className="rounded border border-amber-500 p-3 text-sm">
                <strong>발급기관 검토용 초안</strong>
                <p>
                  발급기관이 재직 사실을 확인하고 정식 발급해야 합니다. 요청한
                  사항만 선택하세요. 회사와 기간은 필수입니다.
                </p>
                <div className="mt-2 flex flex-wrap gap-4">
                  {[
                    ["company", "회사"],
                    ["period", "기간"],
                    ["role", "직무"],
                    ["duties", "담당 업무"],
                    ["achievements", "성과"],
                  ].map(([id, label]) => (
                    <label key={id}>
                      <input
                        type="checkbox"
                        checked={fields.includes(id)}
                        disabled={["company", "period"].includes(id)}
                        onChange={() => {
                          setFields(
                            fields.includes(id)
                              ? fields.filter((f) => f !== id)
                              : [...fields, id],
                          );
                          invalidate();
                        }}
                      />{" "}
                      {label}
                    </label>
                  ))}
                </div>
              </div>
            )}
          </fieldset>
          <section aria-label="기록 편집" className="grid gap-4">
            <h2 className="text-lg font-semibold">2. 기록 선택·편집</h2>
            <div>
              <button
                className={button}
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const s = await api("/api/documents/import"),
                      next = structuredClone(data);
                    for (const k of ["name", "email", "phone"])
                      if (!next.candidate[k])
                        next.candidate[k] = s.data.candidate[k];
                    if (!next.skills.length) next.skills = s.data.skills;
                    const ids = new Set(next.experiences.map((e) => e.id));
                    next.experiences.push(
                      ...s.data.experiences.filter(
                        (e: Entry) => !ids.has(e.id),
                      ),
                    );
                    edit(next);
                    setMessage(s.notice);
                  })
                }
              >
                기존 CV에서 가져오기 제안
              </button>
              <p className="mt-1 text-xs">
                명확한 항목만 제안합니다. 저장 전 원문과 비교하세요.
              </p>
            </div>
            <fieldset className="grid gap-3 rounded-lg border border-[var(--border)] p-4">
              <legend className="px-1 font-medium">기본 정보</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {["name", "email", "phone", "location"].map((k) => (
                  <Field
                    key={k}
                    label={labels[k]}
                    value={data.candidate[k] || ""}
                    onChange={(v) =>
                      edit({
                        ...data,
                        candidate: { ...data.candidate, [k]: v },
                      })
                    }
                  />
                ))}
              </div>
              <Field
                label="소개"
                value={data.candidate.summary || ""}
                multi
                onChange={(v) =>
                  edit({
                    ...data,
                    candidate: { ...data.candidate, summary: v },
                  })
                }
              />
              <Field
                label="기술 (한 줄에 한 항목)"
                value={data.skills.join("\n")}
                multi
                onChange={(v) => edit({ ...data, skills: v.split("\n") })}
              />
            </fieldset>
            {(["experiences", "projects", "education"] as Group[]).map(
              (group) => (
                <section
                  key={group}
                  className="grid gap-3"
                  aria-label={names[group]}
                >
                  <h3 className="font-semibold">{names[group]}</h3>
                  {data[group].map((e, index) => (
                    <fieldset
                      key={e.id}
                      className="grid gap-3 rounded-lg border border-[var(--border)] p-4"
                    >
                      <legend className="px-1 text-sm">
                        {names[group]} {index + 1}
                      </legend>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="text-sm">
                          <input
                            type="checkbox"
                            checked={selected[group].includes(e.id)}
                            onChange={() => toggle(group, e.id)}
                          />{" "}
                          문서에 포함
                        </label>
                        <button
                          className={button}
                          aria-label={`${names[group]} ${index + 1} 위로`}
                          disabled={index === 0}
                          onClick={() => move(group, index, -1)}
                        >
                          ↑
                        </button>
                        <button
                          className={button}
                          aria-label={`${names[group]} ${index + 1} 아래로`}
                          disabled={index === data[group].length - 1}
                          onClick={() => move(group, index, 1)}
                        >
                          ↓
                        </button>
                        <button
                          className={button}
                          onClick={() => {
                            edit({
                              ...data,
                              [group]: data[group].filter((x) => x.id !== e.id),
                              ...(group === "projects"
                                ? {
                                    experiences: data.experiences.map(
                                      (record) => ({
                                        ...record,
                                        projectIds: (
                                          record.projectIds || []
                                        ).filter((id: string) => id !== e.id),
                                      }),
                                    ),
                                  }
                                : {}),
                            });
                            setSelected({
                              ...selected,
                              [group]: selected[group].filter(
                                (x) => x !== e.id,
                              ),
                            });
                          }}
                        >
                          기록 삭제
                        </button>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {(group === "experiences"
                          ? ["company", "role", "start", "end"]
                          : group === "projects"
                            ? ["name", "problem", "role"]
                            : ["school", "degree", "start", "end"]
                        ).map((k) => (
                          <Field
                            key={k}
                            label={
                              group === "projects" && k === "name"
                                ? "프로젝트 이름"
                                : labels[k]
                            }
                            value={e[k] || ""}
                            hint={
                              ["start", "end"].includes(k)
                                ? "YYYY-MM 또는 YYYY-MM-DD · 입력한 정밀도로 표시합니다."
                                : undefined
                            }
                            onChange={(v) => patch(group, index, k, v)}
                          />
                        ))}
                      </div>
                      {group !== "projects" && (
                        <label className="text-sm">
                          <input
                            type="checkbox"
                            checked={Boolean(e.current)}
                            onChange={(ev) =>
                              edit({
                                ...data,
                                [group]: data[group].map((r, i) =>
                                  i === index
                                    ? {
                                        ...r,
                                        current: ev.target.checked,
                                        end: ev.target.checked ? "" : r.end,
                                      }
                                    : r,
                                ),
                              })
                            }
                          />{" "}
                          {group === "education" ? "재학 중" : "재직 중"}
                        </label>
                      )}
                      {(group === "experiences"
                        ? ["duties", "achievements"]
                        : group === "projects"
                          ? ["implementation", "results", "skills", "links"]
                          : []
                      ).map((k) => (
                        <Field
                          key={k}
                          label={`${labels[k]} (한 줄에 한 항목)`}
                          value={(e[k] || []).join("\n")}
                          multi
                          onChange={(v) =>
                            patch(group, index, k, v.split("\n"))
                          }
                        />
                      ))}
                      {group === "experiences" && (
                        <>
                          <div className="flex flex-wrap gap-3 text-sm">
                            관련 프로젝트:{" "}
                            {data.projects.map((p) => (
                              <label key={p.id}>
                                <input
                                  type="checkbox"
                                  checked={(e.projectIds || []).includes(p.id)}
                                  onChange={() =>
                                    patch(
                                      group,
                                      index,
                                      "projectIds",
                                      (e.projectIds || []).includes(p.id)
                                        ? e.projectIds.filter(
                                            (id: string) => id !== p.id,
                                          )
                                        : [...(e.projectIds || []), p.id],
                                    )
                                  }
                                />{" "}
                                {p.name || "이름 없는 프로젝트"}
                              </label>
                            ))}
                          </div>
                          <details>
                            <summary className="cursor-pointer text-sm">
                              경력증명서 초안용 발급기관 정보
                            </summary>
                            <div className="mt-3 grid gap-3">
                              {[
                                ["name", "발급기관 이름"],
                                ["address", "발급기관 주소"],
                                ["contact", "발급기관 연락처"],
                              ].map(([k, label]) => (
                                <Field
                                  key={k}
                                  label={label}
                                  value={e.issuer?.[k] || ""}
                                  onChange={(v) =>
                                    patch(group, index, "issuer", {
                                      ...(e.issuer || {}),
                                      [k]: v,
                                    })
                                  }
                                />
                              ))}
                            </div>
                          </details>
                        </>
                      )}
                      {group === "projects" && (
                        <>
                          <p className="text-xs">
                            저작·기여 주장이 원본 CV 또는 포트폴리오 요약에
                            명시되어 있어야 합니다. 프로젝트 이름이 포함된 기여
                            원문을 연결하세요.
                          </p>
                          <label className="grid gap-1 text-sm">
                            기여 근거 파일
                            <select
                              className={input}
                              value={e.evidence?.file || "cv.md"}
                              onChange={(ev) =>
                                patch(group, index, "evidence", {
                                  ...(e.evidence || {}),
                                  file: ev.target.value,
                                })
                              }
                            >
                              <option value="cv.md">cv.md</option>
                              <option value="article-digest.md">
                                article-digest.md
                              </option>
                            </select>
                          </label>
                          <Field
                            label="기여 근거 원문"
                            multi
                            value={e.evidence?.quote || ""}
                            onChange={(v) =>
                              patch(group, index, "evidence", {
                                file: e.evidence?.file || "cv.md",
                                quote: v,
                              })
                            }
                          />
                          <div className="grid gap-2 text-sm">
                            <p>
                              포트폴리오 이미지 · documents/images의 PNG, JPEG,
                              WebP (5MB 이하)
                            </p>
                            {bundle.images.map((img) => (
                              <label key={img.id}>
                                <input
                                  type="checkbox"
                                  checked={(e.images || []).includes(img.id)}
                                  onChange={() =>
                                    patch(
                                      group,
                                      index,
                                      "images",
                                      (e.images || []).includes(img.id)
                                        ? e.images.filter(
                                            (id: string) => id !== img.id,
                                          )
                                        : [...(e.images || []), img.id],
                                    )
                                  }
                                />{" "}
                                {img.name}
                              </label>
                            ))}
                          </div>
                        </>
                      )}
                      <label className="text-sm">
                        <input
                          type="checkbox"
                          checked={e.confirmed}
                          onChange={(ev) =>
                            patch(group, index, "confirmed", ev.target.checked)
                          }
                        />{" "}
                        이 기록의 사실·기간·성과를 확인했습니다.
                      </label>
                    </fieldset>
                  ))}
                  <button
                    className={`${button} justify-self-start`}
                    onClick={() => add(group)}
                  >
                    {names[group]} 추가
                  </button>
                </section>
              ),
            )}
            <details>
              <summary className="cursor-pointer text-sm">
                기여 근거 원문 보기
              </summary>
              {Object.entries(bundle.sources).map(([file, source]) => (
                <div key={file}>
                  <h3 className="my-2 text-sm font-semibold">{file}</h3>
                  <pre className="max-h-60 overflow-auto whitespace-pre-wrap rounded border border-[var(--border)] p-3 text-xs">
                    {source || "원본 파일이 없습니다."}
                  </pre>
                </div>
              ))}
            </details>
            <label className="text-sm">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />{" "}
              직접 입력하거나 원문과 대조한 내용입니다. 이 기록을 프로필에
              저장합니다.
            </label>
            <div>
              <button
                className={button}
                disabled={busy || !dirty || !confirmed}
                onClick={() =>
                  run(async () => {
                    const p = await api("/api/documents/profile", "PUT", {
                      data: clean(data),
                      revision,
                    });
                    setRevision(p.revision);
                    setData(p.data);
                    setDirty(false);
                    invalidate();
                    setMessage("문서 기록을 저장했습니다.");
                  })
                }
              >
                확인한 기록 저장
              </button>
              <p className="mt-1 text-xs">
                기존 설정을 보존하고 변경 전 프로필을 백업합니다.{" "}
                {dirty
                  ? "저장하지 않은 변경이 있습니다."
                  : "저장된 기록으로 미리보기를 만들 수 있습니다."}
              </p>
            </div>
          </section>
          <section aria-label="미리보기" className="grid gap-3">
            <h2 className="text-lg font-semibold">3. 미리보기</h2>
            <button
              className={`${button} justify-self-start`}
              disabled={busy || dirty}
              onClick={() =>
                run(async () => {
                  setPreview(
                    await api("/api/documents/preview", "POST", request),
                  );
                  setReceipt(null);
                })
              }
            >
              미리보기 만들기
            </button>
            {preview && (
              <>
                {preview.warnings.map((w, i) => (
                  <p key={i} className="text-sm">
                    {w}
                  </p>
                ))}
                <iframe
                  title="문서 미리보기"
                  sandbox=""
                  srcDoc={preview.html}
                  className="h-[650px] w-full rounded-lg border border-[var(--border)] bg-white"
                />
              </>
            )}
          </section>
          <section aria-label="생성 및 다운로드" className="grid gap-3">
            <h2 className="text-lg font-semibold">4. 생성·다운로드</h2>
            <button
              className={`${button} justify-self-start`}
              disabled={busy || dirty || !preview}
              onClick={() =>
                run(async () => {
                  const r = await api("/api/documents", "POST", request);
                  setReceipt(r);
                  setMessage("HTML·PDF와 생성 기록을 저장했습니다.");
                  setBundle(await api("/api/documents"));
                })
              }
            >
              HTML·PDF 생성
            </button>
            {receipt && (
              <p className="text-sm">
                {receipt.title} · {receipt.pageCount}페이지 생성 완료
              </p>
            )}
            <ul className="grid gap-3">
              {bundle.documents.map((doc) => (
                <li
                  key={doc.id}
                  className="rounded-lg border border-[var(--border)] p-4 text-sm"
                >
                  <p>
                    {doc.title} · {doc.pageCount}페이지 ·{" "}
                    {new Date(doc.createdAt).toLocaleString("ko-KR")}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-4">
                    {[
                      ["pdf", "PDF 다운로드"],
                      ["html", "HTML 다운로드"],
                      ["record", "생성 기록"],
                    ].map(([format, label]) => (
                      <a
                        className="underline"
                        key={format}
                        href={`/api/documents/${doc.id}/download?format=${format}`}
                      >
                        {label}
                      </a>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </fieldset>
      )}
    </main>
  );
}

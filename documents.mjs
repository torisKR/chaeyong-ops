#!/usr/bin/env node
import fs from "node:fs";
import { isMainModule } from "./lib/is-main-module.mjs";
import {
  documentDataRoot,
  readDocumentProfile,
  saveDocumentProfile,
  importDocumentCv,
  previewDocument,
  generateDocument,
  listDocuments,
  documentArtifact,
} from "./documents-service.mjs";
export async function main(args = process.argv.slice(2)) {
  const [command, ...rest] = args,
    root = documentDataRoot();
  const options = {};
  for (let i = 0; i < rest.length; i++) {
    const k = rest[i];
    if (!/^--[a-z-]+$/.test(k) || rest[i + 1] === undefined)
      throw Error("옵션은 --이름 값 형식으로 입력하세요.");
    if (Object.hasOwn(options, k)) throw Error("중복 옵션입니다.");
    options[k] = rest[++i];
  }
  const allowed = {
    profile: [],
    save: ["--input"],
    import: [],
    list: [],
    preview: [
      "--kind",
      "--experiences",
      "--projects",
      "--education",
      "--template",
      "--fields",
    ],
    generate: [
      "--kind",
      "--experiences",
      "--projects",
      "--education",
      "--template",
      "--fields",
    ],
    show: ["--id", "--format"],
  };
  if (!allowed[command]) {
    console.log(
      "AI 없이 한국어 문서 생성\n  node documents.mjs profile\n  node documents.mjs save --input confirmed-records.json  # { data, revision }; profile 출력 편집\n  node documents.mjs import  # CV 가져오기 제안, 저장 없음\n  node documents.mjs preview --kind resume\n  node documents.mjs generate --kind portfolio --projects project-1\n  node documents.mjs generate --kind career-description --experiences exp-1\n  node documents.mjs generate --kind employment-certificate-draft --experiences exp-1 --fields company,period,role\n  node documents.mjs list\n  node documents.mjs show --id ID --format pdf > document.pdf\n선택 ID 옵션 생략: 전체 선택. 빈 문자열: 선택 안 함. 템플릿: ko-standard, ko-compact.",
    );
    if (command && command !== "help") process.exitCode = 1;
    return;
  }
  for (const k of Object.keys(options))
    if (!allowed[command].includes(k)) throw Error(`허용되지 않은 옵션: ${k}`);
  let result;
  if (command === "profile") result = readDocumentProfile(root);
  else if (command === "save") {
    if (!options["--input"]) throw Error("--input 파일이 필요합니다.");
    const { data, revision } = JSON.parse(
      fs.readFileSync(options["--input"], "utf8"),
    );
    result = await saveDocumentProfile(root, data, revision);
  } else if (command === "import") result = importDocumentCv(root);
  else if (command === "list") result = listDocuments(root);
  else if (command === "show") {
    process.stdout.write(
      documentArtifact(root, options["--id"], options["--format"] || "pdf"),
    );
    return;
  } else {
    const request = { kind: options["--kind"] };
    for (const [k, field] of [
      ["--experiences", "experienceIds"],
      ["--projects", "projectIds"],
      ["--education", "educationIds"],
      ["--fields", "certificateFields"],
    ])
      if (options[k] !== undefined)
        request[field] = options[k].split(",").filter(Boolean);
    if (options["--template"]) request.template = options["--template"];
    result =
      command === "preview"
        ? await previewDocument(root, request)
        : await generateDocument(root, request);
    if (command === "preview") {
      process.stdout.write(result.html);
      return;
    }
  }
  console.log(JSON.stringify(result, null, 2));
}
if (isMainModule(import.meta.url))
  main().catch((e) => {
    console.error(`문서 작업 실패: ${e.message}`);
    process.exitCode = 1;
  });

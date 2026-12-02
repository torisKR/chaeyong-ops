// Browser and CLI share scan.mjs's filtering, dedup and canonical pipeline writer.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { getCareerOpsRoot } from "../path-resolver.mjs";
const executeFile = promisify(execFile);
const codeRoot = fileURLToPath(new URL("../", import.meta.url));
const inFlight = new Map();

export async function refreshPortalInbox({
  root = getCareerOpsRoot(),
  env = process.env,
  execute = executeFile,
} = {}) {
  const key = path.resolve(root);
  if (inFlight.has(key)) return inFlight.get(key);
  const task = runScan(key, env, execute);
  inFlight.set(key, task);
  try {
    return await task;
  } finally {
    if (inFlight.get(key) === task) inFlight.delete(key);
  }
}
async function runScan(root, env, execute) {
  let output;
  try {
    output = await execute(
      process.execPath,
      [path.join(codeRoot, "scan.mjs"), "--json", "--quiet"],
      {
        cwd: codeRoot,
        timeout: 240000,
        maxBuffer: 8 * 1024 * 1024,
        // A local refresh updates the inbox only. Never send messages to others.
        env: {
          ...env,
          CAREER_OPS_ROOT: root,
          SLACK_WEBHOOK_URL: "",
          DISCORD_WEBHOOK_URL: "",
          TELEGRAM_BOT_TOKEN: "",
          TELEGRAM_CHAT_ID: "",
        },
      },
    );
  } catch (error) {
    if (error.killed || error.signal || error.code !== 2)
      throw Error("공고 수집이 완료되지 않았습니다. 기존 공고는 보존됩니다.");
    // scan.mjs exits 2 for a partial scan, after saving successful sources.
    output = { stdout: error.stdout };
  }
  let receipt;
  try {
    receipt = JSON.parse(String(output.stdout));
  } catch {
    throw Error("공고 수집 결과를 읽을 수 없습니다.");
  }
  if (
    receipt?.version !== "careerops.scan.receipt@1" ||
    receipt.dry_run !== false ||
    !Array.isArray(receipt.errors) ||
    ["added", "found", "filtered", "duplicates", "scanned"].some(
      (k) => !Number.isSafeInteger(receipt[k]) || receipt[k] < 0,
    )
  )
    throw Error("공고 수집 결과가 올바르지 않습니다.");
  return { ...receipt, partial: receipt.errors.length > 0 };
}

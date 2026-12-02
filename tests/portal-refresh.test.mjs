import { test } from "node:test";
import assert from "node:assert/strict";
const service = await import("../lib/portal-refresh.mjs").catch(() => ({}));
const receipt = {
  version: "careerops.scan.receipt@1",
  found: 42,
  filtered: 30,
  duplicates: 2,
  added: 10,
  added_urls: [],
  scanned: 5,
  errors: [],
  dry_run: false,
};
test("portal refresh exposes the existing core scan with no AI CLI or notification side effects", async () => {
  assert.equal(typeof service.refreshPortalInbox, "function");
  let captured;
  const result = await service.refreshPortalInbox({
    root: "/fictional-root",
    env: { SLACK_WEBHOOK_URL: "must-not-send", CAREER_OPS_ROOT: "/other" },
    execute: async (file, args, opts) => {
      captured = { file, args, opts };
      return { stdout: JSON.stringify(receipt) };
    },
  });
  assert.equal(captured.file, process.execPath);
  assert.ok(captured.args[0].endsWith("/scan.mjs"));
  assert.deepEqual(captured.args.slice(1), ["--json", "--quiet"]);
  assert.equal(captured.opts.env.CAREER_OPS_ROOT, "/fictional-root");
  assert.equal(captured.opts.env.SLACK_WEBHOOK_URL, "");
  assert.equal(result.added, 10);
});
test("two refresh requests for the same root share one real scan", async () => {
  let finish,
    calls = 0;
  const gate = new Promise((resolve) => {
    finish = resolve;
  });
  const execute = async () => {
    calls++;
    await gate;
    return { stdout: JSON.stringify(receipt) };
  };
  const a = service.refreshPortalInbox({ root: "/coalesced-root", execute }),
    b = service.refreshPortalInbox({ root: "/coalesced-root", execute });
  finish();
  assert.deepEqual(await a, await b);
  assert.equal(calls, 1);
});
test("partial scan reports errors with committed additions and broken/terminated output never reports success", async () => {
  const partial = {
    ...receipt,
    errors: [{ company: "원티드", error: "HTTP 403" }],
  };
  const r = await service.refreshPortalInbox({
    root: "/partial-root",
    execute: async () => {
      const error = Error("exit 2");
      error.code = 2;
      error.stdout = JSON.stringify(partial);
      throw error;
    },
  });
  assert.equal(r.partial, true);
  assert.equal(r.added, 10);
  await assert.rejects(
    service.refreshPortalInbox({
      root: "/broken-root",
      execute: async () => ({ stdout: "not a scan receipt" }),
    }),
    /완료|결과/,
  );
  await assert.rejects(
    service.refreshPortalInbox({
      root: "/broken-root",
      execute: async () => ({
        stdout: JSON.stringify({ ...receipt, dry_run: true }),
      }),
    }),
    /미리보기|결과/,
  );
  await assert.rejects(
    service.refreshPortalInbox({
      root: "/broken-root",
      execute: async () => {
        const error = Error("killed");
        error.killed = true;
        error.stdout = JSON.stringify(receipt);
        throw error;
      },
    }),
    /완료/,
  );
});

import { test } from "node:test";
import assert from "node:assert/strict";
import wanted, { buildWantedApiUrl } from "../../providers/wanted.mjs";

const job = (id, position) => ({
  id,
  position,
  company: { name: "가상회사" },
  address: { location: "서울", district: "서초구" },
});
test("keyword searches use the search endpoint and query rather than ignored jobs keyword parameter", () => {
  const url = new URL(buildWantedApiUrl("백엔드", 50, 100));
  assert.equal(url.pathname, "/api/v4/search");
  assert.equal(url.searchParams.get("query"), "백엔드");
  assert.equal(url.searchParams.get("result_items"), "jobs");
  assert.equal(url.searchParams.get("offset"), "100");
  assert.equal(url.searchParams.get("keyword"), null);
  const listing = new URL(buildWantedApiUrl("", 50, 0));
  assert.equal(listing.pathname, "/api/v4/jobs");
  assert.equal(listing.searchParams.has("query"), false);
});
test("different Wanted keywords yield different results instead of repeating the latest global feed", async () => {
  const seen = [];
  const ctx = {
    sleep: async () => {},
    fetchJson: async (raw) => {
      const u = new URL(raw);
      seen.push(raw);
      if (u.pathname === "/api/v4/jobs")
        return { data: [job(1, "마케팅 담당자")], links: {} };
      return {
        data: {
          jobs:
            u.searchParams.get("query") === "백엔드"
              ? [job(2, "백엔드 개발자")]
              : [job(3, "풀스택 개발자")],
          companies: [],
        },
        links: {},
      };
    },
  };
  const backend = await wanted.fetch(
    { searchKeywords: "백엔드", max_pages: 2 },
    ctx,
  );
  const fullstack = await wanted.fetch(
    { searchKeywords: "풀스택", max_pages: 2 },
    ctx,
  );
  assert.deepEqual(
    backend.map((j) => j.title),
    ["백엔드 개발자"],
  );
  assert.deepEqual(
    fullstack.map((j) => j.title),
    ["풀스택 개발자"],
  );
  assert.equal(seen.length, 2);
});
test("search pagination reads nested jobs, keeps keyword and offset, and deduplicates URLs", async () => {
  const urls = [];
  const rows = await wanted.fetch(
    { searchKeywords: "Node.js", max_pages: 3 },
    {
      sleep: async () => {},
      fetchJson: async (raw) => {
        const u = new URL(raw);
        urls.push(u);
        return u.searchParams.get("offset") === "0"
          ? {
              data: {
                jobs: [job(10, "Node.js 개발자"), job(11, "서버 개발자")],
              },
              links: { next: "/api/v4/search?offset=50" },
            }
          : {
              data: {
                jobs: [job(11, "서버 개발자"), job(12, "백엔드 개발자")],
              },
              links: { next: null },
            };
      },
    },
  );
  assert.deepEqual(
    rows.map((r) => r.url),
    [10, 11, 12].map((id) => `https://www.wanted.co.kr/wd/${id}`),
  );
  assert.deepEqual(
    urls.map((u) => u.searchParams.get("offset")),
    ["0", "50"],
  );
  assert.ok(urls.every((u) => u.searchParams.get("query") === "Node.js"));
});
test("empty nested search results stop and a global listing response cannot masquerade as a keyword search", async () => {
  assert.deepEqual(
    await wanted.fetch(
      { searchKeywords: "NestJS" },
      {
        fetchJson: async () => ({
          data: { jobs: [] },
          links: { next: "unused" },
        }),
      },
    ),
    [],
  );
  await assert.rejects(
    wanted.fetch(
      { searchKeywords: "NestJS" },
      { fetchJson: async () => ({ data: [job(1, "무관한 공고")], links: {} }) },
    ),
    /jobs/,
  );
});

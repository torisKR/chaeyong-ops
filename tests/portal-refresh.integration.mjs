// Private local Next.js production server, real core scanner, no AI.
// Start: BUILD_DIST=.next-scan-verify npm start -- --port 3178 > data/scan-debug/test-server.log
import assert from 'node:assert/strict';
import fs from 'node:fs';
const origin=process.env.PORTAL_TEST_ORIGIN||'http://127.0.0.1:3178';
const token=fs.readFileSync(process.env.PORTAL_TEST_LOG||'data/scan-debug/test-server.log','utf8').match(/\/_session\?token=([a-f0-9]{64})/)?.[1];
assert.ok(token,'a launcher-owned private session is required');
const headers={Authorization:`Bearer ${token}`};
assert.equal((await fetch(`${origin}/api/portal-scan`,{method:'POST'})).status,401);
assert.equal((await fetch(`${origin}/api/portal-scan`,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({command:'bad',root:'/outside'})})).status,400);
const before=await(await fetch(`${origin}/api/pipeline`,{headers})).json();
assert.ok(before.inbox.length>5,'the original five-result inbox has been repaired');
const homepage=await(await fetch(origin,{headers})).text();assert.ok(homepage.includes('포털 공고 새로고침'));assert.ok(homepage.includes('지원 현황 / 공고함'));
const all=await(await fetch(`${origin}/pipeline?tab=ALL`,{headers})).text();assert.ok(all.includes('등록된 지원 내역이 없습니다'));
const refreshed=await fetch(`${origin}/api/portal-scan`,{method:'POST',headers});assert.equal(refreshed.status,200);const result=await refreshed.json();assert.equal(result.dry_run,false);assert.equal(result.partial,false);
const after=await(await fetch(`${origin}/api/pipeline`,{headers})).json();
assert.equal(after.applications.length,before.applications.length,'collecting jobs never fabricates application records');
assert.equal(after.inbox.length,before.inbox.length+result.added);
const urls=new Set(after.inbox.map(r=>r.url));assert.equal(urls.size,after.inbox.length);for(const row of before.inbox)assert.ok(urls.has(row.url),'prior inbox preserved');
console.log(JSON.stringify({authentication:'PASS',requestOptions:'rejected',homepageButton:'visible',applicationHistory:'accurate empty state',before:before.inbox.length,added:result.added,after:after.inbox.length,duplicateURLs:0,tracked:after.applications.length}));

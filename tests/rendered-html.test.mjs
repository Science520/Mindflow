import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

async function render(path = "/") {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(
    new Request(`http://localhost${path}`, { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("renders the MindFlow startup experience", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);
  const html = await response.text();
  assert.match(html, /<title>MindFlow AI · 个人精力与工作流主控台<\/title>/i);
  assert.match(html, /先说说现在/);
  assert.match(html, /开启今天/);
  assert.doesNotMatch(html, /codex-preview|Your site is taking shape|react-loading-skeleton/i);
});

test("renders the all-days memory archive", async () => {
  const response = await render("/archive");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /你的全部档案/);
  assert.match(html, /返回今天/);
});

test("ships persistent data contracts and no starter preview", async () => {
  const [schema, hosting, bootstrapRoute, appSource, weekRoute] = await Promise.all([
    readFile(new URL("../db/schema.ts", import.meta.url), "utf8"),
    readFile(new URL("../.openai/hosting.json", import.meta.url), "utf8"),
    readFile(new URL("../app/api/v1/bootstrap/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/MindflowApp.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/api/v1/schedule/week/route.ts", import.meta.url), "utf8"),
  ]);
  for (const table of [
    "tasks",
    "rest_preferences",
    "schedule_blocks",
    "device_activity_logs",
    "user_diaries",
    "user_profile_memory",
    "recordings",
    "diary_entries",
  ]) {
    assert.match(schema, new RegExp(table));
  }
  assert.match(hosting, /"d1": "DB"/);
  assert.match(hosting, /"r2": "AUDIO"/);
  assert.match(bootstrapRoute, /ensureDatabase/);
  assert.match(schema, /event_date|eventDate/);
  assert.match(schema, /batch_group_id|batchGroupId/);
  assert.match(weekRoute, /is_important = 1/);
  assert.match(appSource, /一周重要时间表/);
  assert.doesNotMatch(appSource, /任务判断试验台|今日时间线/);
  await assert.rejects(access(new URL("../app/_sites-preview/SkeletonPreview.tsx", import.meta.url)));
});

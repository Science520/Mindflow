import assert from "node:assert/strict";
import test from "node:test";
import { extractRuleCandidates, scheduleCandidates } from "../lib/task-harness-core.ts";

test("task harness ignores state-only speech", () => {
  assert.deepEqual(extractRuleCandidates("我今天有点累，也有一点焦虑。"), []);
});

test("task harness extracts explicit commitments with integer importance", () => {
  const tasks = extractRuleCandidates("今天必须回复导师邮件，30分钟。然后我想去散步15分钟。 ");
  assert.equal(tasks.length, 2);
  assert.match(tasks[0].title, /回复导师邮件/);
  assert.equal(tasks[0].estimatedMinutes, 30);
  assert.equal(tasks[0].importanceDots, 7);
  assert.equal(Number.isInteger(tasks[0].importanceDots), true);
  assert.equal(tasks[1].category, "rest");
});

test("task harness schedules after the current clock and avoids occupied blocks", () => {
  const [planned] = scheduleCandidates(
    [{ title: "回复邮件", category: "work", estimatedMinutes: 20, importanceDots: 6, appLink: null }],
    [{ start_time: "10:15", end_time: "10:45" }],
    "10:00",
  );
  assert.equal(planned.scheduledStartTime, "10:55");
  assert.equal(planned.scheduledEndTime, "11:15");
});

import assert from "node:assert/strict";
import test from "node:test";
import { extractRuleCandidates, scheduleCandidates } from "../lib/task-harness-core.ts";
import { weekDateKeys, weekStartDateKey } from "../lib/time.ts";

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
  assert.equal(tasks[0].isTrivial, false);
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

test("task harness batches low-load chores without exceeding switching buffer", () => {
  const planned = scheduleCandidates([
    { title: "回复邮件", category: "work", estimatedMinutes: 15, importanceDots: 4, appLink: null, isTrivial: true, isFixedTime: false, fixedDate: null, fixedStartTime: null },
    { title: "缴纳账单", category: "work", estimatedMinutes: 15, importanceDots: 4, appLink: null, isTrivial: true, isFixedTime: false, fixedDate: null, fixedStartTime: null },
  ], [], "09:00", "2026-09-11");
  assert.ok(planned[0].batchGroupId);
  assert.equal(planned[0].batchGroupId, planned[1].batchGroupId);
  assert.equal(planned[0].scheduledStartTime, "09:05");
  assert.equal(planned[1].scheduledStartTime, "09:22");
});

test("urgent short tasks are not placed into a chore batch", () => {
  const planned = scheduleCandidates([
    { title: "紧急确认", category: "work", estimatedMinutes: 10, importanceDots: 7, appLink: null, isTrivial: true, isFixedTime: false, fixedDate: null, fixedStartTime: null },
    { title: "回复消息", category: "work", estimatedMinutes: 10, importanceDots: 4, appLink: null, isTrivial: true, isFixedTime: false, fixedDate: null, fixedStartTime: null },
  ], [], "09:00", "2026-09-11");
  assert.equal(planned[0].batchGroupId, null);
  assert.equal(planned[1].batchGroupId, null);
});

test("fixed-time meetings keep their requested time and become important", () => {
  const [meeting] = scheduleCandidates([
    { title: "项目例会", category: "work", estimatedMinutes: 45, importanceDots: 6, appLink: null, isTrivial: false, isFixedTime: true, fixedDate: "2026-09-11", fixedStartTime: "15:00" },
  ], [], "09:00", "2026-09-11");
  assert.equal(meeting.scheduledStartTime, "15:00");
  assert.equal(meeting.scheduledEndTime, "15:45");
  assert.equal(meeting.isImportant, true);
});

test("week helpers normalize to Monday and return seven dates", () => {
  assert.equal(weekStartDateKey("2026-09-11"), "2026-09-07");
  assert.deepEqual(weekDateKeys("2026-09-11"), [
    "2026-09-07", "2026-09-08", "2026-09-09", "2026-09-10", "2026-09-11", "2026-09-12", "2026-09-13",
  ]);
});

import { createId, ensureDatabase, json, readJson } from "@/lib/db";

type SchedulePayload = {
  current_event?: string;
  current_schedule_state?: string;
  user_input_text?: string;
  active_tasks?: string[];
};

export async function POST(request: Request) {
  const payload = await readJson<SchedulePayload>(request);
  const database = await ensureDatabase();
  const input = payload.user_input_text?.trim() ?? "";
  const asksForRest = /(累|休息|搞不动|卡住|暂停|换一个|放松)/.test(input) || payload.current_event === "user_opened_game";
  const now = new Date();
  const start = now.toTimeString().slice(0, 5);
  const restEnd = new Date(now.getTime() + 20 * 60 * 1000).toTimeString().slice(0, 5);
  const focusEnd = new Date(now.getTime() + 80 * 60 * 1000).toTimeString().slice(0, 5);
  const activeId = payload.active_tasks?.[0] ?? null;
  const speech = asksForRest
    ? "没关系，当前任务先放下。我给你留出 20 分钟恢复，之后只接一个更轻的专注块。"
    : "我把接下来的安排收窄了：先完成当前最重要的一步，再决定是否继续。";

  const statements: D1PreparedStatement[] = [];
  if (asksForRest && activeId) {
    statements.push(
      database
        .prepare("UPDATE tasks SET status = 'hold', hold_reason = ?, gpt_feedback = ?, updated_at = ? WHERE id = ?")
        .bind("用户主动切换状态", speech, now.toISOString(), activeId),
    );
  }
  statements.push(
    database
      .prepare(`INSERT INTO schedule_blocks (
        id, task_id, title, block_type, start_time, end_time, status, created_at
      ) VALUES (?, NULL, ?, ?, ?, ?, 'active', ?)`) 
      .bind(createId("block"), asksForRest ? "无负担恢复时间" : "收窄后的专注块", asksForRest ? "rest" : "work", start, asksForRest ? restEnd : focusEnd, now.toISOString()),
  );
  await database.batch(statements);

  const updatedSchedule = await database
    .prepare("SELECT * FROM schedule_blocks ORDER BY start_time")
    .all();
  return json({
    speech_response: speech,
    updated_schedule: updatedSchedule.results,
    ui_action: asksForRest ? "ENTER_EYE_CARE_MODE" : "FOCUS_MODE",
  });
}

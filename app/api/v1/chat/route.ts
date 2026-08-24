import { createId, ensureDatabase, json, readJson } from "@/lib/db";
import { persistDetectedTasks } from "@/lib/task-harness";

export async function POST(request: Request) {
  const payload = await readJson<{ message?: string; active_task_id?: string | null }>(request);
  const message = payload.message?.trim();
  if (!message) return json({ error: "先告诉我你现在需要什么" }, { status: 400 });
  const database = await ensureDatabase();
  const now = new Date().toISOString();
  const wantsPause = /(暂停|挂起|卡住|搞不动|换一个)/.test(message);
  const wantsRest = /(累|休息|放松|护眼)/.test(message);
  const wantsMinimum = /(最小|一步|收窄|简单)/.test(message);
  let response = "我听到了。先不追赶完整计划，我们只看接下来最能减少阻力的一步。";
  let action = "REFRESH";
  const assistantMessageId = createId("message");

  const statements: D1PreparedStatement[] = [
    database
      .prepare("INSERT INTO chat_messages (id, role, content, created_at) VALUES (?, 'user', ?, ?)")
      .bind(createId("message"), message, now),
  ];

  if (wantsPause && payload.active_task_id) {
    response = "没关系，这项任务先由我挂着。我会保留原因，不让它变成一条刺眼的逾期提醒。";
    action = "TASK_HELD";
    statements.push(
      database
        .prepare("UPDATE tasks SET status = 'hold', hold_reason = ?, gpt_feedback = ?, updated_at = ? WHERE id = ?")
        .bind("用户在对话中主动暂停", response, now, payload.active_task_id),
    );
  } else if (wantsRest) {
    response = "可以。现在先给眼睛和注意力 12 分钟安静时间，我会把后面的工作块顺延，不需要补偿。";
    action = "ENTER_EYE_CARE_MODE";
  } else if (wantsMinimum) {
    const priority = await database
      .prepare("SELECT title FROM tasks WHERE status = 'pending' AND category = 'work' ORDER BY importance_score DESC LIMIT 1")
      .first<{ title: string }>();
    response = priority
      ? `下一步只做：打开「${priority.title}」需要的材料，并写下第一句。做到这里就可以重新决定。`
      : "下一步只写下一件事的第一句话。完成后再决定是否继续。";
    action = "FOCUS_MODE";
  }

  statements.push(
    database
      .prepare("INSERT INTO chat_messages (id, role, content, created_at) VALUES (?, 'assistant', ?, ?)")
      .bind(assistantMessageId, response, new Date(Date.now() + 1).toISOString()),
  );
  await database.batch(statements);
  const detection = await persistDetectedTasks(database, message, "文字对话");
  if (detection.createdTasks.length) {
    response = `${response} 另外识别到 ${detection.createdTasks.length} 个新任务，已经按当前时间放进今天的空档。`;
    await database.prepare("UPDATE chat_messages SET content = ? WHERE id = ?")
      .bind(response, assistantMessageId)
      .run();
  }
  return json({ response, action, created_tasks: detection.createdTasks, task_engine: detection.engine });
}

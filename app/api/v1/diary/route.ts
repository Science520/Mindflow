import { createId, ensureDatabase, json, readJson } from "@/lib/db";
import { localDateKey } from "@/lib/time";
import { persistDetectedTasks } from "@/lib/task-harness";

export async function PATCH(request: Request) {
  const payload = await readJson<{ user_written_content?: string; source?: string }>(request);
  const database = await ensureDatabase();
  const now = new Date().toISOString();
  const today = localDateKey();
  const content = payload.user_written_content ?? "";
  const summary = content.trim()
    ? "你在记录里把感受和行动分开了：先承认当前状态，再选择下一步。这让计划更像支持，而不是审判。"
    : "今天的记录还是空白。留一句现在的感受，也足够成为记忆。";
  const diaryId = `diary-${today}`;
  await database.batch([
    database.prepare(`INSERT INTO user_diaries (
      id, date, user_written_content, gpt_summary, cognitive_level, created_at, updated_at
    ) VALUES (?, ?, ?, ?, '状态已记录', ?, ?)
    ON CONFLICT(date) DO UPDATE SET
      user_written_content = excluded.user_written_content,
      gpt_summary = excluded.gpt_summary,
      updated_at = excluded.updated_at`)
      .bind(diaryId, today, content, summary, now, now),
    database.prepare(`INSERT INTO diary_entries (
      id, diary_id, date, entry_type, content, source, editable, created_at, updated_at
    ) VALUES (?, ?, ?, 'user_input', ?, ?, 0, ?, ?)`)
      .bind(createId("entry"), diaryId, today, content, payload.source || "diary_text", now, now),
    database.prepare(`INSERT INTO diary_entries (
      id, diary_id, date, entry_type, content, source, editable, created_at, updated_at
    ) VALUES (?, ?, ?, 'ai_summary', ?, 'system', 0, ?, ?)`)
      .bind(createId("entry"), diaryId, today, summary, now, now),
  ]);
  const detection = content.trim()
    ? await persistDetectedTasks(database, content, "文字日记")
    : { createdTasks: [], engine: "none" };
  const diary = await database.prepare("SELECT * FROM user_diaries WHERE date = ?").bind(today).first();
  return json({ diary, created_tasks: detection.createdTasks, task_engine: detection.engine });
}

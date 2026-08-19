import { createId, ensureDatabase, json, readJson } from "@/lib/db";
import { localDateKey } from "@/lib/time";

export async function POST(request: Request) {
  const payload = await readJson<{ content?: string; source?: string }>(request);
  const content = payload.content?.trim();
  if (!content) return json({ error: "记录内容不能为空" }, { status: 400 });

  const database = await ensureDatabase();
  const now = new Date().toISOString();
  const today = localDateKey();
  const diaryId = `diary-${today}`;
  await database.batch([
    database.prepare(`INSERT INTO user_diaries (id, date, cognitive_level, created_at, updated_at)
      VALUES (?, ?, '状态已记录', ?, ?)
      ON CONFLICT(date) DO UPDATE SET updated_at = excluded.updated_at`)
      .bind(diaryId, today, now, now),
    database.prepare(`INSERT INTO diary_entries (
      id, diary_id, date, entry_type, content, source, editable, created_at, updated_at
    ) VALUES (?, ?, ?, 'user_input', ?, ?, 0, ?, ?)`)
      .bind(createId("entry"), diaryId, today, content, payload.source || "startup_text", now, now),
  ]);
  return json({ status: "recorded" }, { status: 201 });
}

import { createId, ensureDatabase, json, readJson } from "@/lib/db";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ diaryId: string }> },
) {
  const { diaryId } = await params;
  const payload = await readJson<{ gpt_summary?: string }>(request);
  const summary = payload.gpt_summary?.trim();
  if (!summary) return json({ error: "归档内容不能为空" }, { status: 400 });
  const database = await ensureDatabase();
  const diary = await database.prepare("SELECT * FROM user_diaries WHERE id = ?").bind(diaryId).first<Record<string, unknown>>();
  if (!diary) return json({ error: "没有找到这天的档案" }, { status: 404 });
  const now = new Date().toISOString();
  await database.batch([
    database.prepare("UPDATE user_diaries SET gpt_summary = ?, updated_at = ? WHERE id = ?")
      .bind(summary, now, diaryId),
    database.prepare(`INSERT INTO diary_entries (
      id, diary_id, date, entry_type, content, source, editable, created_at, updated_at
    ) VALUES (?, ?, ?, 'ai_summary', ?, 'user_edit', 1, ?, ?)`)
      .bind(createId("entry"), diaryId, diary.date, summary, now, now),
  ]);
  const updated = await database.prepare("SELECT * FROM user_diaries WHERE id = ?").bind(diaryId).first();
  return json({ diary: updated });
}

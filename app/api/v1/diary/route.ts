import { ensureDatabase, json, readJson } from "@/lib/db";

export async function PATCH(request: Request) {
  const payload = await readJson<{ user_written_content?: string }>(request);
  const database = await ensureDatabase();
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const content = payload.user_written_content ?? "";
  const summary = content.trim()
    ? "你在记录里把感受和行动分开了：先承认当前状态，再选择下一步。这让计划更像支持，而不是审判。"
    : "今天的记录还是空白。留一句现在的感受，也足够成为记忆。";
  await database
    .prepare(`INSERT INTO user_diaries (
      id, date, user_written_content, gpt_summary, cognitive_level, created_at, updated_at
    ) VALUES (?, ?, ?, ?, '状态已记录', ?, ?)
    ON CONFLICT(date) DO UPDATE SET
      user_written_content = excluded.user_written_content,
      gpt_summary = excluded.gpt_summary,
      updated_at = excluded.updated_at`)
    .bind(`diary-${today}`, today, content, summary, now, now)
    .run();
  const diary = await database.prepare("SELECT * FROM user_diaries WHERE date = ?").bind(today).first();
  return json({ diary });
}

import { createId, ensureDatabase, json } from "@/lib/db";
import { localClock, localDateKey, minutesFromClock } from "@/lib/time";

async function finalizeTodayIfDue(database: D1Database) {
  const today = localDateKey();
  const sleepTask = await database
    .prepare(`SELECT scheduled_start_time FROM tasks
      WHERE category = 'sleep' AND status != 'completed' AND scheduled_start_time IS NOT NULL
      ORDER BY scheduled_start_time LIMIT 1`)
    .first<{ scheduled_start_time: string }>();
  const sleepMinutes = minutesFromClock(sleepTask?.scheduled_start_time);
  if (sleepMinutes === null) return { due: false, planned_at: null };
  const plannedMinutes = Math.max(0, sleepMinutes - 30);
  const plannedAt = `${String(Math.floor(plannedMinutes / 60)).padStart(2, "0")}:${String(plannedMinutes % 60).padStart(2, "0")}`;
  const nowMinutes = minutesFromClock(localClock()) ?? 0;
  if (nowMinutes < plannedMinutes) return { due: false, planned_at: plannedAt };

  const existing = await database
    .prepare("SELECT id FROM diary_entries WHERE date = ? AND entry_type = 'final_archive' LIMIT 1")
    .bind(today)
    .first();
  if (existing) return { due: true, planned_at: plannedAt };

  const diary = await database.prepare("SELECT * FROM user_diaries WHERE date = ?").bind(today).first<Record<string, unknown>>();
  if (!diary) return { due: true, planned_at: plannedAt };
  const entries = await database
    .prepare("SELECT content FROM diary_entries WHERE date = ? AND entry_type = 'user_input' ORDER BY created_at")
    .bind(today)
    .all<{ content: string }>();
  const fragments = (entries.results ?? []).map((entry) => entry.content.trim()).filter(Boolean);
  const source = fragments.length ? fragments.slice(-6).join("；") : String(diary.user_written_content || "今天没有留下更多文字，但这一天仍然被好好保存了。");
  const summary = `最终归档：${source.slice(0, 360)}${source.length > 360 ? "……" : ""}`;
  const now = new Date().toISOString();
  await database.batch([
    database.prepare("UPDATE user_diaries SET gpt_summary = ?, updated_at = ? WHERE id = ?")
      .bind(summary, now, diary.id),
    database.prepare(`INSERT INTO diary_entries (
      id, diary_id, date, entry_type, content, source, editable, created_at, updated_at
    ) VALUES (?, ?, ?, 'final_archive', ?, 'sleep_window', 1, ?, ?)`)
      .bind(createId("entry"), diary.id, today, summary, now, now),
  ]);
  return { due: true, planned_at: plannedAt };
}

export async function GET() {
  const database = await ensureDatabase();
  const finalization = await finalizeTodayIfDue(database);
  const [diaries, entries, recordings, settings] = await Promise.all([
    database.prepare("SELECT * FROM user_diaries ORDER BY date DESC").all(),
    database.prepare("SELECT * FROM diary_entries ORDER BY date DESC, created_at DESC").all(),
    database.prepare("SELECT * FROM recordings ORDER BY date DESC, created_at DESC").all(),
    database.prepare("SELECT key, value FROM user_settings").all<{ key: string; value: string }>(),
  ]);
  return json({
    diaries: diaries.results,
    entries: entries.results,
    recordings: recordings.results,
    settings: Object.fromEntries((settings.results ?? []).map((item) => [item.key, item.value])),
    finalization,
  });
}

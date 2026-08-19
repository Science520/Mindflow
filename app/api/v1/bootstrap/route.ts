import { ensureDatabase, json } from "@/lib/db";
import { localDateKey } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET() {
  const database = await ensureDatabase();
  const [tasks, preferences, schedule, diary, settings, messages, recordings] = await Promise.all([
    database
      .prepare(`SELECT * FROM tasks
        WHERE status != 'completed'
        ORDER BY scheduled_start_time IS NULL, scheduled_start_time, importance_score DESC`)
      .all(),
    database
      .prepare("SELECT * FROM rest_preferences ORDER BY effectiveness_score DESC, action_name")
      .all(),
    database
      .prepare("SELECT * FROM schedule_blocks ORDER BY start_time")
      .all(),
    database
      .prepare("SELECT * FROM user_diaries ORDER BY date DESC LIMIT 1")
      .first(),
    database.prepare("SELECT key, value FROM user_settings").all<{ key: string; value: string }>(),
    database
      .prepare("SELECT * FROM chat_messages ORDER BY created_at DESC LIMIT 8")
      .all(),
    database
      .prepare("SELECT * FROM recordings WHERE date = ? ORDER BY created_at DESC LIMIT 20")
      .bind(localDateKey())
      .all(),
  ]);

  return json({
    tasks: tasks.results,
    rest_preferences: preferences.results,
    schedule: schedule.results,
    diary,
    settings: Object.fromEntries((settings.results ?? []).map((entry: { key: string; value: string }) => [entry.key, entry.value])),
    messages: [...(messages.results ?? [])].reverse(),
    recordings: recordings.results,
    today_theme: "轻装上阵，留出呼吸",
  });
}

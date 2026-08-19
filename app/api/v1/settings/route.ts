import { ensureDatabase, json, readJson } from "@/lib/db";

export async function PATCH(request: Request) {
  const payload = await readJson<Record<string, string>>(request);
  const allowed = ["feedback_mode", "break_bias", "content_filter"];
  const database = await ensureDatabase();
  const now = new Date().toISOString();
  const statements = Object.entries(payload)
    .filter(([key]) => allowed.includes(key))
    .map(([key, value]) =>
      database
        .prepare(`INSERT INTO user_settings (key, value, updated_at) VALUES (?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
        .bind(key, value, now),
    );
  if (statements.length) await database.batch(statements);
  return json({ settings: payload });
}

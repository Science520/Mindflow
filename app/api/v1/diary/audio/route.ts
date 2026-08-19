import { createId, ensureDatabase, getRuntimeEnv, json } from "@/lib/db";

export async function POST(request: Request) {
  const form = await request.formData();
  const file = form.get("audio");
  if (!(file instanceof File)) return json({ error: "请上传音频文件" }, { status: 400 });
  if (file.size > 20 * 1024 * 1024) return json({ error: "音频不能超过 20MB" }, { status: 413 });

  const runtime = getRuntimeEnv();
  if (!runtime.AUDIO) return json({ error: "音频存储暂不可用" }, { status: 503 });
  const database = await ensureDatabase();
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const key = `diary/${today}/${createId("audio")}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
  await runtime.AUDIO.put(key, file.stream(), {
    httpMetadata: { contentType: file.type || "audio/mpeg" },
  });
  await database
    .prepare(`INSERT INTO user_diaries (id, date, raw_audio_path, raw_audio_name, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(date) DO UPDATE SET
        raw_audio_path = excluded.raw_audio_path,
        raw_audio_name = excluded.raw_audio_name,
        updated_at = excluded.updated_at`)
    .bind(`diary-${today}`, today, key, file.name, now, now)
    .run();
  return json({ status: "uploaded", path: key, name: file.name });
}

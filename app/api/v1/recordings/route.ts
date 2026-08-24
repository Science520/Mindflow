import { createId, ensureDatabase, getRuntimeEnv, json } from "@/lib/db";
import { localDateKey } from "@/lib/time";
import { persistDetectedTasks } from "@/lib/task-harness";

const validKinds = new Set(["startup", "diary", "chat"]);

export async function GET(request: Request) {
  const database = await ensureDatabase();
  const date = new URL(request.url).searchParams.get("date");
  const query = date
    ? database.prepare("SELECT * FROM recordings WHERE date = ? ORDER BY created_at DESC").bind(date)
    : database.prepare("SELECT * FROM recordings ORDER BY created_at DESC LIMIT 100");
  const recordings = await query.all();
  return json({ recordings: recordings.results });
}

export async function POST(request: Request) {
  const form = await request.formData();
  const file = form.get("audio");
  const kind = String(form.get("kind") || "diary");
  const transcript = String(form.get("transcript") || "").trim();
  const duration = Math.max(0, Math.round(Number(form.get("duration_seconds") || 0)));
  if (!(file instanceof File)) return json({ error: "没有收到录音" }, { status: 400 });
  if (!validKinds.has(kind)) return json({ error: "录音用途无效" }, { status: 400 });
  if (file.size > 20 * 1024 * 1024) return json({ error: "录音不能超过 20MB" }, { status: 413 });

  const runtime = getRuntimeEnv();
  if (!runtime.AUDIO) return json({ error: "录音存储暂不可用" }, { status: 503 });
  const database = await ensureDatabase();
  const now = new Date().toISOString();
  const today = localDateKey();
  const diaryId = `diary-${today}`;
  const recordingId = createId("recording");
  const extension = file.type.includes("ogg") ? "ogg" : file.type.includes("mp4") ? "m4a" : "webm";
  const safeName = `mindflow-${kind}-${today}-${recordingId.slice(-8)}.${extension}`;
  const key = `recordings/${today}/${recordingId}.${extension}`;
  await runtime.AUDIO.put(key, file.stream(), {
    httpMetadata: { contentType: file.type || "audio/webm" },
  });

  const statements: D1PreparedStatement[] = [
    database.prepare(`INSERT INTO user_diaries (id, date, cognitive_level, created_at, updated_at)
      VALUES (?, ?, '有新的语音记录', ?, ?)
      ON CONFLICT(date) DO UPDATE SET updated_at = excluded.updated_at`)
      .bind(diaryId, today, now, now),
    database.prepare(`INSERT INTO recordings (
      id, diary_id, date, kind, transcript, storage_path, file_name, mime_type, duration_seconds, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(recordingId, diaryId, today, kind, transcript || null, key, safeName, file.type || "audio/webm", duration, now),
  ];
  if (transcript) {
    statements.push(
      database.prepare(`INSERT INTO diary_entries (
        id, diary_id, date, entry_type, content, source, editable, created_at, updated_at
      ) VALUES (?, ?, ?, 'user_input', ?, ?, 0, ?, ?)`)
        .bind(createId("entry"), diaryId, today, transcript, `${kind}_voice`, now, now),
    );
  }
  if (kind === "diary" && transcript) {
    statements.push(
      database.prepare(`UPDATE user_diaries SET
        user_written_content = CASE
          WHEN user_written_content IS NULL OR user_written_content = '' THEN ?
          ELSE user_written_content || '\n' || ?
        END,
        updated_at = ? WHERE id = ?`)
        .bind(transcript, transcript, now, diaryId),
    );
  }
  await database.batch(statements);
  const detection = transcript
    ? await persistDetectedTasks(database, transcript, kind === "chat" ? "语音对话" : kind === "startup" ? "晨间语音" : "语音日记")
    : { createdTasks: [], engine: "none", analyzedCount: 0 };
  const recording = await database.prepare("SELECT * FROM recordings WHERE id = ?").bind(recordingId).first();
  return json({ recording, created_tasks: detection.createdTasks, task_engine: detection.engine }, { status: 201 });
}

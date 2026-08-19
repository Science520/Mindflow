import { ensureDatabase, getRuntimeEnv } from "@/lib/db";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ recordingId: string }> },
) {
  const { recordingId } = await params;
  const database = await ensureDatabase();
  const recording = await database
    .prepare("SELECT storage_path, mime_type FROM recordings WHERE id = ?")
    .bind(recordingId)
    .first<{ storage_path: string; mime_type: string }>();
  if (!recording) return Response.json({ error: "录音不存在" }, { status: 404 });
  const bucket = getRuntimeEnv().AUDIO;
  if (!bucket) return Response.json({ error: "录音存储暂不可用" }, { status: 503 });
  const object = await bucket.get(recording.storage_path);
  if (!object) return Response.json({ error: "录音文件不存在" }, { status: 404 });
  return new Response(object.body, {
    headers: {
      "Content-Type": object.httpMetadata?.contentType || recording.mime_type || "audio/webm",
      "Content-Length": String(object.size),
      "Cache-Control": "private, max-age=3600",
      "Accept-Ranges": "bytes",
    },
  });
}

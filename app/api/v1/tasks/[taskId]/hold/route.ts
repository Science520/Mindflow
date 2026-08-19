import { ensureDatabase, json, readJson } from "@/lib/db";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ taskId: string }> },
) {
  const { taskId } = await params;
  const payload = await readJson<{ reason?: string; gpt_feedback_text?: string }>(request);
  const database = await ensureDatabase();
  const reason = payload.reason?.trim() || "暂时缺少继续推进的条件";
  const feedback = payload.gpt_feedback_text?.trim() || `已经挂起：${reason}。条件齐全后我会把它重新放回合适的位置。`;
  const result = await database
    .prepare("UPDATE tasks SET status = 'hold', hold_reason = ?, gpt_feedback = ?, updated_at = ? WHERE id = ?")
    .bind(reason, feedback, new Date().toISOString(), taskId)
    .run();
  if (!result.meta.changes) return json({ error: "没有找到这项任务" }, { status: 404 });
  const mode = await database.prepare("SELECT value FROM user_settings WHERE key = 'feedback_mode'").first<{ value: string }>();
  const task = await database.prepare("SELECT * FROM tasks WHERE id = ?").bind(taskId).first();
  return json({ task, trigger_voice_popup: mode?.value === "active" });
}

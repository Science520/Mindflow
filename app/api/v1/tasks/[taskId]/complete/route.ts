import { clamp, ensureDatabase, json, readJson } from "@/lib/db";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ taskId: string }> },
) {
  const { taskId } = await params;
  const payload = await readJson<{ actual_minutes?: number }>(request);
  const database = await ensureDatabase();
  const task = await database
    .prepare("SELECT estimated_minutes FROM tasks WHERE id = ?")
    .bind(taskId)
    .first<{ estimated_minutes: number }>();
  if (!task) return json({ error: "没有找到这项任务" }, { status: 404 });

  const actualMinutes = clamp(Number(payload.actual_minutes ?? task.estimated_minutes), 1, 720);
  const speedRatio = Number((task.estimated_minutes / actualMinutes).toFixed(2));
  const now = new Date().toISOString();
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  await database.batch([
    database
      .prepare("UPDATE tasks SET status = 'completed', actual_minutes = ?, completed_at = ?, updated_at = ? WHERE id = ?")
      .bind(actualMinutes, now, now, taskId),
    database
      .prepare("UPDATE rest_logs SET post_work_speed_ratio = ? WHERE ended_at >= ?")
      .bind(speedRatio, hourAgo),
  ]);
  return json({ status: "completed", speed_ratio: speedRatio });
}

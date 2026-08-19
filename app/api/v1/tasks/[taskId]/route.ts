import { clamp, ensureDatabase, json, readJson } from "@/lib/db";

type TaskPatch = {
  title?: string;
  status?: "pending" | "in_progress" | "hold" | "completed";
  category?: "work" | "entertainment" | "rest" | "sleep";
  importance_dots?: number;
  estimated_minutes?: number;
  scheduled_start_time?: string | null;
  scheduled_end_time?: string | null;
  app_link?: string | null;
};

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ taskId: string }> },
) {
  const { taskId } = await params;
  const payload = await readJson<TaskPatch>(request);
  const database = await ensureDatabase();
  const current = await database.prepare("SELECT * FROM tasks WHERE id = ?").bind(taskId).first<Record<string, unknown>>();
  if (!current) return json({ error: "没有找到这项任务" }, { status: 404 });

  const dots = payload.importance_dots === undefined
    ? Number(current.importance_dots)
    : clamp(Math.round(Number(payload.importance_dots)), 1, 8);
  const status = payload.status ?? String(current.status);
  const now = new Date().toISOString();

  await database
    .prepare(`UPDATE tasks SET
      title = ?, category = ?, status = ?, importance_dots = ?, importance_score = ?,
      estimated_minutes = ?, scheduled_start_time = ?, scheduled_end_time = ?, app_link = ?,
      completed_at = ?, updated_at = ?
      WHERE id = ?`) 
    .bind(
      payload.title?.trim() || current.title,
      payload.category ?? current.category,
      status,
      dots,
      dots,
      payload.estimated_minutes === undefined
        ? current.estimated_minutes
        : clamp(Number(payload.estimated_minutes), 5, 480),
      payload.scheduled_start_time === undefined ? current.scheduled_start_time : payload.scheduled_start_time,
      payload.scheduled_end_time === undefined ? current.scheduled_end_time : payload.scheduled_end_time,
      payload.app_link === undefined ? current.app_link : payload.app_link,
      status === "completed" ? now : current.completed_at,
      now,
      taskId,
    )
    .run();

  const task = await database.prepare("SELECT * FROM tasks WHERE id = ?").bind(taskId).first();
  return json({ task });
}

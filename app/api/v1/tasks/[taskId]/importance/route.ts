import { clamp, ensureDatabase, json, readJson } from "@/lib/db";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ taskId: string }> },
) {
  const { taskId } = await params;
  const payload = await readJson<{ dots?: number }>(request);
  const dots = clamp(Math.round(Number(payload.dots ?? 4)), 1, 8);
  const database = await ensureDatabase();
  const result = await database
    .prepare("UPDATE tasks SET importance_dots = ?, importance_score = ?, updated_at = ? WHERE id = ?")
    .bind(dots, dots, new Date().toISOString(), taskId)
    .run();
  if (!result.meta.changes) return json({ error: "没有找到这项任务" }, { status: 404 });
  const task = await database.prepare("SELECT * FROM tasks WHERE id = ?").bind(taskId).first();
  return json({ task });
}

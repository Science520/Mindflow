import { clamp, createId, ensureDatabase, json, readJson } from "@/lib/db";

type TaskInput = {
  title?: string;
  category?: "work" | "entertainment" | "rest" | "sleep";
  importance_dots?: number;
  estimated_minutes?: number;
  scheduled_start_time?: string | null;
  scheduled_end_time?: string | null;
  app_link?: string | null;
};

export async function GET() {
  const database = await ensureDatabase();
  const tasks = await database
    .prepare("SELECT * FROM tasks ORDER BY importance_score DESC, created_at")
    .all();
  return json({ tasks: tasks.results });
}

export async function POST(request: Request) {
  const payload = await readJson<TaskInput>(request);
  const title = payload.title?.trim();
  if (!title) return json({ error: "任务名称不能为空" }, { status: 400 });

  const database = await ensureDatabase();
  const id = createId("task");
  const now = new Date().toISOString();
  const dots = clamp(Number(payload.importance_dots ?? 4), 1, 8);
  const category = payload.category ?? "work";
  const estimatedMinutes = clamp(Number(payload.estimated_minutes ?? 30), 5, 480);

  await database
    .prepare(`INSERT INTO tasks (
      id, title, category, status, importance_dots, importance_score,
      estimated_minutes, scheduled_start_time, scheduled_end_time, app_link,
      created_at, updated_at
    ) VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?)`) 
    .bind(
      id,
      title,
      category,
      dots,
      dots + 0.2,
      estimatedMinutes,
      payload.scheduled_start_time ?? null,
      payload.scheduled_end_time ?? null,
      payload.app_link ?? null,
      now,
      now,
    )
    .run();

  const task = await database.prepare("SELECT * FROM tasks WHERE id = ?").bind(id).first();
  return json({ task }, { status: 201 });
}

import { clamp, createId, ensureDatabase, json, readJson } from "@/lib/db";

type TaskInput = {
  title?: string;
  category?: "work" | "entertainment" | "rest" | "sleep";
  importance_dots?: number;
  estimated_minutes?: number;
  scheduled_start_time?: string | null;
  scheduled_end_time?: string | null;
  app_link?: string | null;
  event_date?: string;
  is_important?: boolean;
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
  const dots = clamp(Math.round(Number(payload.importance_dots ?? 4)), 1, 8);
  const category = payload.category ?? "work";
  const estimatedMinutes = clamp(Number(payload.estimated_minutes ?? 30), 5, 480);
  const eventDate = payload.event_date ?? null;
  if (eventDate && !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) return json({ error: "日期格式需要是 YYYY-MM-DD" }, { status: 400 });
  const isFixedTime = Boolean(payload.scheduled_start_time && payload.scheduled_end_time);

  const statements: D1PreparedStatement[] = [database.prepare(`INSERT INTO tasks (
      id, title, category, status, importance_dots, importance_score,
      estimated_minutes, scheduled_start_time, scheduled_end_time, app_link,
      is_fixed_time, fixed_date, fixed_start_time, created_at, updated_at
    ) VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(
      id,
      title,
      category,
      dots,
      dots,
      estimatedMinutes,
      payload.scheduled_start_time ?? null,
      payload.scheduled_end_time ?? null,
      payload.app_link ?? null,
      isFixedTime ? 1 : 0,
      eventDate,
      payload.scheduled_start_time ?? null,
      now,
      now,
    )];
  if (payload.scheduled_start_time && payload.scheduled_end_time) {
    statements.push(
      database.prepare(`INSERT INTO schedule_blocks (
        id, task_id, title, block_type, start_time, end_time, status, created_at, app_link,
        event_date, is_important
      ) VALUES (?, ?, ?, ?, ?, ?, 'upcoming', ?, ?, ?, ?)`)
        .bind(createId("block"), id, title, category, payload.scheduled_start_time, payload.scheduled_end_time, now, payload.app_link ?? null, eventDate, payload.is_important === false ? 0 : 1),
    );
  }
  await database.batch(statements);

  const task = await database.prepare("SELECT * FROM tasks WHERE id = ?").bind(id).first();
  return json({ task }, { status: 201 });
}

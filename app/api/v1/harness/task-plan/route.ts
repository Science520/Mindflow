import { ensureDatabase, json, readJson } from "@/lib/db";
import { persistDetectedTasks } from "@/lib/task-harness";

export async function POST(request: Request) {
  const payload = await readJson<{ text?: string; source?: string }>(request);
  const text = payload.text?.trim();
  if (!text) return json({ error: "需要一段用于判断任务的文字" }, { status: 400 });
  const database = await ensureDatabase();
  const result = await persistDetectedTasks(database, text, payload.source || "harness 测试");
  return json({
    created_tasks: result.createdTasks,
    task_engine: result.engine,
    analyzed_count: result.analyzedCount,
  });
}

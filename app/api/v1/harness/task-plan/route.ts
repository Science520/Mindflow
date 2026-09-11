import { ensureDatabase, json, readJson } from "@/lib/db";
import { analyzeTaskText, persistDetectedTasks } from "@/lib/task-harness";
import { localClock } from "@/lib/time";

export async function POST(request: Request) {
  const payload = await readJson<{ text?: string; source?: string; dry_run?: boolean }>(request);
  const text = payload.text?.trim();
  if (!text) return json({ error: "需要一段用于判断任务的文字" }, { status: 400 });
  if (payload.dry_run === true) {
    const result = await analyzeTaskText(text, localClock());
    return json({ created_tasks: [], candidates: result.candidates, engine: result.engine, analyzed_count: result.candidates.length });
  }
  const database = await ensureDatabase();
  const result = await persistDetectedTasks(database, text, payload.source || "harness 测试");
  return json({
    created_tasks: result.createdTasks,
    engine: result.engine,
    analyzed_count: result.analyzedCount,
  });
}

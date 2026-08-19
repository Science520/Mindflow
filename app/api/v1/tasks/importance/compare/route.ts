import { clamp, ensureDatabase, json, readJson } from "@/lib/db";

type ComparePayload = {
  target_task_id?: string;
  benchmark_task_id?: string;
  user_context_input?: string;
};

export async function POST(request: Request) {
  const payload = await readJson<ComparePayload>(request);
  if (!payload.target_task_id || !payload.benchmark_task_id) {
    return json({ error: "需要选择当前任务和比较基准" }, { status: 400 });
  }

  const database = await ensureDatabase();
  const [target, benchmark] = await Promise.all([
    database.prepare("SELECT * FROM tasks WHERE id = ?").bind(payload.target_task_id).first<Record<string, unknown>>(),
    database.prepare("SELECT * FROM tasks WHERE id = ?").bind(payload.benchmark_task_id).first<Record<string, unknown>>(),
  ]);
  if (!target || !benchmark) return json({ error: "比较的任务不存在" }, { status: 404 });

  const context = payload.user_context_input?.trim() ?? "";
  const benchmarkDots = Number(benchmark.importance_dots ?? 5);
  const lowerSignal = /(不急|没那么重要|可以晚点|低于|次要)/.test(context);
  const highSignal = /(明天|今天|截止|客户|导师|交付|更紧急|更重要|必须)/.test(context);
  const delta = lowerSignal ? -1 : highSignal ? 1 : 1;
  const dots = clamp(benchmarkDots + delta, 1, 8);
  const sameBand = await database
    .prepare(`SELECT COUNT(*) AS count FROM tasks
      WHERE id != ? AND status != 'completed' AND importance_score >= ? AND importance_score < ?`)
    .bind(payload.target_task_id, dots, dots + 1)
    .first<{ count: number }>();
  const score = (sameBand?.count ?? 0) > 0
    ? Number(clamp(dots + Math.min(0.1 * Number(sameBand?.count ?? 1), 0.9), 1, 8.9).toFixed(1))
    : dots;
  const summary = lowerSignal
    ? `根据你的上下文，“${String(target.title)}”暂时低于“${String(benchmark.title)}”。`
    : `根据你的上下文，“${String(target.title)}”对近期结果影响更直接。`;

  await database
    .prepare("UPDATE tasks SET importance_dots = ?, importance_score = ?, gpt_feedback = ?, updated_at = ? WHERE id = ?")
    .bind(dots, score, summary, new Date().toISOString(), payload.target_task_id)
    .run();
  const reordered = await database
    .prepare("SELECT id FROM tasks WHERE status != 'completed' ORDER BY importance_score DESC")
    .all<{ id: string }>();
  const updatedTask = await database.prepare("SELECT * FROM tasks WHERE id = ?").bind(payload.target_task_id).first();

  return json({
    target_task_id: payload.target_task_id,
    new_importance_score: score,
    comparison_summary: summary,
    reordered_task_list: (reordered.results ?? []).map((task: { id: string }) => task.id),
    task: updatedTask,
  });
}

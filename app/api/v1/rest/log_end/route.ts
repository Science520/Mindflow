import { clamp, createId, ensureDatabase, json, readJson } from "@/lib/db";

export async function POST(request: Request) {
  const payload = await readJson<{ rest_action?: string; recovery_score?: number }>(request);
  const restAction = payload.rest_action?.trim();
  if (!restAction) return json({ error: "缺少休息项目" }, { status: 400 });
  const recoveryScore = clamp(Number(payload.recovery_score ?? 3), 1, 5);
  const database = await ensureDatabase();
  const now = new Date().toISOString();
  await database.batch([
    database
      .prepare("INSERT INTO rest_logs (id, rest_action, recovery_score, ended_at) VALUES (?, ?, ?, ?)")
      .bind(createId("restlog"), restAction, recoveryScore, now),
    database
      .prepare(`UPDATE rest_preferences
        SET effectiveness_score = ROUND((effectiveness_score * usage_count + ?) / (usage_count + 1), 2),
            usage_count = usage_count + 1,
            updated_at = ?
        WHERE action_name = ?`)
      .bind(recoveryScore, now, restAction),
  ]);
  return json({ status: "success", message: "已记录恢复感受，并开始观察下一小时的工作衔接。" });
}

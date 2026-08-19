import { clamp, ensureDatabase, json, readJson } from "@/lib/db";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ preferenceId: string }> },
) {
  const { preferenceId } = await params;
  const payload = await readJson<{
    user_preference?: "like" | "dislike" | "neutral";
    effectiveness_score?: number;
  }>(request);
  const database = await ensureDatabase();
  const current = await database
    .prepare("SELECT * FROM rest_preferences WHERE id = ?")
    .bind(preferenceId)
    .first<Record<string, unknown>>();
  if (!current) return json({ error: "没有找到这个休息项目" }, { status: 404 });
  await database
    .prepare("UPDATE rest_preferences SET user_preference = ?, effectiveness_score = ?, updated_at = ? WHERE id = ?")
    .bind(
      payload.user_preference ?? current.user_preference,
      payload.effectiveness_score === undefined
        ? current.effectiveness_score
        : clamp(Number(payload.effectiveness_score), 1, 5),
      new Date().toISOString(),
      preferenceId,
    )
    .run();
  const preference = await database.prepare("SELECT * FROM rest_preferences WHERE id = ?").bind(preferenceId).first();
  return json({ preference });
}

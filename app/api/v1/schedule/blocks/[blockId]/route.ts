import { ensureDatabase, json, readJson } from "@/lib/db";

type BlockPatch = {
  title?: string;
  block_type?: "work" | "entertainment" | "rest" | "sleep";
  start_time?: string;
  end_time?: string;
  app_link?: string | null;
};

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ blockId: string }> },
) {
  const { blockId } = await params;
  const payload = await readJson<BlockPatch>(request);
  const database = await ensureDatabase();
  const current = await database.prepare("SELECT * FROM schedule_blocks WHERE id = ?").bind(blockId).first<Record<string, unknown>>();
  if (!current) return json({ error: "没有找到这个时间块" }, { status: 404 });
  const title = payload.title?.trim() || String(current.title);
  const blockType = payload.block_type || String(current.block_type);
  const startTime = payload.start_time || String(current.start_time);
  const endTime = payload.end_time || String(current.end_time);
  const appLink = payload.app_link === undefined ? current.app_link : payload.app_link?.trim() || null;
  if (startTime >= endTime) return json({ error: "结束时间需要晚于开始时间" }, { status: 400 });
  const now = new Date().toISOString();
  const statements: D1PreparedStatement[] = [
    database.prepare(`UPDATE schedule_blocks SET title = ?, block_type = ?, start_time = ?, end_time = ?, app_link = ? WHERE id = ?`)
      .bind(title, blockType, startTime, endTime, appLink, blockId),
  ];
  if (current.task_id) {
    statements.push(
      database.prepare(`UPDATE tasks SET title = ?, category = ?, scheduled_start_time = ?, scheduled_end_time = ?, app_link = ?, updated_at = ? WHERE id = ?`)
        .bind(title, blockType, startTime, endTime, appLink, now, current.task_id),
    );
  }
  await database.batch(statements);
  const block = await database.prepare("SELECT * FROM schedule_blocks WHERE id = ?").bind(blockId).first();
  return json({ block });
}

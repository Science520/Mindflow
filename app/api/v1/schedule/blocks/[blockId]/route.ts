import { ensureDatabase, json, readJson } from "@/lib/db";

type BlockPatch = {
  title?: string;
  block_type?: "work" | "entertainment" | "rest" | "sleep";
  start_time?: string;
  end_time?: string;
  app_link?: string | null;
  event_date?: string;
  is_important?: boolean;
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
  const eventDate = payload.event_date || String(current.event_date || "");
  const isImportant = payload.is_important === undefined ? Boolean(current.is_important) : payload.is_important;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) return json({ error: "日期格式需要是 YYYY-MM-DD" }, { status: 400 });
  if (startTime >= endTime) return json({ error: "结束时间需要晚于开始时间" }, { status: 400 });
  const now = new Date().toISOString();
  const statements: D1PreparedStatement[] = [
    database.prepare(`UPDATE schedule_blocks SET title = ?, block_type = ?, start_time = ?, end_time = ?, app_link = ?, event_date = ?, is_important = ? WHERE id = ?`)
      .bind(title, blockType, startTime, endTime, appLink, eventDate, isImportant ? 1 : 0, blockId),
  ];
  if (current.task_id) {
    statements.push(
      database.prepare(`UPDATE tasks SET title = ?, category = ?, scheduled_start_time = ?, scheduled_end_time = ?,
        app_link = ?, is_fixed_time = 1, fixed_date = ?, fixed_start_time = ?, updated_at = ? WHERE id = ?`)
        .bind(title, blockType, startTime, endTime, appLink, eventDate, startTime, now, current.task_id),
    );
  }
  await database.batch(statements);
  const block = await database.prepare("SELECT * FROM schedule_blocks WHERE id = ?").bind(blockId).first();
  return json({ block });
}

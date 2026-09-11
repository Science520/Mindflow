import { ensureDatabase, json } from "@/lib/db";
import { localDateKey, weekDateKeys } from "@/lib/time";

type WeekBlock = {
  id: string;
  task_id: string | null;
  title: string;
  block_type: "work" | "entertainment" | "rest" | "sleep";
  start_time: string;
  end_time: string;
  app_link: string | null;
  status: string;
  event_date: string;
  is_important: number | boolean;
  batch_group_id: string | null;
};

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requested = new URL(request.url).searchParams.get("start") || localDateKey();
  let dates: string[];
  try {
    dates = weekDateKeys(requested);
  } catch {
    return json({ error: "start 需要是合法的 YYYY-MM-DD 日期" }, { status: 400 });
  }
  const database = await ensureDatabase();
  const result = await database.prepare(`SELECT schedule_blocks.*,
      COALESCE(schedule_blocks.app_link, tasks.app_link) AS app_link
    FROM schedule_blocks
    LEFT JOIN tasks ON tasks.id = schedule_blocks.task_id
    WHERE schedule_blocks.event_date BETWEEN ? AND ?
      AND schedule_blocks.is_important = 1
    ORDER BY schedule_blocks.event_date, schedule_blocks.start_time`)
    .bind(dates[0], dates[6])
    .all<WeekBlock>();
  const blocks = result.results || [];
  return json({
    week_start: dates[0],
    week_end: dates[6],
    days: dates.map((date, index) => ({
      date,
      weekday: index + 1,
      blocks: blocks.filter((block) => block.event_date === date).map((block) => ({ ...block, is_important: Boolean(block.is_important) })),
    })),
  });
}

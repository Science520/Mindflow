import { ensureDatabase, json } from "@/lib/db";

export async function GET() {
  const database = await ensureDatabase();
  const current = await database
    .prepare("SELECT title, status FROM tasks WHERE status IN ('in_progress', 'hold') ORDER BY status = 'in_progress' DESC LIMIT 1")
    .first<{ title: string; status: string }>();
  const suggestions = current?.status === "hold"
    ? [
        { label: "检查挂起条件", action_text: `帮我看看「${current.title}」还缺什么材料` },
        { label: "改做轻任务", action_text: "现在注意力不太够，帮我换成一件更轻的事" },
        { label: "重排重要度", action_text: "我想重新比较两件事情的重要度" },
      ]
    : [
        { label: "暂停当前任务", action_text: "当前任务有点卡，先帮我挂起并安排休息" },
        { label: "调整休息计划", action_text: "今天有点累，接下来想做点轻松的休息" },
        { label: "只保留下一步", action_text: "把接下来的安排缩成最小可执行的一步" },
      ];
  return json({ suggestions });
}

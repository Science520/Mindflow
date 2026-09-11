import { createId, getRuntimeEnv } from "@/lib/db";
import { localClock, localDateKey } from "@/lib/time";
import {
  extractRuleCandidates,
  HarnessCategory,
  normalizeTaskTitle,
  scheduleCandidates,
  TaskCandidate,
} from "@/lib/task-harness-core";

const MODEL = "gpt-5.6-luna";
const categories = new Set<HarnessCategory>(["work", "entertainment", "rest", "sleep"]);

type OpenAIResponse = {
  output?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
};

function responseText(response: OpenAIResponse) {
  return response.output
    ?.flatMap((item) => item.content || [])
    .filter((item) => item.type === "output_text")
    .map((item) => item.text || "")
    .join("") || "";
}

function sanitizeCandidates(value: unknown): TaskCandidate[] {
  if (!value || typeof value !== "object" || !("tasks" in value) || !Array.isArray(value.tasks)) return [];
  return value.tasks.flatMap((task) => {
    if (!task || typeof task !== "object") return [];
    const item = task as Record<string, unknown>;
    const title = String(item.title || "").trim().slice(0, 60);
    const category = String(item.category || "work") as HarnessCategory;
    if (title.length < 2 || !categories.has(category)) return [];
    return [{
      title,
      category,
      estimatedMinutes: Math.max(5, Math.min(240, Math.round(Number(item.estimated_minutes) || 30))),
      importanceDots: Math.max(1, Math.min(8, Math.round(Number(item.importance_dots) || 4))),
      appLink: typeof item.app_link === "string" && item.app_link.trim() ? item.app_link.trim() : null,
      isTrivial: item.is_trivial === true,
      isFixedTime: item.is_fixed_time === true,
      fixedDate: typeof item.fixed_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.fixed_date) ? item.fixed_date : null,
      fixedStartTime: typeof item.fixed_start_time === "string" && /^\d{2}:\d{2}$/.test(item.fixed_start_time) ? item.fixed_start_time : null,
    }];
  }).slice(0, 6);
}

async function extractWithModel(text: string, clock: string) {
  const apiKey = getRuntimeEnv().OPENAI_API_KEY;
  if (!apiKey) return null;
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      reasoning: { effort: "none" },
      store: false,
      max_output_tokens: 800,
      instructions: `你是 MindFlow 的任务抽取器。当前中国标准时间为 ${clock}。只提取用户明确承诺、计划或要求执行的新任务；情绪、状态、已经完成的事和一般聊天不是任务。标题要简短，时间估计务实，重要度必须是 1 到 8 的整数。is_trivial 仅用于低认知负荷、可集中处理且不超过 20 分钟的简单工作；会议、课程、预约、休息、娱乐、睡眠和重要度 6-8 的任务必须为 false。用户明确说出日期或时刻时设置固定时间。`,
      input: text,
      text: {
        format: {
          type: "json_schema",
          name: "mindflow_task_extraction",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              tasks: {
                type: "array",
                maxItems: 6,
                items: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    title: { type: "string" },
                    category: { type: "string", enum: ["work", "entertainment", "rest", "sleep"] },
                    estimated_minutes: { type: "integer", minimum: 5, maximum: 240 },
                    importance_dots: { type: "integer", minimum: 1, maximum: 8 },
                    app_link: { type: ["string", "null"] },
                    is_trivial: { type: "boolean" },
                    is_fixed_time: { type: "boolean" },
                    fixed_date: { type: ["string", "null"], pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
                    fixed_start_time: { type: ["string", "null"], pattern: "^\\d{2}:\\d{2}$" },
                  },
                  required: ["title", "category", "estimated_minutes", "importance_dots", "app_link", "is_trivial", "is_fixed_time", "fixed_date", "fixed_start_time"],
                },
              },
            },
            required: ["tasks"],
          },
        },
      },
    }),
  });
  if (!response.ok) throw new Error(`OpenAI task extraction failed: ${response.status}`);
  const payload = await response.json() as OpenAIResponse;
  return sanitizeCandidates(JSON.parse(responseText(payload)));
}

export async function analyzeTaskText(text: string, clock = localClock()) {
  try {
    const modelTasks = await extractWithModel(text, clock);
    if (modelTasks) return { candidates: modelTasks, engine: MODEL };
  } catch {
    // The deterministic path keeps task capture working when the model or network is unavailable.
  }
  return { candidates: extractRuleCandidates(text), engine: "local-rules" };
}

export async function persistDetectedTasks(
  database: D1Database,
  text: string,
  source: string,
) {
  const clock = localClock();
  const date = localDateKey();
  const [existingTasks, existingBlocks] = await Promise.all([
    database.prepare("SELECT title FROM tasks WHERE status != 'completed'").all<{ title: string }>(),
    database.prepare("SELECT start_time, end_time, event_date FROM schedule_blocks").all<{ start_time: string; end_time: string; event_date: string | null }>(),
  ]);
  const existingTitles = new Set((existingTasks.results || []).map((task) => normalizeTaskTitle(task.title)));
  const analyzed = await analyzeTaskText(text, clock);
  const unique = analyzed.candidates.filter((candidate) => {
    const normalized = normalizeTaskTitle(candidate.title);
    if (!normalized || existingTitles.has(normalized)) return false;
    existingTitles.add(normalized);
    return true;
  });
  const planned = scheduleCandidates(unique, existingBlocks.results || [], clock, date);
  const now = new Date().toISOString();
  const createdIds: string[] = [];
  const statements: D1PreparedStatement[] = [];
  const batchIds = new Map<string, string>();

  for (const task of planned) {
    const taskId = createId("task");
    const batchGroupId = task.batchGroupId
      ? batchIds.get(task.batchGroupId) || (() => { const id = createId("batch"); batchIds.set(task.batchGroupId!, id); return id; })()
      : null;
    createdIds.push(taskId);
    statements.push(
      database.prepare(`INSERT INTO tasks (
        id, title, category, status, gpt_feedback, app_link, importance_dots, importance_score,
        estimated_minutes, scheduled_start_time, scheduled_end_time, is_trivial, is_fixed_time,
        fixed_date, fixed_start_time, batch_group_id, created_at, updated_at
      ) VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(
          taskId,
          task.title,
          task.category,
          task.batchGroupId
            ? `从${source}识别，已和同类琐事集中安排，减少任务切换（${analyzed.engine}）。`
            : `从${source}识别，并根据预估 ${task.estimatedMinutes} 分钟安排空档（${analyzed.engine}）。`,
          task.appLink,
          task.importanceDots,
          task.importanceDots,
          task.estimatedMinutes,
          task.scheduledStartTime,
          task.scheduledEndTime,
          task.isTrivial ? 1 : 0,
          task.isFixedTime ? 1 : 0,
          task.fixedDate,
          task.fixedStartTime,
          batchGroupId,
          now,
          now,
        ),
    );
    if (task.scheduledStartTime && task.scheduledEndTime) {
      statements.push(
        database.prepare(`INSERT INTO schedule_blocks (
          id, task_id, title, block_type, start_time, end_time, status, created_at, app_link,
          event_date, is_important, batch_group_id
        ) VALUES (?, ?, ?, ?, ?, ?, 'upcoming', ?, ?, ?, ?, ?)`)
          .bind(createId("block"), taskId, task.title, task.category, task.scheduledStartTime, task.scheduledEndTime, now, task.appLink, task.eventDate, task.isImportant ? 1 : 0, batchGroupId),
      );
    }
  }
  if (statements.length) await database.batch(statements);
  const createdTasks = createdIds.length
    ? (await database.prepare(`SELECT * FROM tasks WHERE id IN (${createdIds.map(() => "?").join(",")}) ORDER BY scheduled_start_time`).bind(...createdIds).all()).results || []
    : [];
  return { createdTasks, engine: analyzed.engine, analyzedCount: analyzed.candidates.length };
}

export function taskHarnessModel() {
  return { model: MODEL, enabled: Boolean(getRuntimeEnv().OPENAI_API_KEY) };
}

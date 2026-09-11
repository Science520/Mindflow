import { env } from "cloudflare:workers";
import { localDateKey } from "@/lib/time";

type MindflowEnv = {
  DB: D1Database;
  AUDIO?: R2Bucket;
  OPENAI_API_KEY?: string;
};

const schemaStatements = [
  `CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    category TEXT NOT NULL CHECK(category IN ('work', 'entertainment', 'rest', 'sleep')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'in_progress', 'hold', 'completed')),
    hold_reason TEXT,
    gpt_feedback TEXT,
    app_link TEXT,
    importance_dots INTEGER NOT NULL DEFAULT 4 CHECK(importance_dots BETWEEN 1 AND 8),
    importance_score REAL NOT NULL DEFAULT 5.0,
    estimated_minutes INTEGER NOT NULL DEFAULT 30,
    actual_minutes INTEGER NOT NULL DEFAULT 0,
    scheduled_start_time TEXT,
    scheduled_end_time TEXT,
    is_trivial INTEGER NOT NULL DEFAULT 0,
    is_fixed_time INTEGER NOT NULL DEFAULT 0,
    fixed_date TEXT,
    fixed_start_time TEXT,
    batch_group_id TEXT,
    completed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS rest_preferences (
    id TEXT PRIMARY KEY,
    action_name TEXT NOT NULL,
    user_preference TEXT NOT NULL DEFAULT 'neutral' CHECK(user_preference IN ('like', 'dislike', 'neutral')),
    effectiveness_score REAL NOT NULL DEFAULT 3.0,
    usage_count INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS rest_logs (
    id TEXT PRIMARY KEY,
    rest_action TEXT NOT NULL,
    recovery_score INTEGER,
    post_work_speed_ratio REAL NOT NULL DEFAULT 1.0,
    ended_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS schedule_blocks (
    id TEXT PRIMARY KEY,
    task_id TEXT,
    title TEXT NOT NULL,
    block_type TEXT NOT NULL CHECK(block_type IN ('work', 'entertainment', 'rest', 'sleep')),
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    app_link TEXT,
    event_date TEXT,
    is_important INTEGER NOT NULL DEFAULT 0,
    batch_group_id TEXT,
    status TEXT NOT NULL DEFAULT 'upcoming',
    created_at TEXT NOT NULL,
    FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE SET NULL
  )`,
  `CREATE TABLE IF NOT EXISTS device_activity_logs (
    id TEXT PRIMARY KEY,
    device_id TEXT,
    device_type TEXT NOT NULL CHECK(device_type IN ('pc', 'mobile')),
    platform TEXT,
    app_name TEXT NOT NULL,
    package_name TEXT,
    category TEXT,
    duration_seconds INTEGER,
    is_stray INTEGER NOT NULL DEFAULT 0,
    timestamp TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS user_diaries (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL UNIQUE,
    user_written_content TEXT,
    raw_audio_path TEXT,
    raw_audio_name TEXT,
    gpt_summary TEXT,
    cognitive_level TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS recordings (
    id TEXT PRIMARY KEY,
    diary_id TEXT NOT NULL,
    date TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('startup', 'diary', 'chat')),
    transcript TEXT,
    storage_path TEXT NOT NULL,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY(diary_id) REFERENCES user_diaries(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS diary_entries (
    id TEXT PRIMARY KEY,
    diary_id TEXT NOT NULL,
    date TEXT NOT NULL,
    entry_type TEXT NOT NULL CHECK(entry_type IN ('user_input', 'ai_summary', 'final_archive')),
    content TEXT NOT NULL,
    source TEXT NOT NULL,
    editable INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(diary_id) REFERENCES user_diaries(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS user_profile_memory (
    id TEXT PRIMARY KEY,
    key TEXT NOT NULL UNIQUE,
    value TEXT,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS user_settings (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  "CREATE INDEX IF NOT EXISTS idx_tasks_status_importance ON tasks(status, importance_score DESC)",
  "CREATE INDEX IF NOT EXISTS idx_tasks_schedule ON tasks(scheduled_start_time, scheduled_end_time)",
  "CREATE INDEX IF NOT EXISTS idx_schedule_blocks_start ON schedule_blocks(start_time)",
  "CREATE INDEX IF NOT EXISTS idx_device_activity_timestamp ON device_activity_logs(timestamp DESC)",
  "CREATE INDEX IF NOT EXISTS idx_chat_messages_created ON chat_messages(created_at DESC)",
  "CREATE INDEX IF NOT EXISTS idx_recordings_date_created ON recordings(date, created_at DESC)",
  "CREATE INDEX IF NOT EXISTS idx_recordings_diary ON recordings(diary_id)",
  "CREATE INDEX IF NOT EXISTS idx_diary_entries_date_created ON diary_entries(date, created_at DESC)",
  "CREATE INDEX IF NOT EXISTS idx_diary_entries_diary ON diary_entries(diary_id)",
];

const initialTasks = [
  ["task-plan", "整理 MindFlow 交付方案", "work", "in_progress", null, "先完成数据流，再做视觉收尾。", "https://www.notion.so", 7, 7, 90, "08:40", "10:10"],
  ["task-mail", "回复导师关于数据图的邮件", "work", "hold", "等待最终统计图", "我已经把这件事挂起；图表到位后会重新排入最前。", "mailto:", 8, 8, 20, "10:20", "10:40"],
  ["task-review", "复盘下午的认知实验", "work", "pending", null, "材料齐全，适合在午休后安排一个完整专注块。", null, 6, 6, 50, "14:00", "14:50"],
  ["task-podcast", "闭眼听 12 分钟英文播客", "rest", "pending", null, "减少视觉输入，让注意力慢慢回到身体。", "https://www.npr.org/podcasts", 4, 4, 12, "10:45", "10:57"],
  ["task-walk", "午后散步，不带手机", "rest", "pending", null, "最近散步后的工作衔接成功率最高。", null, 5, 5, 18, "13:35", "13:53"],
  ["task-game", "玩一局 Stardew Valley", "entertainment", "pending", null, "把它留到今天最后一个工作块之后。", "https://store.steampowered.com", 3, 3, 35, "19:20", "19:55"],
  ["task-sleep", "睡前收束：写下明天的第一步", "sleep", "pending", null, "只写一步，不提前进入明天。", null, 4, 4, 10, "23:10", "23:20"],
] as const;

const initialRestPreferences = [
  ["rest-draw", "画一小幅画", "like", 4.6],
  ["rest-podcast", "闭眼听英文播客", "like", 4.2],
  ["rest-walk", "无手机散步", "like", 4.8],
  ["rest-breathe", "四分钟呼吸练习", "neutral", 3.7],
  ["rest-short-video", "刷短视频", "dislike", 1.8],
] as const;

const initialSchedule = [
  ["block-focus-1", "task-plan", "深度整理交付方案", "work", "08:40", "10:10", "active"],
  ["block-rest-1", "task-podcast", "闭眼听英文播客", "rest", "10:45", "10:57", "upcoming"],
  ["block-focus-2", "task-review", "认知实验复盘", "work", "14:00", "14:50", "upcoming"],
  ["block-rest-2", "task-walk", "无手机散步", "rest", "13:35", "13:53", "upcoming"],
  ["block-play", "task-game", "Stardew Valley", "entertainment", "19:20", "19:55", "upcoming"],
  ["block-sleep", "task-sleep", "睡前收束", "sleep", "23:10", "23:20", "upcoming"],
] as const;

export function getRuntimeEnv(): MindflowEnv {
  return env as unknown as MindflowEnv;
}

export function getDatabase(): D1Database {
  const database = getRuntimeEnv().DB;
  if (!database) {
    throw new Error("MindFlow 的 D1 数据库绑定不可用");
  }
  return database;
}

async function ensureColumn(database: D1Database, table: string, column: string, definition: string) {
  const columns = await database.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
  if (!(columns.results || []).some((entry) => entry.name === column)) {
    try {
      await database.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`).run();
    } catch (error) {
      if (!String(error).includes("duplicate column name")) throw error;
    }
  }
}

async function initializeDatabase() {
  const database = getDatabase();
  await database.batch(schemaStatements.map((statement) => database.prepare(statement)));
  await ensureColumn(database, "tasks", "is_trivial", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(database, "tasks", "is_fixed_time", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(database, "tasks", "fixed_date", "TEXT");
  await ensureColumn(database, "tasks", "fixed_start_time", "TEXT");
  await ensureColumn(database, "tasks", "batch_group_id", "TEXT");
  await ensureColumn(database, "schedule_blocks", "app_link", "TEXT");
  await ensureColumn(database, "schedule_blocks", "event_date", "TEXT");
  await ensureColumn(database, "schedule_blocks", "is_important", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(database, "schedule_blocks", "batch_group_id", "TEXT");
  await database.prepare(`CREATE INDEX IF NOT EXISTS idx_schedule_blocks_week_importance
    ON schedule_blocks(event_date, is_important, start_time)`).run();

  const importanceMigration = await database
    .prepare("SELECT value FROM user_settings WHERE key = 'importance_integer_v2'")
    .first<{ value: string }>();
  if (!importanceMigration) {
    const migratedAt = new Date().toISOString();
    await database.batch([
      database.prepare("UPDATE tasks SET importance_score = importance_dots, updated_at = ?").bind(migratedAt),
      database
        .prepare("INSERT OR IGNORE INTO user_settings (key, value, updated_at) VALUES ('importance_integer_v2', 'done', ?)")
        .bind(migratedAt),
    ]);
  }

  const weeklyMigration = await database
    .prepare("SELECT value FROM user_settings WHERE key = 'weekly_schedule_v3'")
    .first<{ value: string }>();
  if (!weeklyMigration) {
    const migratedAt = new Date().toISOString();
    const today = localDateKey();
    await database.batch([
      database.prepare(`UPDATE schedule_blocks SET event_date = COALESCE(event_date, ?),
        is_important = CASE
          WHEN task_id IN (SELECT id FROM tasks WHERE importance_dots >= 6) THEN 1
          WHEN title LIKE '%会议%' OR title LIKE '%例会%' OR title LIKE '%课程%' OR title LIKE '%预约%' THEN 1
          ELSE is_important
        END`).bind(today),
      database.prepare("INSERT OR IGNORE INTO user_settings (key, value, updated_at) VALUES ('weekly_schedule_v3', 'done', ?)").bind(migratedAt),
    ]);
  }

  const row = await database.prepare("SELECT COUNT(*) AS count FROM tasks").first<{ count: number }>();
  if ((row?.count ?? 0) > 0) return database;

  const now = new Date().toISOString();
  const today = localDateKey();
  const statements: D1PreparedStatement[] = [];

  for (const task of initialTasks) {
    statements.push(
      database
        .prepare(`INSERT INTO tasks (
          id, title, category, status, hold_reason, gpt_feedback, app_link,
          importance_dots, importance_score, estimated_minutes,
          scheduled_start_time, scheduled_end_time, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`) 
        .bind(...task, now, now),
    );
  }

  for (const preference of initialRestPreferences) {
    statements.push(
      database
        .prepare(`INSERT INTO rest_preferences (
          id, action_name, user_preference, effectiveness_score, usage_count, updated_at
        ) VALUES (?, ?, ?, ?, 0, ?)`) 
        .bind(...preference, now),
    );
  }

  for (const block of initialSchedule) {
    statements.push(
      database
        .prepare(`INSERT INTO schedule_blocks (
          id, task_id, title, block_type, start_time, end_time, status, created_at,
          event_date, is_important
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(...block, now, today, block[3] === "work" ? 1 : 0),
    );
  }

  statements.push(
    database
      .prepare(`INSERT INTO user_diaries (
        id, date, user_written_content, gpt_summary, cognitive_level, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`) 
      .bind(
        `diary-${today}`,
        today,
        "上午把需求重新梳理成了更小的步骤。没有追赶昨天，只处理今天真正能推进的部分。",
        "你主动缩小了任务边界，并在卡住时选择先整理材料。这不是退让，而是在为下午保留可用的注意力。",
        "思路清楚 · 精力中等",
        now,
        now,
      ),
    database.prepare("INSERT INTO user_settings (key, value, updated_at) VALUES ('feedback_mode', 'static', ?)").bind(now),
    database.prepare("INSERT INTO user_settings (key, value, updated_at) VALUES ('break_bias', 'balanced', ?)").bind(now),
    database.prepare("INSERT INTO user_settings (key, value, updated_at) VALUES ('theme_mode', 'light', ?)").bind(now),
    database.prepare("INSERT INTO user_settings (key, value, updated_at) VALUES ('content_filter', ?, ?)").bind(
      JSON.stringify(["过滤营销号", "减少标题党", "优先硬核技术与绘画教程"]),
      now,
    ),
    database
      .prepare(`INSERT INTO diary_entries (
        id, diary_id, date, entry_type, content, source, editable, created_at, updated_at
      ) VALUES (?, ?, ?, 'user_input', ?, 'seed', 0, ?, ?)`)
      .bind(
        createId("entry"),
        `diary-${today}`,
        today,
        "上午把需求重新梳理成了更小的步骤。没有追赶昨天，只处理今天真正能推进的部分。",
        now,
        now,
      ),
  );

  await database.batch(statements);
  return database;
}

let databaseReady: Promise<D1Database> | null = null;

export function ensureDatabase() {
  if (!databaseReady) {
    databaseReady = initializeDatabase().catch((error) => {
      databaseReady = null;
      throw error;
    });
  }
  return databaseReady;
}

export function json(data: unknown, init?: ResponseInit) {
  return Response.json(data, {
    ...init,
    headers: {
      "Cache-Control": "no-store",
      ...init?.headers,
    },
  });
}

export async function readJson<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new Error("请求内容不是有效的 JSON");
  }
}

export function createId(prefix: string) {
  return `${prefix}-${crypto.randomUUID()}`;
}

export function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

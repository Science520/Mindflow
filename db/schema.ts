import { index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const tasks = sqliteTable(
  "tasks",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    category: text("category", {
      enum: ["work", "entertainment", "rest", "sleep"],
    }).notNull(),
    status: text("status", {
      enum: ["pending", "in_progress", "hold", "completed"],
    })
      .notNull()
      .default("pending"),
    holdReason: text("hold_reason"),
    gptFeedback: text("gpt_feedback"),
    appLink: text("app_link"),
    importanceDots: integer("importance_dots").notNull().default(4),
    importanceScore: real("importance_score").notNull().default(5),
    estimatedMinutes: integer("estimated_minutes").notNull().default(30),
    actualMinutes: integer("actual_minutes").notNull().default(0),
    scheduledStartTime: text("scheduled_start_time"),
    scheduledEndTime: text("scheduled_end_time"),
    isTrivial: integer("is_trivial", { mode: "boolean" }).notNull().default(false),
    isFixedTime: integer("is_fixed_time", { mode: "boolean" }).notNull().default(false),
    fixedDate: text("fixed_date"),
    fixedStartTime: text("fixed_start_time"),
    batchGroupId: text("batch_group_id"),
    completedAt: text("completed_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_tasks_status_importance").on(table.status, table.importanceScore),
    index("idx_tasks_schedule").on(table.scheduledStartTime, table.scheduledEndTime),
  ],
);

export const restPreferences = sqliteTable("rest_preferences", {
  id: text("id").primaryKey(),
  actionName: text("action_name").notNull(),
  userPreference: text("user_preference", {
    enum: ["like", "dislike", "neutral"],
  })
    .notNull()
    .default("neutral"),
  effectivenessScore: real("effectiveness_score").notNull().default(3),
  usageCount: integer("usage_count").notNull().default(0),
  updatedAt: text("updated_at").notNull(),
});

export const restLogs = sqliteTable("rest_logs", {
  id: text("id").primaryKey(),
  restAction: text("rest_action").notNull(),
  recoveryScore: integer("recovery_score"),
  postWorkSpeedRatio: real("post_work_speed_ratio").notNull().default(1),
  endedAt: text("ended_at").notNull(),
});

export const scheduleBlocks = sqliteTable(
  "schedule_blocks",
  {
    id: text("id").primaryKey(),
    taskId: text("task_id").references(() => tasks.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    blockType: text("block_type", {
      enum: ["work", "entertainment", "rest", "sleep"],
    }).notNull(),
    startTime: text("start_time").notNull(),
    endTime: text("end_time").notNull(),
    appLink: text("app_link"),
    eventDate: text("event_date"),
    isImportant: integer("is_important", { mode: "boolean" }).notNull().default(false),
    batchGroupId: text("batch_group_id"),
    status: text("status").notNull().default("upcoming"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_schedule_blocks_start").on(table.startTime),
    index("idx_schedule_blocks_week_importance").on(table.eventDate, table.isImportant, table.startTime),
  ],
);

export const deviceActivityLogs = sqliteTable(
  "device_activity_logs",
  {
    id: text("id").primaryKey(),
    deviceId: text("device_id"),
    deviceType: text("device_type", { enum: ["pc", "mobile"] }).notNull(),
    platform: text("platform"),
    appName: text("app_name").notNull(),
    packageName: text("package_name"),
    category: text("category"),
    durationSeconds: integer("duration_seconds"),
    isStray: integer("is_stray", { mode: "boolean" }).notNull().default(false),
    timestamp: text("timestamp").notNull(),
  },
  (table) => [index("idx_device_activity_timestamp").on(table.timestamp)],
);

export const userDiaries = sqliteTable("user_diaries", {
  id: text("id").primaryKey(),
  date: text("date").notNull().unique(),
  userWrittenContent: text("user_written_content"),
  rawAudioPath: text("raw_audio_path"),
  rawAudioName: text("raw_audio_name"),
  gptSummary: text("gpt_summary"),
  cognitiveLevel: text("cognitive_level"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const recordings = sqliteTable(
  "recordings",
  {
    id: text("id").primaryKey(),
    diaryId: text("diary_id")
      .notNull()
      .references(() => userDiaries.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    kind: text("kind", { enum: ["startup", "diary", "chat"] }).notNull(),
    transcript: text("transcript"),
    storagePath: text("storage_path").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    durationSeconds: integer("duration_seconds").notNull().default(0),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_recordings_date_created").on(table.date, table.createdAt),
    index("idx_recordings_diary").on(table.diaryId),
  ],
);

export const diaryEntries = sqliteTable(
  "diary_entries",
  {
    id: text("id").primaryKey(),
    diaryId: text("diary_id")
      .notNull()
      .references(() => userDiaries.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    entryType: text("entry_type", {
      enum: ["user_input", "ai_summary", "final_archive"],
    }).notNull(),
    content: text("content").notNull(),
    source: text("source").notNull(),
    editable: integer("editable", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_diary_entries_date_created").on(table.date, table.createdAt),
    index("idx_diary_entries_diary").on(table.diaryId),
  ],
);

export const userProfileMemory = sqliteTable("user_profile_memory", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  value: text("value"),
  updatedAt: text("updated_at").notNull(),
});

export const userSettings = sqliteTable("user_settings", {
  key: text("key").primaryKey(),
  value: text("value"),
  updatedAt: text("updated_at").notNull(),
});

export const chatMessages = sqliteTable(
  "chat_messages",
  {
    id: text("id").primaryKey(),
    role: text("role", { enum: ["user", "assistant"] }).notNull(),
    content: text("content").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("idx_chat_messages_created").on(table.createdAt)],
);

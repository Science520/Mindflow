CREATE INDEX `idx_chat_messages_created` ON `chat_messages` (`created_at`);--> statement-breakpoint
CREATE INDEX `idx_device_activity_timestamp` ON `device_activity_logs` (`timestamp`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_schedule_blocks` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text,
	`title` text NOT NULL,
	`block_type` text NOT NULL,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	`status` text DEFAULT 'upcoming' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_schedule_blocks`("id", "task_id", "title", "block_type", "start_time", "end_time", "status", "created_at") SELECT "id", "task_id", "title", "block_type", "start_time", "end_time", "status", "created_at" FROM `schedule_blocks`;--> statement-breakpoint
DROP TABLE `schedule_blocks`;--> statement-breakpoint
ALTER TABLE `__new_schedule_blocks` RENAME TO `schedule_blocks`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `idx_schedule_blocks_start` ON `schedule_blocks` (`start_time`);--> statement-breakpoint
CREATE INDEX `idx_tasks_status_importance` ON `tasks` (`status`,`importance_score`);--> statement-breakpoint
CREATE INDEX `idx_tasks_schedule` ON `tasks` (`scheduled_start_time`,`scheduled_end_time`);
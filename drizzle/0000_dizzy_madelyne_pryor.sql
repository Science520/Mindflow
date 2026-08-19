CREATE TABLE `chat_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`role` text NOT NULL,
	`content` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `device_activity_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`device_id` text,
	`device_type` text NOT NULL,
	`platform` text,
	`app_name` text NOT NULL,
	`package_name` text,
	`category` text,
	`duration_seconds` integer,
	`is_stray` integer DEFAULT false NOT NULL,
	`timestamp` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `rest_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`rest_action` text NOT NULL,
	`recovery_score` integer,
	`post_work_speed_ratio` real DEFAULT 1 NOT NULL,
	`ended_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `rest_preferences` (
	`id` text PRIMARY KEY NOT NULL,
	`action_name` text NOT NULL,
	`user_preference` text DEFAULT 'neutral' NOT NULL,
	`effectiveness_score` real DEFAULT 3 NOT NULL,
	`usage_count` integer DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `schedule_blocks` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text,
	`title` text NOT NULL,
	`block_type` text NOT NULL,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	`status` text DEFAULT 'upcoming' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`category` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`hold_reason` text,
	`gpt_feedback` text,
	`app_link` text,
	`importance_dots` integer DEFAULT 4 NOT NULL,
	`importance_score` real DEFAULT 5 NOT NULL,
	`estimated_minutes` integer DEFAULT 30 NOT NULL,
	`actual_minutes` integer DEFAULT 0 NOT NULL,
	`scheduled_start_time` text,
	`scheduled_end_time` text,
	`completed_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `user_diaries` (
	`id` text PRIMARY KEY NOT NULL,
	`date` text NOT NULL,
	`user_written_content` text,
	`raw_audio_path` text,
	`raw_audio_name` text,
	`gpt_summary` text,
	`cognitive_level` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_diaries_date_unique` ON `user_diaries` (`date`);--> statement-breakpoint
CREATE TABLE `user_profile_memory` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`value` text,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_profile_memory_key_unique` ON `user_profile_memory` (`key`);--> statement-breakpoint
CREATE TABLE `user_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text,
	`updated_at` text NOT NULL
);

CREATE TABLE `diary_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`diary_id` text NOT NULL,
	`date` text NOT NULL,
	`entry_type` text NOT NULL,
	`content` text NOT NULL,
	`source` text NOT NULL,
	`editable` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`diary_id`) REFERENCES `user_diaries`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_diary_entries_date_created` ON `diary_entries` (`date`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_diary_entries_diary` ON `diary_entries` (`diary_id`);--> statement-breakpoint
CREATE TABLE `recordings` (
	`id` text PRIMARY KEY NOT NULL,
	`diary_id` text NOT NULL,
	`date` text NOT NULL,
	`kind` text NOT NULL,
	`transcript` text,
	`storage_path` text NOT NULL,
	`file_name` text NOT NULL,
	`mime_type` text NOT NULL,
	`duration_seconds` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`diary_id`) REFERENCES `user_diaries`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_recordings_date_created` ON `recordings` (`date`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_recordings_diary` ON `recordings` (`diary_id`);
ALTER TABLE `schedule_blocks` ADD `event_date` text;--> statement-breakpoint
ALTER TABLE `schedule_blocks` ADD `is_important` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `schedule_blocks` ADD `batch_group_id` text;--> statement-breakpoint
CREATE INDEX `idx_schedule_blocks_week_importance` ON `schedule_blocks` (`event_date`,`is_important`,`start_time`);--> statement-breakpoint
ALTER TABLE `tasks` ADD `is_trivial` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `tasks` ADD `is_fixed_time` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `tasks` ADD `fixed_date` text;--> statement-breakpoint
ALTER TABLE `tasks` ADD `fixed_start_time` text;--> statement-breakpoint
ALTER TABLE `tasks` ADD `batch_group_id` text;
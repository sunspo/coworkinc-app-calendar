
CREATE TABLE IF NOT EXISTS `association_calendars` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`owner_user_id` text NOT NULL,
	`notice_days` integer NOT NULL DEFAULT 4,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `association_calendar_members` (
	`id` text PRIMARY KEY NOT NULL,
	`calendar_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL DEFAULT 'view'
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `association_calendar_members_idx` ON `association_calendar_members` (`calendar_id`,`user_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `calendar_meetings` (
	`event_id` text PRIMARY KEY NOT NULL,
	`calendar_id` text NOT NULL,
	`meeting_type` text NOT NULL DEFAULT 'open',
	`agenda` text NOT NULL DEFAULT '',
	`notice_sent_at` integer,
	`minutes_due_at` integer,
	`packet_item_id` text,
	`minutes_item_id` text
);

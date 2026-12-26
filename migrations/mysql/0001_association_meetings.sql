CREATE TABLE IF NOT EXISTS `association_calendars` (
	`id` varchar(191) NOT NULL,
	`name` longtext NOT NULL,
	`owner_user_id` varchar(191) NOT NULL,
	`notice_days` bigint NOT NULL DEFAULT 4,
	`created_at` bigint NOT NULL,
	CONSTRAINT `association_calendars_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `association_calendar_members` (
	`id` varchar(191) NOT NULL,
	`calendar_id` varchar(191) NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`role` varchar(64) NOT NULL DEFAULT 'view',
	CONSTRAINT `association_calendar_members_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `association_calendar_members_idx` ON `association_calendar_members` (`calendar_id`,`user_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `calendar_meetings` (
	`event_id` varchar(191) NOT NULL,
	`calendar_id` varchar(191) NOT NULL,
	`meeting_type` varchar(64) NOT NULL DEFAULT 'open',
	`agenda` longtext NOT NULL,
	`notice_sent_at` bigint,
	`minutes_due_at` bigint,
	`packet_item_id` varchar(191),
	`minutes_item_id` varchar(191),
	CONSTRAINT `calendar_meetings_event_id` PRIMARY KEY(`event_id`)
);

CREATE TABLE `connect_four_matches` (
	`id` text PRIMARY KEY NOT NULL,
	`classroom_id` text NOT NULL,
	`player0_id` text NOT NULL,
	`player1_id` text,
	`status` text NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`data` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `connect_four_lobby` ON `connect_four_matches` (`classroom_id`,`status`,`updated_at`);--> statement-breakpoint
CREATE INDEX `connect_four_player0` ON `connect_four_matches` (`classroom_id`,`player0_id`,`status`);--> statement-breakpoint
CREATE INDEX `connect_four_player1` ON `connect_four_matches` (`classroom_id`,`player1_id`,`status`);--> statement-breakpoint
CREATE TABLE `game_rewards` (
	`game_type` text NOT NULL,
	`match_id` text NOT NULL,
	`student_id` text NOT NULL,
	`classroom_id` text NOT NULL,
	`coins` integer NOT NULL,
	`awarded_at` integer NOT NULL,
	PRIMARY KEY(`game_type`, `match_id`, `student_id`)
);
--> statement-breakpoint
CREATE INDEX `rewards_student` ON `game_rewards` (`classroom_id`,`student_id`);
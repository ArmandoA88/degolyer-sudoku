CREATE TABLE `dots_matches` (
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
CREATE INDEX `dots_lobby` ON `dots_matches` (`classroom_id`,`status`,`updated_at`);--> statement-breakpoint
CREATE INDEX `dots_player0` ON `dots_matches` (`classroom_id`,`player0_id`,`status`);--> statement-breakpoint
CREATE INDEX `dots_player1` ON `dots_matches` (`classroom_id`,`player1_id`,`status`);
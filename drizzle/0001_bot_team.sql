CREATE TABLE `bot_runs` (
	`workspace_id` text NOT NULL,
	`id` text NOT NULL,
	`active_bot` text,
	`data` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `id`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `one_active_run_per_bot` ON `bot_runs` (`workspace_id`,`active_bot`);--> statement-breakpoint
ALTER TABLE `workspaces` ADD `seed_version` integer DEFAULT 1 NOT NULL;
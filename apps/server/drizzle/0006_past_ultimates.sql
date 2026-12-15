CREATE TABLE `user_branches` (
	`id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`branch` varchar(255) NOT NULL,
	CONSTRAINT `user_branches_id` PRIMARY KEY(`id`),
	CONSTRAINT `user_branches_user_branch_unique` UNIQUE(`user_id`,`branch`)
);
--> statement-breakpoint
ALTER TABLE `users` ADD `all_branches` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `user_branches` ADD CONSTRAINT `user_branches_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;
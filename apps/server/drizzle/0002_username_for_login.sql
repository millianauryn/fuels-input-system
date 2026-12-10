ALTER TABLE `users` RENAME COLUMN `phone` TO `username`;--> statement-breakpoint
ALTER TABLE `users` RENAME INDEX `users_phone_unique` TO `users_username_unique`;
CREATE TABLE `app_config` (
	`id` varchar(8) NOT NULL,
	`min_native_version` int NOT NULL,
	`latest_native_version` int NOT NULL,
	`apk_url` varchar(255) NOT NULL,
	CONSTRAINT `app_config_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` varchar(36) NOT NULL,
	`actor_id` varchar(36) NOT NULL,
	`actor_role` varchar(16) NOT NULL,
	`entity` varchar(16) NOT NULL,
	`entity_id` varchar(36) NOT NULL,
	`action` varchar(32) NOT NULL,
	`changes` json NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `audit_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `profile_edit_codes` (
	`id` varchar(36) NOT NULL,
	`vehicle_id` varchar(36) NOT NULL,
	`code` varchar(6) NOT NULL,
	`issued_by` varchar(36) NOT NULL,
	`expires_at` datetime NOT NULL,
	`used_at` datetime,
	CONSTRAINT `profile_edit_codes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `refuels` (
	`id` varchar(36) NOT NULL,
	`vehicle_id` varchar(36) NOT NULL,
	`driver_id` varchar(36) NOT NULL,
	`km_start` int NOT NULL,
	`km_end` int NOT NULL,
	`liters` decimal(10,2) NOT NULL,
	`cost` decimal(12,0) NOT NULL,
	`photo_start` varchar(255),
	`photo_end` varchar(255),
	`photo_receipt` varchar(255),
	`refuel_at` datetime NOT NULL,
	`status` varchar(16) NOT NULL DEFAULT 'normal',
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `refuels_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` varchar(36) NOT NULL,
	`role` varchar(16) NOT NULL,
	`name` varchar(255) NOT NULL,
	`phone` varchar(32) NOT NULL,
	`password_hash` varchar(255) NOT NULL,
	`active` boolean NOT NULL DEFAULT true,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_phone_unique` UNIQUE(`phone`)
);
--> statement-breakpoint
CREATE TABLE `vehicles` (
	`id` varchar(36) NOT NULL,
	`plate_number` varchar(32) NOT NULL,
	`brand` varchar(255) NOT NULL,
	`year` int NOT NULL,
	`chassis_number` varchar(255) NOT NULL,
	`vehicle_type` varchar(255) NOT NULL,
	`transmission` varchar(16) NOT NULL,
	`notes` text NOT NULL,
	`initial_km` int NOT NULL,
	`driver_id` varchar(36),
	`active` boolean NOT NULL DEFAULT true,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `vehicles_id` PRIMARY KEY(`id`),
	CONSTRAINT `vehicles_plate_number_unique` UNIQUE(`plate_number`),
	CONSTRAINT `vehicles_driver_id_unique` UNIQUE(`driver_id`)
);
--> statement-breakpoint
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_actor_id_users_id_fk` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `profile_edit_codes` ADD CONSTRAINT `profile_edit_codes_vehicle_id_vehicles_id_fk` FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `profile_edit_codes` ADD CONSTRAINT `profile_edit_codes_issued_by_users_id_fk` FOREIGN KEY (`issued_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `refuels` ADD CONSTRAINT `refuels_vehicle_id_vehicles_id_fk` FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `refuels` ADD CONSTRAINT `refuels_driver_id_users_id_fk` FOREIGN KEY (`driver_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `vehicles` ADD CONSTRAINT `vehicles_driver_id_users_id_fk` FOREIGN KEY (`driver_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;
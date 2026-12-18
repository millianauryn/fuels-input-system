CREATE INDEX `audit_logs_created_at_idx` ON `audit_logs` (`created_at`);--> statement-breakpoint
CREATE INDEX `refuels_driver_refuel_created_idx` ON `refuels` (`driver_id`,`refuel_at`,`created_at`);--> statement-breakpoint
CREATE INDEX `refuels_vehicle_refuel_created_idx` ON `refuels` (`vehicle_id`,`refuel_at`,`created_at`);--> statement-breakpoint
CREATE INDEX `refuels_refuel_at_idx` ON `refuels` (`refuel_at`);
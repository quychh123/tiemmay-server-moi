CREATE TABLE `tm_internal_sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`tokenHash` varchar(64) NOT NULL,
	`expiresAt` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `tm_internal_sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `tm_internal_sessions_tokenHash_unique` UNIQUE(`tokenHash`)
);
--> statement-breakpoint
CREATE TABLE `tm_internal_users` (
	`id` int AUTO_INCREMENT NOT NULL,
	`username` varchar(64) NOT NULL,
	`displayName` varchar(120) NOT NULL,
	`role` enum('ADMIN','SALES') NOT NULL,
	`passwordHash` varchar(255) NOT NULL,
	`pinHash` varchar(255) NOT NULL,
	`active` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `tm_internal_users_id` PRIMARY KEY(`id`),
	CONSTRAINT `tm_internal_users_username_unique` UNIQUE(`username`)
);

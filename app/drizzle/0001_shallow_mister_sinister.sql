CREATE TABLE `tm_restore_snapshots` (
	`id` varchar(64) NOT NULL,
	`storeKey` varchar(64) NOT NULL,
	`reason` varchar(160) NOT NULL,
	`rev` int NOT NULL,
	`summaryJson` text NOT NULL,
	`payloadJson` longtext NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `tm_restore_snapshots_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `tm_store_state` (
	`storeKey` varchar(64) NOT NULL,
	`rev` int NOT NULL DEFAULT 1,
	`payloadJson` longtext NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `tm_store_state_storeKey` PRIMARY KEY(`storeKey`)
);

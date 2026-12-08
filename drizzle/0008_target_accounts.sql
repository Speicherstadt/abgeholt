CREATE TABLE `webhook_accounts` (
	`webhook_id` text NOT NULL,
	`account_id` text NOT NULL,
	PRIMARY KEY(`webhook_id`, `account_id`),
	FOREIGN KEY (`webhook_id`) REFERENCES `webhooks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `webhook_accounts_account_idx` ON `webhook_accounts` (`account_id`);--> statement-breakpoint
ALTER TABLE `webhooks` ADD `all_accounts` integer DEFAULT true NOT NULL;
ALTER TABLE `webhooks` ADD `kind` text DEFAULT 'webhook' NOT NULL;--> statement-breakpoint
ALTER TABLE `webhooks` ADD `email_to` text;--> statement-breakpoint
ALTER TABLE `webhooks` ADD `email_subject` text;--> statement-breakpoint
ALTER TABLE `webhooks` ADD `email_text` text;--> statement-breakpoint
ALTER TABLE `webhooks` ADD `email_from` text;
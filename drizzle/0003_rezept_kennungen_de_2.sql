-- AliExpress, Temu und ddownload sind deutsche Rezepte (getestet mit den deutschen Seiten), siehe docs/mitwirken.md, „Language“.
UPDATE `accounts` SET `recipe_id` = 'aliexpress-de' WHERE `recipe_id` = 'aliexpress';
--> statement-breakpoint
UPDATE `accounts` SET `recipe_id` = 'temu-de' WHERE `recipe_id` = 'temu';
--> statement-breakpoint
UPDATE `accounts` SET `recipe_id` = 'ddownload-de' WHERE `recipe_id` = 'ddownload';
--> statement-breakpoint
UPDATE `runs` SET `recipe_id` = 'aliexpress-de' WHERE `recipe_id` = 'aliexpress';
--> statement-breakpoint
UPDATE `runs` SET `recipe_id` = 'temu-de' WHERE `recipe_id` = 'temu';
--> statement-breakpoint
UPDATE `runs` SET `recipe_id` = 'ddownload-de' WHERE `recipe_id` = 'ddownload';
--> statement-breakpoint
UPDATE `invoices` SET `recipe_id` = 'aliexpress-de' WHERE `recipe_id` = 'aliexpress';
--> statement-breakpoint
UPDATE `invoices` SET `recipe_id` = 'temu-de' WHERE `recipe_id` = 'temu';
--> statement-breakpoint
UPDATE `invoices` SET `recipe_id` = 'ddownload-de' WHERE `recipe_id` = 'ddownload';

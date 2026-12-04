-- Rezepte, die eine deutsche Seite brauchen, enden auf -de (docs/mitwirken.md, „Language“).
UPDATE `accounts` SET `recipe_id` = 'smartmobil-de' WHERE `recipe_id` = 'smartmobil';
--> statement-breakpoint
UPDATE `accounts` SET `recipe_id` = 'check24-de' WHERE `recipe_id` = 'check24';
--> statement-breakpoint
UPDATE `accounts` SET `recipe_id` = 'bambulab-de' WHERE `recipe_id` = 'bambulab';
--> statement-breakpoint
UPDATE `accounts` SET `recipe_id` = 'tesla-de' WHERE `recipe_id` = 'tesla';
--> statement-breakpoint
UPDATE `accounts` SET `recipe_id` = 'google-de' WHERE `recipe_id` = 'google';
--> statement-breakpoint
UPDATE `runs` SET `recipe_id` = 'smartmobil-de' WHERE `recipe_id` = 'smartmobil';
--> statement-breakpoint
UPDATE `runs` SET `recipe_id` = 'check24-de' WHERE `recipe_id` = 'check24';
--> statement-breakpoint
UPDATE `runs` SET `recipe_id` = 'bambulab-de' WHERE `recipe_id` = 'bambulab';
--> statement-breakpoint
UPDATE `runs` SET `recipe_id` = 'tesla-de' WHERE `recipe_id` = 'tesla';
--> statement-breakpoint
UPDATE `runs` SET `recipe_id` = 'google-de' WHERE `recipe_id` = 'google';
--> statement-breakpoint
UPDATE `invoices` SET `recipe_id` = 'smartmobil-de' WHERE `recipe_id` = 'smartmobil';
--> statement-breakpoint
UPDATE `invoices` SET `recipe_id` = 'check24-de' WHERE `recipe_id` = 'check24';
--> statement-breakpoint
UPDATE `invoices` SET `recipe_id` = 'bambulab-de' WHERE `recipe_id` = 'bambulab';
--> statement-breakpoint
UPDATE `invoices` SET `recipe_id` = 'tesla-de' WHERE `recipe_id` = 'tesla';
--> statement-breakpoint
UPDATE `invoices` SET `recipe_id` = 'google-de' WHERE `recipe_id` = 'google';

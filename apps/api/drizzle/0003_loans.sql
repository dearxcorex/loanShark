CREATE TABLE `installments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`loan_id` integer NOT NULL,
	`seq` integer NOT NULL,
	`due_date` text NOT NULL,
	`amount_satang` integer NOT NULL,
	`paid_satang` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'unpaid' NOT NULL,
	FOREIGN KEY (`loan_id`) REFERENCES `loans`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `installments_loan_seq_idx` ON `installments` (`loan_id`,`seq`);--> statement-breakpoint
CREATE TABLE `loans` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`borrower_id` integer NOT NULL,
	`principal_satang` integer NOT NULL,
	`interest_bp` integer NOT NULL,
	`interest_period` text NOT NULL,
	`total_interest_satang` integer NOT NULL,
	`frequency` text NOT NULL,
	`installment_count` integer NOT NULL,
	`start_date` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`note` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`borrower_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `loans_borrower_id_idx` ON `loans` (`borrower_id`);--> statement-breakpoint
CREATE INDEX `loans_status_idx` ON `loans` (`status`);
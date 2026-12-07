CREATE TABLE `payment_allocations` (
	`payment_id` integer NOT NULL,
	`installment_id` integer NOT NULL,
	`amount_satang` integer NOT NULL,
	PRIMARY KEY(`payment_id`, `installment_id`),
	FOREIGN KEY (`payment_id`) REFERENCES `payments`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`installment_id`) REFERENCES `installments`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `payment_allocations_installment_id_idx` ON `payment_allocations` (`installment_id`);--> statement-breakpoint
CREATE TABLE `payments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`loan_id` integer NOT NULL,
	`submitted_by` integer NOT NULL,
	`amount_satang` integer NOT NULL,
	`transferred_at` integer NOT NULL,
	`slip_path` text,
	`slip_sha256` text,
	`status` text NOT NULL,
	`reject_reason` text,
	`reviewed_by` integer,
	`reviewed_at` integer,
	`source` text NOT NULL,
	`note` text,
	`overpaid_satang` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`loan_id`) REFERENCES `loans`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`submitted_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payments_slip_sha256_unique` ON `payments` (`slip_sha256`);--> statement-breakpoint
CREATE INDEX `payments_loan_id_idx` ON `payments` (`loan_id`);--> statement-breakpoint
CREATE INDEX `payments_status_idx` ON `payments` (`status`);
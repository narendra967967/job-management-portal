ALTER TABLE "retention_config" ADD COLUMN "unconfirmed_signup_days" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "created_via" text;
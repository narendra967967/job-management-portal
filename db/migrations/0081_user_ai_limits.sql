ALTER TABLE "user" ADD COLUMN "ai_limits_set" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "ai_tokens_daily" bigint;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "ai_tokens_monthly" bigint;
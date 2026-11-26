ALTER TABLE "ai_settings" DROP CONSTRAINT "ai_settings_caps_ck";--> statement-breakpoint
DROP INDEX "ai_usage_log_free_created_idx";--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "ai_tokens_daily" bigint;--> statement-breakpoint
ALTER TABLE "ai_settings" DROP COLUMN "free_tokens_per_day";--> statement-breakpoint
ALTER TABLE "ai_settings" DROP COLUMN "free_tokens_per_month";--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_ai_tokens_daily_ck" CHECK ("plans"."ai_tokens_daily" is null or "plans"."ai_tokens_daily" >= 0);
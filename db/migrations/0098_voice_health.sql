ALTER TABLE "mock_interview_config" ALTER COLUMN "package_cost_estimate" SET DEFAULT '{"Easy": 75, "Medium": 75, "Hard": 90}'::jsonb;--> statement-breakpoint
ALTER TABLE "ai_interviews" ADD COLUMN "voice_missed" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "voice_provider_keys" ADD COLUMN "failing_reason" text;--> statement-breakpoint
ALTER TABLE "voice_provider_keys" ADD COLUMN "failing_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "voice_provider_keys" ADD COLUMN "alert_at" timestamp with time zone;--> statement-breakpoint
-- Estimates nobody has changed were set before interviews were spoken.
UPDATE "mock_interview_config" SET "package_cost_estimate" = '{"Easy": 75, "Medium": 75, "Hard": 90}'::jsonb WHERE "package_cost_estimate" = '{"Easy": 40, "Medium": 60, "Hard": 90}'::jsonb;

ALTER TABLE "ai_interviews" ADD COLUMN "voice_cost_paise" real DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_usage_log" ADD COLUMN "interview_id" uuid;--> statement-breakpoint
ALTER TABLE "ai_usage_log" ADD COLUMN "chars" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_usage_log" ADD CONSTRAINT "ai_usage_log_interview_id_ai_interviews_id_fk" FOREIGN KEY ("interview_id") REFERENCES "public"."ai_interviews"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_usage_log_interview_idx" ON "ai_usage_log" USING btree ("interview_id");--> statement-breakpoint
-- What's already logged. Voices first: samples had no user, and the price was always ₹2 per 1,000 characters.
UPDATE "ai_usage_log" SET "chars" = round("cost_paise" * 5) WHERE "feature" = 'interview_voice' AND "cost_paise" > 0;--> statement-breakpoint
UPDATE "ai_usage_log" SET "feature" = 'interview_voice_sample' WHERE "feature" = 'interview_voice' AND "user_id" IS NULL;--> statement-breakpoint
UPDATE "ai_usage_log" l SET "interview_id" = i."id" FROM "ai_interviews" i WHERE l."feature" = 'interview_voice' AND l."user_id" = i."user_id" AND l."created_at" BETWEEN i."started_at" AND coalesce(i."ended_at", now()) + interval '2 minutes';--> statement-breakpoint
UPDATE "ai_interviews" i SET "voice_chars" = v.chars, "voice_cost_paise" = v.cost FROM (SELECT "interview_id", sum("chars") chars, sum("cost_paise") cost FROM "ai_usage_log" WHERE "feature" = 'interview_voice' AND "interview_id" IS NOT NULL GROUP BY 1) v WHERE v."interview_id" = i."id";--> statement-breakpoint
-- The AI's own calls are matched by user and time, and only kept when their tokens add up to exactly what the interview recorded.
WITH near AS (
	SELECT l."id", i."id" AS interview, i."tokens_in", i."tokens_out", l."tokens_in" AS t_in, l."tokens_out" AS t_out
	FROM "ai_usage_log" l JOIN "ai_interviews" i ON l."user_id" = i."user_id" AND l."feature" IN ('interview_plan', 'interview_turn', 'interview_report')
		AND l."created_at" BETWEEN i."started_at" - interval '1 minute' AND coalesce(i."ended_at", now()) + interval '15 minutes'
), exact AS (
	SELECT interview FROM near GROUP BY interview, "tokens_in", "tokens_out" HAVING sum(t_in) = "tokens_in" AND sum(t_out) = "tokens_out"
)
UPDATE "ai_usage_log" l SET "interview_id" = near.interview FROM near JOIN exact USING (interview) WHERE l."id" = near."id";

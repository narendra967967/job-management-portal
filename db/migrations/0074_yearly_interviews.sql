ALTER TABLE "plans" ADD COLUMN "ai_interviews_included_yearly" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "plan_period" text;--> statement-breakpoint
-- Owner, November 25, 2026: the yearly count starts equal to today's number, so no one's allowance changes until a plan is edited.
UPDATE "plans" SET "ai_interviews_included_yearly" = "ai_interviews_included";--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_plan_period_ck" CHECK ("plan_period" IS NULL OR "plan_period" IN ('monthly', 'yearly'));--> statement-breakpoint
-- A paying user takes the period of the paid order that set their current plan term.
UPDATE "user" u SET "plan_period" = o."period"::text FROM (
  SELECT DISTINCT ON ("user_id") "user_id", "plan_id", "period", "term_ends_at" FROM "payment_orders"
  WHERE "status" = 'paid' AND "period" IS NOT NULL AND "term_ends_at" IS NOT NULL ORDER BY "user_id", "term_ends_at" DESC
) o WHERE o."user_id" = u."id" AND o."plan_id"::text = u."plan_id" AND o."term_ends_at" = u."plan_expires_at";

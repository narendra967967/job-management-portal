CREATE TABLE "sign_in_failures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"side" text NOT NULL,
	"email_hash" text NOT NULL,
	"kind" text DEFAULT 'try' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sign_in_failures_side_ck" CHECK ("sign_in_failures"."side" in ('user', 'partner')),
	CONSTRAINT "sign_in_failures_kind_ck" CHECK ("sign_in_failures"."kind" in ('try', 'alerted'))
);
--> statement-breakpoint
ALTER TABLE "retention_config" ADD COLUMN "sign_in_failure_days" integer DEFAULT 7 NOT NULL;--> statement-breakpoint
CREATE INDEX "sign_in_failures_lookup_idx" ON "sign_in_failures" USING btree ("side","email_hash","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "sign_in_failures_created_idx" ON "sign_in_failures" USING btree ("created_at");
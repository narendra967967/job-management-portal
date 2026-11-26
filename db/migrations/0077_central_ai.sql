CREATE TABLE "ai_keys" (
	"area" text NOT NULL,
	"slot" text NOT NULL,
	"provider" "ai_provider" DEFAULT 'openai' NOT NULL,
	"key_ciphertext" text,
	"key_last4" text,
	"models" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"last_test" jsonb,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_keys_area_slot_pk" PRIMARY KEY("area","slot"),
	CONSTRAINT "ai_keys_area_ck" CHECK ("ai_keys"."area" in ('app', 'interviews')),
	CONSTRAINT "ai_keys_slot_ck" CHECK ("ai_keys"."slot" in ('primary', 'backup'))
);
--> statement-breakpoint
CREATE TABLE "ai_settings" (
	"id" text PRIMARY KEY DEFAULT 'app' NOT NULL,
	"free_tokens_per_day" bigint DEFAULT 1300000 NOT NULL,
	"free_tokens_per_month" bigint DEFAULT 20000000 NOT NULL,
	"app_skip_primary_until" timestamp with time zone,
	"interviews_skip_primary_until" timestamp with time zone,
	"app_alert_at" timestamp with time zone,
	"app_alert_kind" text,
	"interviews_alert_at" timestamp with time zone,
	"interviews_alert_kind" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_settings_caps_ck" CHECK ("ai_settings"."free_tokens_per_day" >= 0 and "ai_settings"."free_tokens_per_month" >= 0)
);
--> statement-breakpoint
ALTER TABLE "ai_usage_log" ADD COLUMN "key_slot" text;--> statement-breakpoint
ALTER TABLE "ai_usage_log" ADD COLUMN "fallback_reason" text;--> statement-breakpoint
ALTER TABLE "ai_usage_log" ADD COLUMN "free_plan" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "ai_tokens_monthly" bigint;--> statement-breakpoint
ALTER TABLE "ai_keys" ADD CONSTRAINT "ai_keys_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_usage_log_free_created_idx" ON "ai_usage_log" USING btree ("created_at" DESC NULLS LAST) WHERE "ai_usage_log"."free_plan";--> statement-breakpoint
ALTER TABLE "ai_usage_log" ADD CONSTRAINT "ai_usage_log_key_slot_ck" CHECK ("ai_usage_log"."key_slot" is null or "ai_usage_log"."key_slot" in ('primary', 'backup'));--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_ai_tokens_ck" CHECK ("plans"."ai_tokens_monthly" is null or "plans"."ai_tokens_monthly" >= 0);--> statement-breakpoint
-- Central AI (docs/central-ai/spec.md): start with today's keys. The admin key
-- becomes the App AI primary (its model kept for the Admin group; the other
-- groups use the provider's default until set). The Mock interviews key
-- becomes that area's primary, with its model and last test. The encrypted
-- values are copied as they are (same APP_ENCRYPTION_KEY).
INSERT INTO "ai_keys" ("area", "slot", "provider", "key_ciphertext", "key_last4", "models")
SELECT 'app', 'primary', c."admin_provider", c."admin_key_ciphertext", c."admin_key_last4",
  jsonb_build_object('quick', '', 'writing', '', 'reading', '', 'admin', coalesce(c."admin_model", ''))
FROM "app_ai_config" c
WHERE c."admin_key_ciphertext" IS NOT NULL
LIMIT 1
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "ai_keys" ("area", "slot", "provider", "key_ciphertext", "key_last4", "models", "last_test")
SELECT 'interviews', 'primary', m."ai_provider", m."ai_key_ciphertext", m."ai_key_last4",
  jsonb_build_object('default', coalesce(m."ai_model", '')),
  CASE WHEN m."ai_last_test_at" IS NULL THEN NULL ELSE jsonb_build_object(
    'ok', coalesce(m."ai_last_test_ok", false), 'at', to_char(m."ai_last_test_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'model', NULL, 'ms', 0, 'tokensIn', 0, 'tokensOut', 0, 'reply', NULL,
    'error', CASE WHEN coalesce(m."ai_last_test_ok", false) THEN NULL ELSE 'failed' END) END
FROM "mock_interview_config" m
WHERE m."id" = 'app' AND m."ai_key_ciphertext" IS NOT NULL
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "ai_settings" ("id") VALUES ('app') ON CONFLICT DO NOTHING;

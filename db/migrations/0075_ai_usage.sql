CREATE TABLE "ai_model_prices" (
	"provider" "ai_provider" NOT NULL,
	"model" text NOT NULL,
	"input_per_mtok_paise" integer DEFAULT 0 NOT NULL,
	"cached_per_mtok_paise" integer DEFAULT 0 NOT NULL,
	"output_per_mtok_paise" integer DEFAULT 0 NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_model_prices_provider_model_pk" PRIMARY KEY("provider","model"),
	CONSTRAINT "ai_model_prices_ck" CHECK ("ai_model_prices"."input_per_mtok_paise" >= 0 and "ai_model_prices"."cached_per_mtok_paise" >= 0 and "ai_model_prices"."output_per_mtok_paise" >= 0)
);
--> statement-breakpoint
CREATE TABLE "ai_usage_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"feature" text NOT NULL,
	"key_kind" text NOT NULL,
	"user_id" text,
	"provider" "ai_provider" NOT NULL,
	"model" text NOT NULL,
	"tokens_in" integer DEFAULT 0 NOT NULL,
	"tokens_cached" integer DEFAULT 0 NOT NULL,
	"tokens_out" integer DEFAULT 0 NOT NULL,
	"ok" boolean NOT NULL,
	"error" text,
	"duration_ms" integer DEFAULT 0 NOT NULL,
	"cost_paise" real,
	CONSTRAINT "ai_usage_log_key_kind_ck" CHECK ("ai_usage_log"."key_kind" in ('user', 'admin', 'module'))
);
--> statement-breakpoint
ALTER TABLE "retention_config" ADD COLUMN "ai_usage_log_days" integer DEFAULT 180 NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_model_prices" ADD CONSTRAINT "ai_model_prices_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_usage_log" ADD CONSTRAINT "ai_usage_log_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_usage_log_created_idx" ON "ai_usage_log" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ai_usage_log_feature_created_idx" ON "ai_usage_log" USING btree ("feature","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ai_usage_log_user_created_idx" ON "ai_usage_log" USING btree ("user_id","created_at" DESC NULLS LAST);
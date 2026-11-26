CREATE TABLE "ai_price_sync" (
	"id" text PRIMARY KEY DEFAULT 'app' NOT NULL,
	"usd_inr" real,
	"rate_source" text,
	"rate_at" timestamp with time zone,
	"last_run_at" timestamp with time zone,
	"last_summary" jsonb
);
--> statement-breakpoint
ALTER TABLE "ai_model_prices" ADD COLUMN "source" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_model_prices" ADD COLUMN "latest_input_paise" integer;--> statement-breakpoint
ALTER TABLE "ai_model_prices" ADD COLUMN "latest_cached_paise" integer;--> statement-breakpoint
ALTER TABLE "ai_model_prices" ADD COLUMN "latest_output_paise" integer;--> statement-breakpoint
ALTER TABLE "ai_model_prices" ADD COLUMN "latest_source" text;--> statement-breakpoint
ALTER TABLE "ai_model_prices" ADD COLUMN "latest_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ai_model_prices" ADD CONSTRAINT "ai_model_prices_source_ck" CHECK ("ai_model_prices"."source" in ('manual', 'list', 'ai') and ("ai_model_prices"."latest_source" is null or "ai_model_prices"."latest_source" in ('list', 'ai')));
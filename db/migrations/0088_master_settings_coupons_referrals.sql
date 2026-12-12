CREATE TABLE "coupon_config" (
	"id" text PRIMARY KEY DEFAULT 'app' NOT NULL,
	"coupons_enabled" boolean DEFAULT true NOT NULL,
	"targets" text[] DEFAULT '{plans,ai_interviews,packages}'::text[] NOT NULL,
	"free_interview_enabled" boolean DEFAULT true NOT NULL,
	"max_percent" integer DEFAULT 99 NOT NULL,
	"max_off_paise" integer,
	"links_enabled" boolean DEFAULT true NOT NULL,
	"link_days" integer DEFAULT 7 NOT NULL,
	"hold_minutes" integer DEFAULT 30 NOT NULL,
	"wrong_tries_per_hour" integer DEFAULT 10 NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coupon_config_ck" CHECK ("coupon_config"."max_percent" between 1 and 99 and ("coupon_config"."max_off_paise" is null or "coupon_config"."max_off_paise" between 100 and 10000000) and "coupon_config"."link_days" between 1 and 30 and "coupon_config"."hold_minutes" between 10 and 120 and "coupon_config"."wrong_tries_per_hour" between 3 and 50 and "coupon_config"."targets" <@ array['plans', 'ai_interviews', 'packages']::text[])
);
--> statement-breakpoint
ALTER TABLE "referral_config" DROP CONSTRAINT "referral_config_ck";--> statement-breakpoint
ALTER TABLE "referral_config" ADD COLUMN "program_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "referral_config" ADD COLUMN "targets" text[] DEFAULT '{plans,ai_interviews,packages}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "referral_config" ADD COLUMN "max_commission_tenths" integer DEFAULT 500 NOT NULL;--> statement-breakpoint
ALTER TABLE "referral_config" ADD COLUMN "min_payout_paise" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "referral_config" ADD COLUMN "sign_in_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "referral_config" ADD COLUMN "links_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "referral_config" ADD COLUMN "invite_hours" integer DEFAULT 24 NOT NULL;--> statement-breakpoint
ALTER TABLE "referral_config" ADD COLUMN "statements_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "referral_config" ADD COLUMN "statement_day" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "coupon_config" ADD CONSTRAINT "coupon_config_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_config" ADD CONSTRAINT "referral_config_ck" CHECK ("referral_config"."default_hold_days" between 0 and 90 and "referral_config"."link_lifetime_days" between 7 and 730 and "referral_config"."max_commission_tenths" between 0 and 500 and "referral_config"."min_payout_paise" between 0 and 10000000 and "referral_config"."invite_hours" between 1 and 168 and "referral_config"."statement_day" between 1 and 28 and "referral_config"."targets" <@ array['plans', 'ai_interviews', 'packages']::text[]);
--> statement-breakpoint
INSERT INTO "coupon_config" ("id") VALUES ('app') ON CONFLICT DO NOTHING;
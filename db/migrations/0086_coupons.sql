CREATE TABLE "coupon_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text,
	"code" text NOT NULL,
	"target" text NOT NULL,
	"accepted" boolean NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "coupon_redemptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"coupon_id" uuid NOT NULL,
	"code" text NOT NULL,
	"user_id" text,
	"user_name" text DEFAULT '' NOT NULL,
	"user_email" text DEFAULT '' NOT NULL,
	"target" text NOT NULL,
	"payment_order_id" uuid,
	"ai_interview_id" uuid,
	"price_paise" integer NOT NULL,
	"discount_paise" integer NOT NULL,
	"paid_paise" integer DEFAULT 0 NOT NULL,
	"status" text NOT NULL,
	"held_until" timestamp with time zone,
	"used_at" timestamp with time zone,
	"released_at" timestamp with time zone,
	"first_time" boolean DEFAULT false NOT NULL,
	"mode" text DEFAULT 'live' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coupon_redemptions_status_ck" CHECK ("coupon_redemptions"."status" in ('held', 'used', 'released') and "coupon_redemptions"."target" in ('plans', 'ai_interviews', 'packages') and "coupon_redemptions"."mode" in ('test', 'live')),
	CONSTRAINT "coupon_redemptions_money_ck" CHECK ("coupon_redemptions"."price_paise" >= 0 and "coupon_redemptions"."discount_paise" > 0 and "coupon_redemptions"."discount_paise" <= "coupon_redemptions"."price_paise" and "coupon_redemptions"."paid_paise" >= 0),
	CONSTRAINT "coupon_redemptions_used_ck" CHECK ("coupon_redemptions"."status" <> 'used' or "coupon_redemptions"."used_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "coupons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"kind" text NOT NULL,
	"value" integer DEFAULT 0 NOT NULL,
	"cap_paise" integer,
	"targets" text[] NOT NULL,
	"plan_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"billing" text[] NOT NULL,
	"payment_types" text[] NOT NULL,
	"first_payment_only" boolean DEFAULT false NOT NULL,
	"free_difficulty" text,
	"free_duration_min" integer,
	"audience" text DEFAULT 'anyone' NOT NULL,
	"emails" text[] DEFAULT '{}'::text[] NOT NULL,
	"total_limit" integer,
	"per_person_limit" integer,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"min_order_paise" integer,
	"paused" boolean DEFAULT false NOT NULL,
	"created_by" text,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coupons_code_ck" CHECK ("coupons"."code" ~ '^[A-Z0-9-]{3,30}$' and length("coupons"."note") <= 200),
	CONSTRAINT "coupons_kind_ck" CHECK ("coupons"."kind" in ('percent', 'amount', 'free_interview') and "coupons"."audience" in ('anyone', 'emails', 'new_users')),
	CONSTRAINT "coupons_value_ck" CHECK (("coupons"."kind" = 'percent' and "coupons"."value" between 1 and 99) or ("coupons"."kind" = 'amount' and "coupons"."value" between 100 and 10000000) or ("coupons"."kind" = 'free_interview' and "coupons"."value" = 0 and "coupons"."free_difficulty" is not null and "coupons"."free_duration_min" is not null and "coupons"."free_difficulty" in ('Easy', 'Medium', 'Hard') and "coupons"."free_duration_min" between 5 and 60)),
	CONSTRAINT "coupons_limits_ck" CHECK (("coupons"."total_limit" is null or "coupons"."total_limit" >= 1) and ("coupons"."per_person_limit" is null or "coupons"."per_person_limit" >= 1) and ("coupons"."cap_paise" is null or "coupons"."cap_paise" between 100 and 10000000) and ("coupons"."min_order_paise" is null or "coupons"."min_order_paise" between 100 and 10000000) and ("coupons"."starts_at" is null or "coupons"."ends_at" is null or "coupons"."ends_at" > "coupons"."starts_at") and coalesce(array_length("coupons"."emails", 1), 0) <= 500)
);
--> statement-breakpoint
ALTER TABLE "ai_interviews" DROP CONSTRAINT "ai_interviews_coverage_ck";--> statement-breakpoint
ALTER TABLE "payment_orders" ADD COLUMN "coupon_id" uuid;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD COLUMN "coupon_code" text;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD COLUMN "price_before_coupon_paise" integer;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD COLUMN "coupon_discount_paise" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD COLUMN "taxable_before_coupon_paise" integer;--> statement-breakpoint
ALTER TABLE "retention_config" ADD COLUMN "coupon_attempt_days" integer DEFAULT 90 NOT NULL;--> statement-breakpoint
ALTER TABLE "coupon_attempts" ADD CONSTRAINT "coupon_attempts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_coupon_id_coupons_id_fk" FOREIGN KEY ("coupon_id") REFERENCES "public"."coupons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_payment_order_id_payment_orders_id_fk" FOREIGN KEY ("payment_order_id") REFERENCES "public"."payment_orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_ai_interview_id_ai_interviews_id_fk" FOREIGN KEY ("ai_interview_id") REFERENCES "public"."ai_interviews"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "coupon_attempts_user_idx" ON "coupon_attempts" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "coupon_attempts_created_idx" ON "coupon_attempts" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "coupon_redemptions_coupon_idx" ON "coupon_redemptions" USING btree ("coupon_id","status");--> statement-breakpoint
CREATE INDEX "coupon_redemptions_user_idx" ON "coupon_redemptions" USING btree ("user_id","coupon_id");--> statement-breakpoint
CREATE INDEX "coupon_redemptions_created_idx" ON "coupon_redemptions" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "coupon_redemptions_order_uq" ON "coupon_redemptions" USING btree ("payment_order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "coupon_redemptions_interview_uq" ON "coupon_redemptions" USING btree ("ai_interview_id");--> statement-breakpoint
CREATE UNIQUE INDEX "coupons_code_uq" ON "coupons" USING btree ("code");--> statement-breakpoint
CREATE INDEX "coupons_created_idx" ON "coupons" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_coupon_id_coupons_id_fk" FOREIGN KEY ("coupon_id") REFERENCES "public"."coupons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_interviews" ADD CONSTRAINT "ai_interviews_coupon_ck" CHECK ("ai_interviews"."coverage" <> 'coupon' or "ai_interviews"."price_paise" = 0);--> statement-breakpoint
ALTER TABLE "ai_interviews" ADD CONSTRAINT "ai_interviews_coverage_ck" CHECK ("ai_interviews"."coverage" in ('plan', 'free', 'paid', 'credit', 'pack', 'coupon'));--> statement-breakpoint
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_coupon_ck" CHECK ("payment_orders"."coupon_discount_paise" >= 0 and (("payment_orders"."coupon_id" is null and "payment_orders"."coupon_code" is null and "payment_orders"."coupon_discount_paise" = 0) or ("payment_orders"."coupon_id" is not null and "payment_orders"."coupon_code" is not null and "payment_orders"."price_before_coupon_paise" is not null and "payment_orders"."coupon_discount_paise" > 0 and "payment_orders"."taxable_before_coupon_paise" > "payment_orders"."base_amount")));--> statement-breakpoint
-- Discount code uses are money records (coupons spec C24): like payment orders
-- and package purchases, the database refuses to delete them. Account deletion
-- clears user_id (ON DELETE SET NULL) instead.
CREATE OR REPLACE FUNCTION forbid_coupon_use_delete() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Discount code uses are never deleted (%).', OLD.id;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER coupon_redemptions_never_deleted
  BEFORE DELETE ON coupon_redemptions
  FOR EACH ROW EXECUTE FUNCTION forbid_coupon_use_delete();

ALTER TYPE "public"."order_kind" ADD VALUE 'ai_interview_package';--> statement-breakpoint
CREATE TABLE "interview_credits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"purchase_id" uuid NOT NULL,
	"user_id" text,
	"difficulty" text NOT NULL,
	"duration_min" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"value_paise" integer DEFAULT 0 NOT NULL,
	"used_by_interview_id" uuid,
	"used_at" timestamp with time zone,
	"given_back_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "interview_credits_difficulty_ck" CHECK ("interview_credits"."difficulty" in ('Easy', 'Medium', 'Hard')),
	CONSTRAINT "interview_credits_duration_ck" CHECK ("interview_credits"."duration_min" between 5 and 60),
	CONSTRAINT "interview_credits_value_ck" CHECK ("interview_credits"."value_paise" >= 0),
	CONSTRAINT "interview_credits_used_ck" CHECK ("interview_credits"."used_by_interview_id" is null or "interview_credits"."used_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "interview_package_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"package_id" uuid NOT NULL,
	"difficulty" text NOT NULL,
	"duration_min" integer NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "interview_package_items_difficulty_ck" CHECK ("interview_package_items"."difficulty" in ('Easy', 'Medium', 'Hard')),
	CONSTRAINT "interview_package_items_duration_ck" CHECK ("interview_package_items"."duration_min" between 5 and 60),
	CONSTRAINT "interview_package_items_count_ck" CHECK ("interview_package_items"."count" between 1 and 50)
);
--> statement-breakpoint
CREATE TABLE "interview_package_purchases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text,
	"user_name" text DEFAULT '' NOT NULL,
	"user_email" text DEFAULT '' NOT NULL,
	"package_id" uuid,
	"payment_order_id" uuid,
	"package_name" text NOT NULL,
	"items" jsonb NOT NULL,
	"actual_paise" integer NOT NULL,
	"one_by_one_paise" integer NOT NULL,
	"price_paise" integer NOT NULL,
	"validity_days" integer NOT NULL,
	"purchased_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"source" text NOT NULL,
	"added_by" text,
	"note" text,
	"expiry_reminder_sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "interview_package_purchases_source_ck" CHECK ("interview_package_purchases"."source" in ('paid', 'admin')),
	CONSTRAINT "interview_package_purchases_source_rules_ck" CHECK (("interview_package_purchases"."source" = 'paid' and "interview_package_purchases"."payment_order_id" is not null) or ("interview_package_purchases"."source" = 'admin' and "interview_package_purchases"."payment_order_id" is null and "interview_package_purchases"."price_paise" = 0 and length(coalesce("interview_package_purchases"."note", '')) >= 10)),
	CONSTRAINT "interview_package_purchases_money_ck" CHECK ("interview_package_purchases"."actual_paise" >= 0 and "interview_package_purchases"."one_by_one_paise" >= 0 and "interview_package_purchases"."price_paise" >= 0 and "interview_package_purchases"."validity_days" between 1 and 730 and "interview_package_purchases"."expires_at" > "interview_package_purchases"."purchased_at")
);
--> statement-breakpoint
CREATE TABLE "interview_packages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"popular" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"validity_days" integer NOT NULL,
	"discount_percent" integer NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"first_activated_at" timestamp with time zone,
	"created_by" text,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "interview_packages_status_ck" CHECK ("interview_packages"."status" in ('draft', 'active', 'archived')),
	CONSTRAINT "interview_packages_name_ck" CHECK (length("interview_packages"."name") between 2 and 60 and length("interview_packages"."description") <= 200),
	CONSTRAINT "interview_packages_numbers_ck" CHECK ("interview_packages"."validity_days" between 7 and 730 and "interview_packages"."discount_percent" between 0 and 90),
	CONSTRAINT "interview_packages_active_ck" CHECK ("interview_packages"."status" <> 'active' or "interview_packages"."first_activated_at" is not null)
);
--> statement-breakpoint
ALTER TABLE "ai_interviews" DROP CONSTRAINT "ai_interviews_coverage_ck";--> statement-breakpoint
ALTER TABLE "payment_orders" DROP CONSTRAINT "payment_orders_kind_period_ck";--> statement-breakpoint
ALTER TABLE "ai_interviews" ADD COLUMN "credit_id" uuid;--> statement-breakpoint
ALTER TABLE "mock_interview_config" ADD COLUMN "package_gateway_fee_percent" real DEFAULT 2.36 NOT NULL;--> statement-breakpoint
ALTER TABLE "mock_interview_config" ADD COLUMN "package_min_margin_percent" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "mock_interview_config" ADD COLUMN "package_cost_estimate" jsonb DEFAULT '{"Easy": 40, "Medium": 60, "Hard": 90}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "mock_interview_config" ADD COLUMN "package_min_sample" integer DEFAULT 10 NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD COLUMN "interview_package_id" uuid;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD COLUMN "package_snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "interview_credits" ADD CONSTRAINT "interview_credits_purchase_id_interview_package_purchases_id_fk" FOREIGN KEY ("purchase_id") REFERENCES "public"."interview_package_purchases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_credits" ADD CONSTRAINT "interview_credits_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_credits" ADD CONSTRAINT "interview_credits_used_by_interview_id_ai_interviews_id_fk" FOREIGN KEY ("used_by_interview_id") REFERENCES "public"."ai_interviews"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_package_items" ADD CONSTRAINT "interview_package_items_package_id_interview_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."interview_packages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_package_purchases" ADD CONSTRAINT "interview_package_purchases_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_package_purchases" ADD CONSTRAINT "interview_package_purchases_package_id_interview_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."interview_packages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_package_purchases" ADD CONSTRAINT "interview_package_purchases_payment_order_id_payment_orders_id_fk" FOREIGN KEY ("payment_order_id") REFERENCES "public"."payment_orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_package_purchases" ADD CONSTRAINT "interview_package_purchases_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_packages" ADD CONSTRAINT "interview_packages_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_packages" ADD CONSTRAINT "interview_packages_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "interview_credits_available_idx" ON "interview_credits" USING btree ("user_id","difficulty","duration_min","expires_at") WHERE "interview_credits"."used_at" is null;--> statement-breakpoint
CREATE INDEX "interview_credits_purchase_idx" ON "interview_credits" USING btree ("purchase_id");--> statement-breakpoint
CREATE UNIQUE INDEX "interview_credits_interview_uq" ON "interview_credits" USING btree ("used_by_interview_id");--> statement-breakpoint
CREATE UNIQUE INDEX "interview_package_items_type_uq" ON "interview_package_items" USING btree ("package_id","difficulty","duration_min");--> statement-breakpoint
CREATE UNIQUE INDEX "interview_package_purchases_order_uq" ON "interview_package_purchases" USING btree ("payment_order_id");--> statement-breakpoint
CREATE INDEX "interview_package_purchases_user_idx" ON "interview_package_purchases" USING btree ("user_id","purchased_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "interview_package_purchases_purchased_idx" ON "interview_package_purchases" USING btree ("purchased_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "interview_package_purchases_package_idx" ON "interview_package_purchases" USING btree ("package_id");--> statement-breakpoint
CREATE INDEX "interview_packages_status_sort_idx" ON "interview_packages" USING btree ("status","sort_order");--> statement-breakpoint
ALTER TABLE "ai_interviews" ADD CONSTRAINT "ai_interviews_credit_id_interview_credits_id_fk" FOREIGN KEY ("credit_id") REFERENCES "public"."interview_credits"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_interview_package_id_interview_packages_id_fk" FOREIGN KEY ("interview_package_id") REFERENCES "public"."interview_packages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_interviews_credit_idx" ON "ai_interviews" USING btree ("credit_id");--> statement-breakpoint
ALTER TABLE "ai_interviews" ADD CONSTRAINT "ai_interviews_pack_ck" CHECK ("ai_interviews"."coverage" <> 'pack' or ("ai_interviews"."credit_id" is not null and "ai_interviews"."price_paise" = 0));--> statement-breakpoint
ALTER TABLE "ai_interviews" ADD CONSTRAINT "ai_interviews_coverage_ck" CHECK ("ai_interviews"."coverage" in ('plan', 'free', 'paid', 'credit', 'pack'));--> statement-breakpoint
ALTER TABLE "mock_interview_config" ADD CONSTRAINT "mic_package_settings_ck" CHECK ("mock_interview_config"."package_gateway_fee_percent" between 0 and 20 and "mock_interview_config"."package_min_margin_percent" between 0 and 90 and "mock_interview_config"."package_min_sample" between 1 and 1000);--> statement-breakpoint
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_package_ck" CHECK ("payment_orders"."kind"::text <> 'ai_interview_package' or "payment_orders"."package_snapshot" is not null);--> statement-breakpoint
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_kind_period_ck" CHECK (("payment_orders"."kind"::text in ('ai_interview', 'ai_interview_package') and "payment_orders"."period" is null) or ("payment_orders"."kind"::text not in ('ai_interview', 'ai_interview_package') and "payment_orders"."period" is not null));--> statement-breakpoint
-- AI interview package purchases and credits are money records (spec §3): like
-- payment orders (migration 0068), the database refuses to delete them. Account
-- deletion clears user_id (ON DELETE SET NULL) instead.
CREATE OR REPLACE FUNCTION forbid_package_money_delete() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'AI interview package purchases and credits are never deleted (% %).', TG_TABLE_NAME, OLD.id;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER interview_package_purchases_never_deleted
  BEFORE DELETE ON interview_package_purchases
  FOR EACH ROW EXECUTE FUNCTION forbid_package_money_delete();
--> statement-breakpoint
CREATE TRIGGER interview_credits_never_deleted
  BEFORE DELETE ON interview_credits
  FOR EACH ROW EXECUTE FUNCTION forbid_package_money_delete();

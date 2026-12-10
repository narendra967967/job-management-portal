CREATE TABLE "partner_account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "partner_session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "partner_session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "partner_verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "referral_commissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"partner_id" text NOT NULL,
	"coupon_id" uuid NOT NULL,
	"redemption_id" uuid NOT NULL,
	"payment_order_id" uuid NOT NULL,
	"target" text NOT NULL,
	"base_paise" integer NOT NULL,
	"percent_tenths" integer NOT NULL,
	"commission_paise" integer NOT NULL,
	"available_from" timestamp with time zone NOT NULL,
	"reversed_at" timestamp with time zone,
	"reversed_by" text,
	"reversed_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "referral_commissions_target_ck" CHECK ("referral_commissions"."target" in ('plans', 'ai_interviews', 'packages')),
	CONSTRAINT "referral_commissions_money_ck" CHECK ("referral_commissions"."base_paise" >= 0 and "referral_commissions"."percent_tenths" between 0 and 500 and "referral_commissions"."commission_paise" >= 0 and "referral_commissions"."commission_paise" <= "referral_commissions"."base_paise"),
	CONSTRAINT "referral_commissions_reversal_ck" CHECK (("referral_commissions"."reversed_at" is null and "referral_commissions"."reversed_reason" is null) or ("referral_commissions"."reversed_at" is not null and length("referral_commissions"."reversed_reason") between 10 and 300))
);
--> statement-breakpoint
CREATE TABLE "referral_config" (
	"id" text PRIMARY KEY DEFAULT 'app' NOT NULL,
	"default_hold_days" integer DEFAULT 7 NOT NULL,
	"link_lifetime_days" integer DEFAULT 180 NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "referral_config_ck" CHECK ("referral_config"."default_hold_days" between 0 and 90 and "referral_config"."link_lifetime_days" between 7 and 730)
);
--> statement-breakpoint
CREATE TABLE "referral_partners" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"links" text[] DEFAULT '{}'::text[] NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"hold_days" integer DEFAULT 7 NOT NULL,
	"link_token_hash" text,
	"link_active" boolean DEFAULT true NOT NULL,
	"link_expires_at" timestamp with time zone,
	"last_link_visit_at" timestamp with time zone,
	"invited_at" timestamp with time zone,
	"last_sign_in_at" timestamp with time zone,
	"statement_sent_for" text,
	"created_by" text,
	"updated_by" text,
	CONSTRAINT "referral_partners_email_ck" CHECK ("referral_partners"."email" = lower("referral_partners"."email") and length("referral_partners"."email") between 3 and 254),
	CONSTRAINT "referral_partners_fields_ck" CHECK ("referral_partners"."status" in ('active', 'paused', 'ended') and "referral_partners"."hold_days" between 0 and 90 and length("referral_partners"."name") between 2 and 80 and length("referral_partners"."note") <= 300 and coalesce(array_length("referral_partners"."links", 1), 0) <= 5)
);
--> statement-breakpoint
CREATE TABLE "referral_payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"partner_id" text NOT NULL,
	"amount_paise" integer NOT NULL,
	"paid_on" timestamp with time zone NOT NULL,
	"method" text NOT NULL,
	"reference" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"recorded_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "referral_payouts_ck" CHECK ("referral_payouts"."amount_paise" > 0 and "referral_payouts"."method" in ('bank', 'upi', 'other') and length("referral_payouts"."reference") between 4 and 60 and length("referral_payouts"."note") <= 300)
);
--> statement-breakpoint
ALTER TABLE "coupons" DROP CONSTRAINT "coupons_kind_ck";--> statement-breakpoint
ALTER TABLE "coupons" DROP CONSTRAINT "coupons_value_ck";--> statement-breakpoint
ALTER TABLE "coupons" ADD COLUMN "partner_id" text;--> statement-breakpoint
ALTER TABLE "coupons" ADD COLUMN "referral_terms" jsonb;--> statement-breakpoint
ALTER TABLE "partner_account" ADD CONSTRAINT "partner_account_user_id_referral_partners_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."referral_partners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_session" ADD CONSTRAINT "partner_session_user_id_referral_partners_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."referral_partners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_commissions" ADD CONSTRAINT "referral_commissions_partner_id_referral_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."referral_partners"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_commissions" ADD CONSTRAINT "referral_commissions_coupon_id_coupons_id_fk" FOREIGN KEY ("coupon_id") REFERENCES "public"."coupons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_commissions" ADD CONSTRAINT "referral_commissions_redemption_id_coupon_redemptions_id_fk" FOREIGN KEY ("redemption_id") REFERENCES "public"."coupon_redemptions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_commissions" ADD CONSTRAINT "referral_commissions_payment_order_id_payment_orders_id_fk" FOREIGN KEY ("payment_order_id") REFERENCES "public"."payment_orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_commissions" ADD CONSTRAINT "referral_commissions_reversed_by_user_id_fk" FOREIGN KEY ("reversed_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_config" ADD CONSTRAINT "referral_config_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_partners" ADD CONSTRAINT "referral_partners_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_partners" ADD CONSTRAINT "referral_partners_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_payouts" ADD CONSTRAINT "referral_payouts_partner_id_referral_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."referral_partners"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_payouts" ADD CONSTRAINT "referral_payouts_recorded_by_user_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "partner_account_user_idx" ON "partner_account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "partner_session_user_idx" ON "partner_session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "partner_verification_identifier_idx" ON "partner_verification" USING btree ("identifier");--> statement-breakpoint
CREATE UNIQUE INDEX "referral_commissions_redemption_uq" ON "referral_commissions" USING btree ("redemption_id");--> statement-breakpoint
CREATE UNIQUE INDEX "referral_commissions_order_uq" ON "referral_commissions" USING btree ("payment_order_id");--> statement-breakpoint
CREATE INDEX "referral_commissions_partner_idx" ON "referral_commissions" USING btree ("partner_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "referral_commissions_created_idx" ON "referral_commissions" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "referral_partners_email_uq" ON "referral_partners" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "referral_partners_link_uq" ON "referral_partners" USING btree ("link_token_hash");--> statement-breakpoint
CREATE INDEX "referral_payouts_partner_idx" ON "referral_payouts" USING btree ("partner_id","paid_on" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "referral_payouts_paid_idx" ON "referral_payouts" USING btree ("paid_on" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_partner_id_referral_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."referral_partners"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "coupons_partner_idx" ON "coupons" USING btree ("partner_id");--> statement-breakpoint
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_referral_ck" CHECK (("coupons"."kind" = 'referral' and "coupons"."partner_id" is not null and "coupons"."referral_terms" is not null and "coupons"."audience" <> 'emails') or ("coupons"."kind" <> 'referral' and "coupons"."partner_id" is null and "coupons"."referral_terms" is null));--> statement-breakpoint
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_kind_ck" CHECK ("coupons"."kind" in ('percent', 'amount', 'free_interview', 'referral') and "coupons"."audience" in ('anyone', 'emails', 'new_users'));--> statement-breakpoint
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_value_ck" CHECK (("coupons"."kind" = 'percent' and "coupons"."value" between 1 and 99) or ("coupons"."kind" = 'amount' and "coupons"."value" between 100 and 10000000) or ("coupons"."kind" = 'referral' and "coupons"."value" = 0) or ("coupons"."kind" = 'free_interview' and "coupons"."value" = 0 and "coupons"."free_difficulty" is not null and "coupons"."free_duration_min" is not null and "coupons"."free_difficulty" in ('Easy', 'Medium', 'Hard') and "coupons"."free_duration_min" between 5 and 60));--> statement-breakpoint
-- Referral commission and payouts are money records (referrals spec F35): like
-- payment orders and coupon uses, the database refuses to delete them.
CREATE OR REPLACE FUNCTION forbid_referral_money_delete() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Referral commission and payouts are never deleted (% %).', TG_TABLE_NAME, OLD.id;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER referral_commissions_never_deleted
  BEFORE DELETE ON referral_commissions
  FOR EACH ROW EXECUTE FUNCTION forbid_referral_money_delete();
--> statement-breakpoint
CREATE TRIGGER referral_payouts_never_deleted
  BEFORE DELETE ON referral_payouts
  FOR EACH ROW EXECUTE FUNCTION forbid_referral_money_delete();
--> statement-breakpoint
INSERT INTO referral_config (id) VALUES ('app') ON CONFLICT (id) DO NOTHING;

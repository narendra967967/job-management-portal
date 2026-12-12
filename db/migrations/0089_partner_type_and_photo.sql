CREATE TABLE "referral_partner_photos" (
	"partner_id" text PRIMARY KEY NOT NULL,
	"content_type" text NOT NULL,
	"data" "bytea" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "referral_partners" ADD COLUMN "partner_type" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "referral_partners" ADD COLUMN "partner_type_other" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "referral_partner_photos" ADD CONSTRAINT "referral_partner_photos_partner_id_referral_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."referral_partners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_partners" ADD CONSTRAINT "referral_partners_type_ck" CHECK ("referral_partners"."partner_type" in ('', 'influencer', 'teacher', 'coach', 'college', 'recruiter', 'community', 'writer', 'student', 'agency', 'other') and length("referral_partners"."partner_type_other") <= 40 and (("referral_partners"."partner_type" = 'other') = ("referral_partners"."partner_type_other" <> '')));
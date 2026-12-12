CREATE TABLE "referral_payout_proofs" (
	"payout_id" uuid PRIMARY KEY NOT NULL,
	"content_type" text NOT NULL,
	"data" "bytea" NOT NULL,
	"uploaded_by" text,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "referral_payout_proofs_ck" CHECK ("referral_payout_proofs"."content_type" in ('image/jpeg', 'image/png', 'image/webp') and octet_length("referral_payout_proofs"."data") between 1 and 1048576)
);
--> statement-breakpoint
ALTER TABLE "referral_payout_proofs" ADD CONSTRAINT "referral_payout_proofs_payout_id_referral_payouts_id_fk" FOREIGN KEY ("payout_id") REFERENCES "public"."referral_payouts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_payout_proofs" ADD CONSTRAINT "referral_payout_proofs_uploaded_by_user_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
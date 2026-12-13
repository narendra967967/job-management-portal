ALTER TYPE "public"."ai_provider" ADD VALUE 'sarvam';--> statement-breakpoint
CREATE TABLE "voice_provider_keys" (
	"provider" text PRIMARY KEY NOT NULL,
	"key_ciphertext" text NOT NULL,
	"key_last4" text NOT NULL,
	"price_per_1k_paise" integer NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_interviews" ADD COLUMN "voice_chars" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "voice_provider_keys" ADD CONSTRAINT "voice_provider_keys_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
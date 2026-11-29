CREATE TABLE "ai_action_uses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"action" text NOT NULL,
	"lead_id" uuid,
	"used_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_settings" ADD COLUMN "action_limits" jsonb;--> statement-breakpoint
ALTER TABLE "ai_action_uses" ADD CONSTRAINT "ai_action_uses_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_action_uses_user_idx" ON "ai_action_uses" USING btree ("user_id","action","used_at");
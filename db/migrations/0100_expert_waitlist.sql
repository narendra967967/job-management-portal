CREATE TABLE "expert_waitlist" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"user_id" text,
	"interviewer" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"notified_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "expert_waitlist" ADD CONSTRAINT "expert_waitlist_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "expert_waitlist_email_uq" ON "expert_waitlist" USING btree ("email");--> statement-breakpoint
CREATE INDEX "expert_waitlist_created_idx" ON "expert_waitlist" USING btree ("created_at");
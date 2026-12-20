CREATE TABLE "interview_archives" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"archived_at" timestamp with time zone DEFAULT now() NOT NULL,
	"interview_ids" uuid[] NOT NULL,
	"restored_at" timestamp with time zone,
	"restored_by" text,
	"restored_by_admin_id" text,
	"restored_by_admin_name" text DEFAULT '' NOT NULL,
	"ticket_number" integer,
	"restore_note" text DEFAULT '' NOT NULL,
	CONSTRAINT "interview_archives_contents_ck" CHECK (cardinality("interview_archives"."interview_ids") > 0),
	CONSTRAINT "interview_archives_lengths_ck" CHECK (length("interview_archives"."name") <= 60 and length("interview_archives"."restore_note") <= 500),
	CONSTRAINT "interview_archives_restored_ck" CHECK (("interview_archives"."restored_at" is null) = ("interview_archives"."restored_by" is null)
        and ("interview_archives"."restored_by" is null or "interview_archives"."restored_by" in ('user', 'admin'))
        and ("interview_archives"."restored_by" is not distinct from 'admin') = ("interview_archives"."ticket_number" is not null)
        and ("interview_archives"."restored_by" is not distinct from 'admin' or "interview_archives"."restore_note" = ''))
);
--> statement-breakpoint
ALTER TABLE "ai_interviews" ADD COLUMN "archive_id" uuid;--> statement-breakpoint
ALTER TABLE "interview_archives" ADD CONSTRAINT "interview_archives_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_archives" ADD CONSTRAINT "interview_archives_restored_by_admin_id_user_id_fk" FOREIGN KEY ("restored_by_admin_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "interview_archives_latest_idx" ON "interview_archives" USING btree ("archived_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "interview_archives_status_idx" ON "interview_archives" USING btree ("restored_by","archived_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "interview_archives_user_idx" ON "interview_archives" USING btree ("user_id","archived_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "ai_interviews" ADD CONSTRAINT "ai_interviews_archive_id_interview_archives_id_fk" FOREIGN KEY ("archive_id") REFERENCES "public"."interview_archives"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_interviews_archive_idx" ON "ai_interviews" USING btree ("archive_id") WHERE "ai_interviews"."archive_id" is not null;--> statement-breakpoint
CREATE INDEX "support_tickets_number_idx" ON "support_tickets" USING btree ("number");--> statement-breakpoint
CREATE INDEX "support_tickets_user_idx" ON "support_tickets" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "user_mobile_digits_idx" ON "user" USING btree (right(regexp_replace("mobile", '[^0-9]', '', 'g'), 10));
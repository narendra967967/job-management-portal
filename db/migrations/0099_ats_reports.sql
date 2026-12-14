CREATE TABLE "ats_config" (
	"id" text PRIMARY KEY DEFAULT 'app' NOT NULL,
	"hold_minutes" integer DEFAULT 180 NOT NULL,
	"confirm_minutes" integer DEFAULT 10080 NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ats_config_ck" CHECK ("ats_config"."hold_minutes" between 5 and 10080 and "ats_config"."confirm_minutes" between 60 and 43200)
);
--> statement-breakpoint
CREATE TABLE "ats_public_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"user_id" text,
	"file_name" text DEFAULT '' NOT NULL,
	"file_ext" text,
	"file" "bytea",
	"resume_text" text NOT NULL,
	"kind" text NOT NULL,
	"role" text NOT NULL,
	"job_text" text DEFAULT '' NOT NULL,
	"findings" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ats_report_uses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"report_id" uuid NOT NULL,
	"used_at" timestamp with time zone DEFAULT now() NOT NULL,
	"plan_ends_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "ats_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"started_at" timestamp with time zone,
	"origin" text DEFAULT 'app' NOT NULL,
	"resume_id" uuid,
	"resume_label" text NOT NULL,
	"resume_text" text NOT NULL,
	"kind" text NOT NULL,
	"role" text NOT NULL,
	"company" text DEFAULT '' NOT NULL,
	"lead_id" uuid,
	"job_text" text DEFAULT '' NOT NULL,
	"score" integer,
	"result" jsonb,
	"seen_at" timestamp with time zone,
	CONSTRAINT "ats_reports_values_ck" CHECK ("ats_reports"."status" in ('waiting', 'running', 'ready', 'failed') and "ats_reports"."origin" in ('app', 'public') and "ats_reports"."kind" in ('role', 'jd', 'lead')),
	CONSTRAINT "ats_reports_ready_ck" CHECK ("ats_reports"."status" <> 'ready' or ("ats_reports"."score" between 0 and 100 and "ats_reports"."result" is not null))
);
--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "ats_reports_limit" integer DEFAULT 0;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "ats_reports_period" text DEFAULT 'day' NOT NULL;--> statement-breakpoint
ALTER TABLE "ats_config" ADD CONSTRAINT "ats_config_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ats_public_checks" ADD CONSTRAINT "ats_public_checks_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ats_report_uses" ADD CONSTRAINT "ats_report_uses_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ats_reports" ADD CONSTRAINT "ats_reports_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ats_reports" ADD CONSTRAINT "ats_reports_resume_id_resumes_id_fk" FOREIGN KEY ("resume_id") REFERENCES "public"."resumes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ats_reports" ADD CONSTRAINT "ats_reports_lead_id_job_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."job_leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ats_public_checks_token_uq" ON "ats_public_checks" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "ats_public_checks_expires_idx" ON "ats_public_checks" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "ats_public_checks_user_idx" ON "ats_public_checks" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ats_report_uses_report_uq" ON "ats_report_uses" USING btree ("report_id");--> statement-breakpoint
CREATE INDEX "ats_report_uses_user_idx" ON "ats_report_uses" USING btree ("user_id","used_at");--> statement-breakpoint
CREATE INDEX "ats_reports_user_idx" ON "ats_reports" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_ats_reports_ck" CHECK (("plans"."ats_reports_limit" is null or "plans"."ats_reports_limit" between 0 and 1000) and "plans"."ats_reports_period" in ('day', 'month', 'total'));--> statement-breakpoint
UPDATE "plans" SET "ats_reports_limit" = 2, "ats_reports_period" = 'total', "allow_ats_check" = true WHERE "is_free";--> statement-breakpoint
UPDATE "plans" SET "ats_reports_limit" = 10, "ats_reports_period" = 'day' WHERE NOT "is_free" AND "allow_ats_check";--> statement-breakpoint
INSERT INTO "ats_config" ("id") VALUES ('app') ON CONFLICT DO NOTHING;

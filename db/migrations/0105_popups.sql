CREATE TABLE "popup_counts" (
	"popup_id" uuid NOT NULL,
	"day" date NOT NULL,
	"page" text NOT NULL,
	"shown" integer DEFAULT 0 NOT NULL,
	"closed" integer DEFAULT 0 NOT NULL,
	"clicked" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "popup_counts_popup_id_day_page_pk" PRIMARY KEY("popup_id","day","page"),
	CONSTRAINT "popup_counts_ck" CHECK ("popup_counts"."shown" >= 0 and "popup_counts"."closed" >= 0 and "popup_counts"."clicked" >= 0 and length("popup_counts"."page") between 1 and 200)
);
--> statement-breakpoint
CREATE TABLE "popup_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"popup_id" uuid NOT NULL,
	"content_type" text NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "popup_images_file_ck" CHECK ("popup_images"."content_type" in ('image/jpeg', 'image/png', 'image/webp') and octet_length("popup_images"."data") between 1 and 1048576)
);
--> statement-breakpoint
CREATE TABLE "popup_seen" (
	"user_id" text NOT NULL,
	"popup_id" uuid NOT NULL,
	"times" integer DEFAULT 1 NOT NULL,
	"last_at" timestamp with time zone DEFAULT now() NOT NULL,
	"clicked_at" timestamp with time zone,
	CONSTRAINT "popup_seen_user_id_popup_id_pk" PRIMARY KEY("user_id","popup_id"),
	CONSTRAINT "popup_seen_times_ck" CHECK ("popup_seen"."times" >= 1)
);
--> statement-breakpoint
CREATE TABLE "popup_settings" (
	"id" text PRIMARY KEY DEFAULT 'app' NOT NULL,
	"all_off" boolean DEFAULT false NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "popup_settings_one_ck" CHECK ("popup_settings"."id" = 'app')
);
--> statement-breakpoint
CREATE TABLE "popups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"state" text DEFAULT 'draft' NOT NULL,
	"area" text DEFAULT 'public' NOT NULL,
	"priority" integer NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"coupon_id" uuid,
	"design" jsonb NOT NULL,
	"content" jsonb NOT NULL,
	"rules" jsonb NOT NULL,
	"created_by" text,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "popups_state_ck" CHECK ("popups"."state" in ('draft', 'live', 'paused', 'ended') and "popups"."area" in ('public', 'dashboard', 'both')),
	CONSTRAINT "popups_name_ck" CHECK (length(btrim("popups"."name")) between 1 and 80 and "popups"."priority" >= 1),
	CONSTRAINT "popups_live_dates_ck" CHECK ("popups"."state" <> 'live' or "popups"."starts_at" is null or "popups"."ends_at" is null or "popups"."ends_at" > "popups"."starts_at"),
	CONSTRAINT "popups_shape_ck" CHECK (jsonb_typeof("popups"."design") = 'object' and jsonb_typeof("popups"."content") = 'object' and jsonb_typeof("popups"."rules") = 'object')
);
--> statement-breakpoint
ALTER TABLE "popup_counts" ADD CONSTRAINT "popup_counts_popup_id_popups_id_fk" FOREIGN KEY ("popup_id") REFERENCES "public"."popups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "popup_images" ADD CONSTRAINT "popup_images_popup_id_popups_id_fk" FOREIGN KEY ("popup_id") REFERENCES "public"."popups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "popup_seen" ADD CONSTRAINT "popup_seen_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "popup_seen" ADD CONSTRAINT "popup_seen_popup_id_popups_id_fk" FOREIGN KEY ("popup_id") REFERENCES "public"."popups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "popup_settings" ADD CONSTRAINT "popup_settings_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "popups" ADD CONSTRAINT "popups_coupon_id_coupons_id_fk" FOREIGN KEY ("coupon_id") REFERENCES "public"."coupons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "popups" ADD CONSTRAINT "popups_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "popups" ADD CONSTRAINT "popups_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "popup_images_popup_uq" ON "popup_images" USING btree ("popup_id");--> statement-breakpoint
CREATE INDEX "popup_seen_popup_idx" ON "popup_seen" USING btree ("popup_id");--> statement-breakpoint
CREATE INDEX "popups_live_idx" ON "popups" USING btree ("priority") WHERE "popups"."state" = 'live';
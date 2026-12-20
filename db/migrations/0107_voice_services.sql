ALTER TYPE "public"."ai_provider" ADD VALUE 'murf';--> statement-breakpoint
ALTER TYPE "public"."ai_provider" ADD VALUE 'gnani';--> statement-breakpoint
ALTER TABLE "ai_interviews" ADD COLUMN "voice_id" text;--> statement-breakpoint
ALTER TABLE "mock_interview_config" ADD COLUMN "voice_services" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "mock_interview_config" ADD COLUMN "interviewer_by_kind" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
-- Sarvam keeps the voices and sound it had. Murf and Gnani start switched off, at the same loudness.
UPDATE "mock_interview_config" SET "voice_services" = jsonb_build_array(
  jsonb_build_object('id', 'murf', 'on', false, 'voices', '["anisha", "kavya", "nimisha", "samar", "pranav"]'::jsonb, 'sound', jsonb_build_object('rate', 0, 'pitch', 0, 'loudness', coalesce("voice_sound"->'loudness', '1'::jsonb))),
  jsonb_build_object('id', 'sarvam', 'on', true, 'voices', to_jsonb("voices"), 'sound', "voice_sound"),
  jsonb_build_object('id', 'gnani', 'on', false, 'voices', '["priya", "sunaina", "shlok"]'::jsonb, 'sound', jsonb_build_object('speed', 'normal', 'loudness', coalesce("voice_sound"->'loudness', '1'::jsonb)))
);

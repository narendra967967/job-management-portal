ALTER TABLE "mock_interview_config" ADD COLUMN "talk_on" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "mock_interview_config" ADD COLUMN "voice_provider" text DEFAULT 'goonj' NOT NULL;--> statement-breakpoint
ALTER TABLE "mock_interview_config" ADD COLUMN "voices" text[] DEFAULT '{divya,sameer}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "mock_interview_config" ADD COLUMN "default_voice" text DEFAULT 'divya' NOT NULL;--> statement-breakpoint
ALTER TABLE "mock_interview_config" ADD COLUMN "voice_pace" text DEFAULT 'normal' NOT NULL;--> statement-breakpoint
ALTER TABLE "mock_interview_config" ADD COLUMN "talk_silence_sec" integer DEFAULT 4 NOT NULL;--> statement-breakpoint
ALTER TABLE "mock_interview_config" ADD COLUMN "talk_countdown_sec" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "mock_interview_config" ADD CONSTRAINT "mic_talk_ck" CHECK ("mock_interview_config"."talk_silence_sec" between 2 and 10 and "mock_interview_config"."talk_countdown_sec" between 0 and 5 and cardinality("mock_interview_config"."voices") >= 1);
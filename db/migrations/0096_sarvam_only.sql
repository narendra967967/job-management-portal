ALTER TABLE "mock_interview_config" ALTER COLUMN "voice_provider" SET DEFAULT 'sarvam';--> statement-breakpoint
ALTER TABLE "mock_interview_config" ALTER COLUMN "voices" SET DEFAULT '{zarina,shubh}'::text[];--> statement-breakpoint
ALTER TABLE "mock_interview_config" ALTER COLUMN "default_voice" SET DEFAULT 'zarina';--> statement-breakpoint
ALTER TABLE "mock_interview_config" DROP COLUMN "voice_pace";--> statement-breakpoint
-- goonj is gone: whoever still had it gets Sarvam's usual two voices.
UPDATE "mock_interview_config" SET "voice_provider" = 'sarvam', "voices" = '{zarina,shubh}'::text[], "default_voice" = 'zarina' WHERE "voice_provider" <> 'sarvam';

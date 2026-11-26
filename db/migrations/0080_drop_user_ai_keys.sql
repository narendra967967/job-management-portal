ALTER TABLE "app_ai_config" DROP COLUMN "admin_provider";--> statement-breakpoint
ALTER TABLE "app_ai_config" DROP COLUMN "admin_model";--> statement-breakpoint
ALTER TABLE "app_ai_config" DROP COLUMN "admin_key_ciphertext";--> statement-breakpoint
ALTER TABLE "app_ai_config" DROP COLUMN "admin_key_last4";--> statement-breakpoint
ALTER TABLE "mock_interview_config" DROP COLUMN "ai_provider";--> statement-breakpoint
ALTER TABLE "mock_interview_config" DROP COLUMN "ai_model";--> statement-breakpoint
ALTER TABLE "mock_interview_config" DROP COLUMN "ai_key_ciphertext";--> statement-breakpoint
ALTER TABLE "mock_interview_config" DROP COLUMN "ai_key_last4";--> statement-breakpoint
ALTER TABLE "mock_interview_config" DROP COLUMN "ai_last_test_ok";--> statement-breakpoint
ALTER TABLE "mock_interview_config" DROP COLUMN "ai_last_test_at";--> statement-breakpoint
ALTER TABLE "user_settings" DROP COLUMN "ai_provider";--> statement-breakpoint
ALTER TABLE "user_settings" DROP COLUMN "ai_model";--> statement-breakpoint
ALTER TABLE "user_settings" DROP COLUMN "ai_key_ciphertext";--> statement-breakpoint
ALTER TABLE "user_settings" DROP COLUMN "ai_key_last4";
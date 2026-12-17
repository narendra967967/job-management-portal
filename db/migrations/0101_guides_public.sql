ALTER TABLE "guide_topics" ADD COLUMN "is_public" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Owner's choice (December 18, 2026, docs/website/guides-copy.md): these guides go
-- on the public site. Troubleshooting alerts and custom AI prompts stay in-app.
UPDATE "guide_topics" SET "is_public" = true WHERE "slug" IN ('getting-started', 'email-forwarding', 'career-profile', 'resumes', 'ats-check', 'add-a-job', 'leads', 'inside-a-lead', 'ai-mock-interviews', 'account');--> statement-breakpoint
-- "resume" without accents, as on the rest of the public site. Only the exact old titles.
UPDATE "guide_topics" SET "title" = 'Resumes and fit score' WHERE "slug" = 'resumes' AND "title" = 'Résumés & fit score';--> statement-breakpoint
UPDATE "guide_topics" SET "title" = 'Check your resume for ATS' WHERE "slug" = 'ats-check' AND "title" = 'Check your résumé for ATS';

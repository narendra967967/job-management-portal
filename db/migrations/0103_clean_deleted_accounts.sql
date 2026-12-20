-- One-time cleanup (owner, December 20, 2026): accounts deleted before commit
-- 1cf594d left their name and email on package credits given for free and on
-- free interview codes they used. Deleting an account clears both now
-- (lib/account-deletion.ts); this does the same for the ones already gone.
-- No user_id means the account was deleted, and no payment means there's no tax
-- reason to keep the name. Anything paid for isn't touched.
UPDATE "interview_package_purchases" SET "user_name" = 'Deleted user', "user_email" = ''
WHERE "user_id" IS NULL AND "payment_order_id" IS NULL AND ("user_name" <> 'Deleted user' OR "user_email" <> '');--> statement-breakpoint
UPDATE "coupon_redemptions" SET "user_name" = 'Deleted user', "user_email" = ''
WHERE "user_id" IS NULL AND "payment_order_id" IS NULL AND ("user_name" <> 'Deleted user' OR "user_email" <> '');

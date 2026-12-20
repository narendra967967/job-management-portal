/** Popups don't open on the site until step 4 (docs/popups/plan.md), so their admin screens show only while developing. */
export const POPUPS_PREVIEW = process.env.NODE_ENV !== "production";

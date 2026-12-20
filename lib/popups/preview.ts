/** Popups, on the site and in admin, work only while developing, until the last step is approved (docs/popups/plan.md). */
export const POPUPS_PREVIEW = process.env.NODE_ENV !== "production";

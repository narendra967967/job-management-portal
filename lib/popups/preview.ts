/** The popup screens run on sample data until step 3 (docs/popups/plan.md), so they open only while developing. */
export const POPUPS_PREVIEW = process.env.NODE_ENV !== "production";

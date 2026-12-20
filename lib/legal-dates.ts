// "Last updated" for each public policy page, in one place: the page shows it
// and sitemap.xml uses it, so search engines see when a policy really changed.
// Change the date here whenever the page's text changes.

export const LEGAL_PAGES = {
  "/terms": { title: "Terms & conditions", updated: "December 18, 2026" },
  "/privacy": { title: "Privacy policy", updated: "December 20, 2026" },
  "/refunds": { title: "Refund & return policy", updated: "December 18, 2026" },
  "/cancellation": { title: "Cancellation policy", updated: "December 18, 2026" },
  "/delivery": { title: "Shipping & delivery policy", updated: "December 18, 2026" },
} as const;

export type LegalPath = keyof typeof LEGAL_PAGES;

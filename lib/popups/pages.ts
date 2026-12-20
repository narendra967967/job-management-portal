// The pages a popup can be shown on, as admin picks them (docs/popups/plan.md,
// Rules → Where). Choosing one includes the pages under it, so Career advice
// covers every article.

import type { PopupArea } from "./model";

export interface PopupPage {
  path: string;
  label: string;
  area: Exclude<PopupArea, "both">;
}

const page = (area: PopupPage["area"], path: string, label: string): PopupPage => ({ path, label, area });

export const POPUP_PAGES: PopupPage[] = [
  page("public", "/", "Home"),
  page("public", "/pricing", "Pricing"),
  page("public", "/job-tracker", "Job tracker"),
  page("public", "/resume-ats-checker", "Resume checker"),
  page("public", "/ai-mock-interviews", "AI mock interviews"),
  page("public", "/expert-interviews", "Expert interviews"),
  page("public", "/career-advice", "Career advice"),
  page("public", "/help", "Guides"),
  page("public", "/about", "About"),
  page("dashboard", "/leads", "Leads"),
  page("dashboard", "/ready", "Ready to action"),
  page("dashboard", "/outreached", "Outreached"),
  page("dashboard", "/archive", "Archive"),
  page("dashboard", "/todo", "To-do"),
  page("dashboard", "/reminders", "Reminders"),
  page("dashboard", "/contacts", "Contacts"),
  page("dashboard", "/outreach", "Outreach"),
  page("dashboard", "/ats-reports", "ATS check and report"),
  page("dashboard", "/mock-interviews/ai", "AI mock interviews (booking)"),
  page("dashboard", "/mock-interviews/packages", "AI interview packages"),
  page("dashboard", "/mock-interviews/expert", "Expert interviews (dashboard)"),
  page("dashboard", "/mock-interviews/history", "Interview history"),
  page("dashboard", "/mock-interviews/performance", "Performance"),
  page("dashboard", "/orders", "Orders & payments"),
  page("dashboard", "/upgrade", "Upgrade plan"),
  page("dashboard", "/settings", "Settings"),
  page("dashboard", "/guides", "How-to guides"),
  page("dashboard", "/notifications", "Notifications"),
];

/** Where a popup's button can go: the same pages, and two that popups never show on. */
export const LINK_PAGES: PopupPage[] = [...POPUP_PAGES, page("public", "/signup", "Sign up"), page("public", "/login", "Log in")];

export const pagesFor = (area: PopupArea) => POPUP_PAGES.filter((p) => area === "both" || p.area === area);
export const pageLabel = (path: string) => POPUP_PAGES.find((p) => p.path === path)?.label ?? path;

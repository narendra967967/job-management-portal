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

const roots = (area: PopupPage["area"]) => new Set([...POPUP_PAGES.filter((p) => p.area === area).map((p) => p.path.split("/")[1]), ...(area === "dashboard" ? ["support"] : [])]);
const PUBLIC = roots("public");
const DASHBOARD = roots("dashboard");
/** Nothing may open over an interview, or the screen that gets it ready. */
const NEVER = ["/mock-interviews/ai/session/", "/mock-interviews/ai/prepare/"];

/**
 * Which part of the site an address belongs to, and the page its numbers count
 * for. Null = popups never show there: paying, log in and sign up, the policy
 * pages, a live interview, admin and partner areas, and anything not known here.
 */
export function pageOf(path: string): { area: PopupPage["area"]; page: string } | null {
  if (!path.startsWith("/") || NEVER.some((x) => path.startsWith(x))) return null;
  const root = path.split("/")[1];
  if (!root && path !== "/") return null;
  const area = PUBLIC.has(root) ? "public" : DASHBOARD.has(root) ? "dashboard" : null;
  if (!area) return null;
  const listed = POPUP_PAGES.filter((p) => p.area === area && (path === p.path || (p.path !== "/" && path.startsWith(`${p.path}/`)))).sort((a, b) => b.path.length - a.path.length)[0];
  return { area, page: listed?.path ?? `/${root}` };
}

export const pagesFor = (area: PopupArea) => POPUP_PAGES.filter((p) => area === "both" || p.area === area);
export const pageLabel = (path: string) => POPUP_PAGES.find((p) => p.path === path)?.label ?? path;

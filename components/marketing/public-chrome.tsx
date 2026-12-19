// The public site's header and footer, with the links and buttons worked out in
// one place: a page is linked only while it's open (AI mock interviews, the
// resume checker), the sign-up button only while sign-up is, and it says
// "Start free trial" when new accounts get a trial.

import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { getAppName, getSupportEmail, getTagline } from "@/lib/branding";
import { freeStartLabel, isRegistrationOpen } from "@/lib/plans";
import { getSessionUserId } from "@/lib/current-user";
import { publicAiInterviewsOpen } from "@/lib/mock-interviews/config";
import { publicAtsCheckOpen } from "@/lib/ats-reports/public";
import { publishedArticles } from "@/lib/career-advice/data";

export interface SiteLink {
  href: string;
  label: string;
}

async function siteState() {
  const [appName, tagline, signupAllowed, sessionId, ai, ats, freeStart] = await Promise.all([
    getAppName(),
    getTagline(),
    isRegistrationOpen(),
    getSessionUserId(),
    publicAiInterviewsOpen(),
    publicAtsCheckOpen(),
    freeStartLabel().catch(() => ({ label: "free plan", trialDays: 0 })),
  ]);
  const product: SiteLink[] = [
    { href: "/job-tracker", label: "Job tracker" },
    ...(ats ? [{ href: "/resume-ats-checker", label: "Resume checker" }] : []),
    ...(ai ? [{ href: "/ai-mock-interviews", label: "Mock interviews" }] : []),
    { href: "/pricing", label: "Pricing" },
  ];
  return { appName, tagline: tagline.text, signupAllowed, loggedIn: !!sessionId, product, signupLabel: freeStart.trialDays > 0 ? "Start free trial" : "Get started free" };
}

export async function PublicHeader() {
  const s = await siteState();
  return <SiteHeader appName={s.appName} signupAllowed={s.signupAllowed} loggedIn={s.loggedIn} nav={s.product} signupLabel={s.signupLabel} />;
}

export async function PublicFooter() {
  const [s, supportEmail, articles] = await Promise.all([siteState(), getSupportEmail(), publishedArticles()]);
  // The footer also lists Expert interviews (their page is always public; the header stays short).
  const i = s.product.findIndex((l) => l.href === "/pricing");
  const product = [...s.product.slice(0, i), { href: "/expert-interviews", label: "Expert interviews" }, ...s.product.slice(i)];
  return <SiteFooter appName={s.appName} tagline={s.tagline} product={product} supportEmail={supportEmail} advice={articles.length > 0} />;
}

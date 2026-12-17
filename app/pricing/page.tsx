// Public pricing page. Plans come from the DB (admin Plans & Pricing → "Show on
// pricing page", active only), so prices, limits and the comparison always match
// what the app enforces. Everyone starts on the free trial and buys a plan from
// Settings → Plan: online when a gateway is on and Billing is complete,
// otherwise as a request to support. The FAQ follows those settings. Copy
// approved December 17, 2026 (docs/website/pricing-copy.md): public words only,
// and every plan line comes from the plan's own values (0 or off = not shown).

import Link from "next/link";
import { ArrowRight, CalendarClock, Check, Clock, CreditCard, Crown, Mail, MessageCircle, Mic, Package, ReceiptText, RefreshCcwDot, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { Phrases } from "@/components/marketing/phrases";
import { SOFT_BUTTON } from "@/components/marketing/button-styles";
import { listPackagesOnSale } from "@/lib/mock-interviews/packages-data";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-chrome";
import { FaqCards } from "@/components/marketing/faq-cards";
import { GlassBackdrop } from "@/components/marketing/glass-backdrop";
import { BackToTop } from "@/components/marketing/back-to-top";
import { PricingPlans, type PricingCta } from "@/components/marketing/pricing-plans";
import { getAppName, getSupportEmail } from "@/lib/branding";
import { freeStartLabel, isRegistrationOpen } from "@/lib/plans";
import { getPricingPlans, getUserPlanId } from "@/lib/pricing";
import { getSessionUserId } from "@/lib/current-user";
import { absoluteUrl, siteUrl } from "@/lib/site-url";
import { orList } from "@/lib/plan-highlights";
import { onlinePaymentAvailable } from "@/lib/payments/orders";
import { getBillingProfile } from "@/lib/billing-data";
import { getPublicAiInterviews } from "@/lib/mock-interviews/public";
import { rupees } from "@/lib/mock-interviews/model";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const [appName, freeStart, plans] = await Promise.all([getAppName(), freeStartLabel(), getPricingPlans()]);
  const paid = plans.filter((p) => !p.isFree).map((p) => p.name);
  const DESCRIPTION = `Simple pricing for a focused job search. ${freeStart.trialDays > 0 ? `Start with a ${freeStart.label}` : "Start free"}${
    paid.length ? `, then move up to ${orList(paid)} when your search picks up` : ""
  }.`;
  const title = `Pricing: Plans and Free Trial | ${appName}`;
  return {
    title: { absolute: title },
    description: DESCRIPTION,
    alternates: { canonical: "/pricing" },
    openGraph: { type: "website", url: "/pricing", title, description: DESCRIPTION, siteName: appName },
    twitter: { card: "summary_large_image", title, description: DESCRIPTION },
  };
}

// True for every plan (not plan-gated), so listed once instead of in the table.
const EVERY_PLAN = [
  "Your job alerts, turned into one list of jobs",
  "Any other job, added from a post or a screenshot",
  "Every stage from New to Offer, as a board or a list",
  "Follow-up reminders, to-dos and recruiter contacts",
  "A short summary and a fit score for each job",
  "A career profile that shapes every AI suggestion",
];

export default async function PricingPage() {
  const [appName, signupAllowed, sessionId, freeStart, plans, online, billing, supportEmail, ai] = await Promise.all([
    getAppName(),
    isRegistrationOpen(),
    getSessionUserId(),
    freeStartLabel(),
    getPricingPlans(),
    onlinePaymentAvailable(),
    getBillingProfile(),
    getSupportEmail(),
    getPublicAiInterviews(),
  ]);
  const aiInterviews = !!ai;
  const packages = ai ? await listPackagesOnSale().catch(() => []) : [];
  const withInterviews = plans.filter((p) => !p.isFree && p.aiInterviewsIncluded > 0);
  const loggedIn = !!sessionId;
  const currentPlanId = await getUserPlanId(sessionId);
  const trial = freeStart.trialDays > 0;
  const cta: PricingCta = loggedIn ? "manage" : signupAllowed ? "signup" : "login";

  const free = plans.find((p) => p.isFree);
  const freeLeadCap = free?.limitActiveLeads ?? null;

  const FAQ_ITEMS = [
    {
      q: trial ? "Do I need a card for the free trial?" : "Do I need a card to start?",
      a: trial
        ? `No. Every new account starts with a ${freeStart.label}, and you don't enter any payment details to begin.`
        : "No. You can start on the free plan without entering any payment details.",
    },
    {
      q: trial ? "What happens when my free trial or plan ends?" : "What happens when my plan ends?",
      a: "Your jobs, contacts and notes stay exactly as they are, but the job tracker is locked until you pick a plan. Job alerts that arrive in the meantime aren't added, so if you don't want a gap, renew before it runs out. We remind you each day in the last week.",
    },
    {
      q: "Does my plan renew automatically?",
      a: "No. We never charge you automatically. Your plan runs for the month or year you paid for, and you renew when you're ready. Renewing early doesn't cost you any days: the new term starts when the current one ends.",
    },
    {
      q: "How do I pay?",
      a: online
        ? "Pick a plan and a monthly or yearly term in your settings, and pay online with UPI, a card or another usual method. Your plan changes as soon as the payment goes through, and the invoice comes to your email. Got a coupon code? Add it before you pay."
        : "Choose the plan and term in your settings and send the request. We'll get back to you to complete the payment.",
    },
    {
      q: "Can I change plans later?",
      a: "Yes. Upgrade any time, and the unused part of your current plan becomes extra days on the new one. Switching between monthly and yearly starts when your current term ends. To move to a smaller plan, choose it once your current plan has ended.",
    },
    {
      q: "Can I get a refund?",
      a: "Plans can't be refunded once they've started, so check the plan and total before you pay. If a payment goes wrong, say you're charged twice or your plan doesn't change, write to us and we'll refund the extra payment in full once we've checked it. The details are in our refund policy.",
    },
    {
      q: "Is AI included in the price?",
      a: `Yes. AI is built in, with nothing to set up and nothing extra to pay. Your plan decides which AI features you get, as the table shows.${
        ai ? ` Practice interviews are the one thing charged on their own${withInterviews.length ? ", unless your plan includes them" : ""}.` : ""
      }`,
    },
    ...(freeLeadCap !== null && free
      ? [
          {
            q: `What if I reach ${freeLeadCap} jobs on ${free.name}?`,
            a: "The jobs you have stay as they are. New jobs from your alerts wait until you close a few or upgrade. We'll let you know when you're at the limit.",
          },
        ]
      : []),
    billing.gstRegistered
      ? {
          q: "Which currency are prices in, and is GST included?",
          a: billing.pricesIncludeTax
            ? "Prices are in Indian rupees (₹) and already include GST."
            : `Prices are in Indian rupees (₹). GST at ${billing.taxRate}% is added at checkout, and you see the full total before you pay.`,
        }
      : {
          q: "Which currency are prices in?",
          a: "Prices are in Indian rupees (₹).",
        },
  ];

  const url = siteUrl();
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        name: appName,
        url,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        offers: plans.flatMap((p) =>
          p.isFree
            ? [{ "@type": "Offer", name: p.name, price: "0", priceCurrency: p.currency, url: absoluteUrl("/pricing") }]
            : [
                ...(p.monthlyPrice > 0
                  ? [{ "@type": "Offer", name: `${p.name} (monthly)`, price: String(p.monthlyPrice), priceCurrency: p.currency, url: absoluteUrl("/pricing") }]
                  : []),
                ...(p.yearlyPrice > 0
                  ? [{ "@type": "Offer", name: `${p.name} (yearly)`, price: String(p.yearlyPrice), priceCurrency: p.currency, url: absoluteUrl("/pricing") }]
                  : []),
              ],
        ),
      },
      {
        "@type": "FAQPage",
        mainEntity: FAQ_ITEMS.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      },
    ],
  };

  return (
    <div className="relative isolate min-h-dvh">
      <script
        type="application/ld+json"
        // JSON-LD; "<" escaped so the payload can't close the script tag.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <GlassBackdrop />
      <PublicHeader />

      <main>
        {/* 1–3. Hero, plan cards and the comparison table */}
        <section className="mx-auto max-w-6xl px-4 pt-12 pb-16 sm:px-6 lg:pt-20 lg:pb-20">
          <div className="mx-auto max-w-2xl text-center">
            <h1 className="text-4xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-5xl">
              <Phrases text="Start free. | Pay when it's working for you." />
            </h1>
            <p className="mt-5 text-base leading-relaxed text-muted-foreground sm:text-lg">
              {free && free.freeDurationDays > 0
                ? `Try ${appName} free for ${free.freeDurationDays} days, no card needed. When your search picks up, pick the plan that fits how hard you're looking.`
                : "Start free, no card needed. When your search picks up, pick the plan that fits how hard you're looking."}
            </p>
          </div>

          {plans.length > 0 ? (
            <PricingPlans plans={plans} cta={cta} trial={trial} currentPlanId={currentPlanId} aiInterviews={aiInterviews} />
          ) : (
            <p className="glass mx-auto mt-12 max-w-md rounded-2xl p-6 text-center text-sm text-muted-foreground">Plans are being updated. Please check back soon.</p>
          )}
        </section>

        {/* 4. In every plan */}
        {plans.length > 0 && (
          <section className="mx-auto max-w-4xl px-4 pb-16 sm:px-6 lg:pb-20">
            <h2 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">Every plan comes with</h2>
            <ul className="glass mt-8 grid gap-x-8 gap-y-3 rounded-3xl p-6 sm:grid-cols-2 sm:p-8">
              {EVERY_PLAN.map((f) => (
                <li key={f} className="flex items-start gap-2.5 text-sm">
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Check className="size-3.5" aria-hidden />
                  </span>
                  {f}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* 5. Practice interviews (only while AI mock interviews are open): the pitch and a price ticket */}
        {ai && (
          <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-20">
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary/12 via-white/70 to-violet-500/10 p-6 ring-1 ring-primary/15 sm:p-10">
              <div aria-hidden className="pointer-events-none absolute -top-20 -right-16 size-56 rounded-full bg-primary/10 blur-2xl" />
              <div className="relative grid items-center gap-8 lg:grid-cols-[1.15fr_1fr] lg:gap-12">
                <div>
                  <span className="flex size-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-violet-600 text-white shadow-sm shadow-primary/20">
                    <Mic className="size-5" aria-hidden />
                  </span>
                  <h2 className="mt-4 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
                    <Phrases text="Practice interviews, | paid by the minute" />
                  </h2>
                  <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                    Book an AI mock interview only when you need one, for the round you&apos;re facing. Make your mistakes there, not in the real one.
                  </p>
                  <Link href="/ai-mock-interviews" className={cn(SOFT_BUTTON, "mt-6")}>
                    See AI mock interviews <ArrowRight className="size-4" aria-hidden />
                  </Link>
                </div>
                <ul className="grid gap-3 sm:grid-cols-2">
                  <li className="rounded-2xl bg-white/80 p-4 shadow-sm ring-1 ring-white/80 sm:col-span-2">
                    <span className="text-xs font-medium text-muted-foreground">Starts at</span>
                    <span className="mt-1 flex items-baseline gap-1.5">
                      <span className="text-3xl font-semibold tracking-tight">{rupees(ai.fromPerMinutePaise)}</span>
                      <span className="text-sm text-muted-foreground">a minute</span>
                    </span>
                  </li>
                  <li className="rounded-2xl bg-white/70 p-4 ring-1 ring-white/80">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <Clock className="size-3.5" aria-hidden /> Shortest interview
                    </span>
                    <span className="mt-1 block text-lg font-semibold">
                      {ai.cheapest.durationMin} min · {rupees(ai.cheapest.pricePaise)}
                    </span>
                  </li>
                  {withInterviews.length > 0 ? (
                    <li className="rounded-2xl bg-white/70 p-4 ring-1 ring-white/80">
                      <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                        <Crown className="size-3.5 text-amber-600" aria-hidden /> Included in {orList(withInterviews.map((p) => p.name))}
                      </span>
                      <span className="mt-1 block text-lg font-semibold">
                        {withInterviews[0].aiInterviewsIncluded} a month
                      </span>
                    </li>
                  ) : (
                    <li className="rounded-2xl bg-white/70 p-4 ring-1 ring-white/80">
                      <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                        <CalendarClock className="size-3.5" aria-hidden /> Use it within
                      </span>
                      <span className="mt-1 block text-lg font-semibold">{ai.bookingValidDays} days</span>
                    </li>
                  )}
                  {packages.length > 0 && (
                    <li className="flex items-center gap-2.5 rounded-2xl bg-emerald-50/80 p-3.5 text-sm text-emerald-800 ring-1 ring-emerald-200 sm:col-span-2">
                      <Package className="size-4 shrink-0" aria-hidden />
                      Practicing for several? Packages cost less than booking one by one.
                    </li>
                  )}
                </ul>
              </div>
            </div>
          </section>
        )}

        {/* 6–7. Questions, with the promises and a way to reach us beside them */}
        <section id="faq" className="mx-auto grid max-w-6xl scroll-mt-24 gap-8 px-4 pb-16 sm:px-6 lg:grid-cols-[0.85fr_1.15fr] lg:gap-12 lg:pb-24">
          <div className="space-y-6 lg:sticky lg:top-28 lg:self-start">
            <h2 className="text-[1.75rem] leading-tight font-semibold tracking-tight text-balance sm:text-4xl">Pricing questions</h2>
            <ul className="glass space-y-4 rounded-3xl p-5 sm:p-6" aria-label="Nothing hidden">
              {[
                { icon: ShieldCheck, title: "No card to start", text: "The free trial needs nothing from you but an email." },
                { icon: RefreshCcwDot, title: "Nothing renews by itself", text: "You pay for a month or a year, and we remind you before it ends." },
                { icon: ReceiptText, title: "An invoice for every payment", text: billing.gstRegistered ? "It comes to your email, with GST shown." : "It comes to your email." },
                { icon: CreditCard, title: "Pay the way you like", text: "UPI, cards and the other usual ways." },
              ].map(({ icon: Icon, title, text }) => (
                <li key={title} className="flex items-start gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold">{title}</span>
                    <span className="block text-sm leading-relaxed text-muted-foreground">{text}</span>
                  </span>
                </li>
              ))}
            </ul>
            <div className="rounded-3xl bg-primary/5 p-5 ring-1 ring-primary/10 sm:p-6">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-violet-600 text-white">
                  <MessageCircle className="size-4" aria-hidden />
                </span>
                Question not here?
              </p>
              {supportEmail ? (
                <a href={`mailto:${supportEmail}`} className="mt-3 flex min-h-11 items-center gap-2 rounded-xl bg-white/80 px-4 py-2.5 text-sm font-medium break-all transition-colors hover:bg-white">
                  <Mail className="size-4 shrink-0 text-primary" aria-hidden /> {supportEmail}
                </a>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">Reach us any time through Help &amp; support in the app.</p>
              )}
            </div>
          </div>
          <FaqCards items={FAQ_ITEMS} />
        </section>

        {/* 8. Last call */}
        <section aria-label="Get started" className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary via-[oklch(0.46_0.22_294)] to-[oklch(0.5_0.2_308)] px-5 py-10 text-primary-foreground shadow-xl sm:px-10 sm:py-12">
            <div aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-white/10 blur-2xl" />
            <div aria-hidden className="pointer-events-none absolute -bottom-28 -left-10 size-72 rounded-full bg-white/10 blur-2xl" />
            <div className="relative grid items-center gap-8 lg:grid-cols-[1.3fr_1fr]">
              <div>
                <h2 className="max-w-xl text-[1.6rem] leading-tight font-semibold tracking-tight text-balance sm:text-4xl">
                  <Phrases text="Your next job search | can start today" />
                </h2>
                {free && free.freeDurationDays > 0 && (
                  <p className="mt-3 max-w-lg text-sm leading-relaxed text-primary-foreground/85 sm:text-base">
                    <Phrases text={`Try it free for ${free.freeDurationDays} days. | If it isn't helping, | you've spent nothing.`} />
                  </p>
                )}
              </div>
              <Link
                href={loggedIn ? "/settings?tab=plan" : signupAllowed ? "/signup" : "/login"}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-6 text-sm font-semibold text-primary shadow-sm transition-transform hover:scale-[1.02] motion-reduce:hover:scale-100"
              >
                {loggedIn ? "Go to my plan" : signupAllowed ? (trial ? "Start free trial" : "Get started free") : "Log in"} <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
      <BackToTop />
    </div>
  );
}

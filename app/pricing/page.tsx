// Public pricing page. Plans come from the DB (admin Plans & Pricing → "Show on
// pricing page", active only), so prices, limits and the comparison always match
// what the app enforces. Everyone starts on the free trial and buys a plan from
// Settings → Plan: online (Razorpay) when a gateway is on and Billing is
// complete, otherwise as a request to support. The FAQ follows those settings.

import { Check } from "lucide-react";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { Faq } from "@/components/marketing/faq";
import { GlassBackdrop } from "@/components/marketing/glass-backdrop";
import { BackToTop } from "@/components/marketing/back-to-top";
import { PricingPlans, type PricingCta } from "@/components/marketing/pricing-plans";
import { getAppName, getTagline } from "@/lib/branding";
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
    paid.length ? `, then move up to ${orList(paid)} when you need more leads and AI tools` : ""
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
  "Job alerts turned into leads by email forwarding",
  "Add jobs by hand, from a post or a screenshot",
  "Board and list views with every hiring stage",
  "Reminders, to-dos and recruiter contacts",
  "AI job summaries and fit scores",
  "Career profile used across the AI tools",
  "Inbound email log, lead export and reset",
];

export default async function PricingPage() {
  const [appName, tagline, signupAllowed, sessionId, freeStart, plans, online, billing, ai] = await Promise.all([
    getAppName(),
    getTagline(),
    isRegistrationOpen(),
    getSessionUserId(),
    freeStartLabel(),
    getPricingPlans(),
    onlinePaymentAvailable(),
    getBillingProfile(),
    getPublicAiInterviews(),
  ]);
  const aiInterviews = !!ai;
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
        ? `No. Every new account starts with a ${freeStart.label} and you don't enter any payment details to begin.`
        : "No. You can start on the free plan without entering any payment details.",
    },
    {
      q: trial ? "What happens when my free trial or plan ends?" : "What happens when my plan ends?",
      a: `You can still sign in, but everything apart from choosing a plan, help and your account settings is locked until you pick one. Your leads, contacts and notes stay exactly as they are. Job alerts that arrive while your plan has ended aren't imported, so if you don't want a gap, renew before it runs out. We email you a reminder each day in the last week.`,
    },
    {
      q: "How do I pay?",
      a: online
        ? "Go to Settings → Plan, pick a plan and a monthly or yearly term, and pay online with UPI, a card or another method shown in the payment window. Payments go through Razorpay, and your plan changes as soon as the payment is confirmed. The first time, we ask for your billing details for the invoice. We email you the invoice, and it stays in Orders & payments to download any time."
        : "Go to Settings → Plan and choose the plan and billing period you want. Send the request, and our team will get back to you to complete the payment and switch your plan.",
    },
    {
      q: "Does my plan renew automatically?",
      a: "No. We never charge you automatically. Your plan runs for the month or year you paid for, and you renew when you're ready. Renewing early doesn't cost you any days, because the new term starts when the current one ends.",
    },
    {
      q: "Can I change plans later?",
      a: "Yes. You can upgrade at any time from Settings → Plan, and the unused part of your current paid plan is turned into extra days on the new one. Switching the same plan between monthly and yearly takes effect when your current term ends. To move to a smaller plan, choose it once your current plan has ended.",
    },
    {
      q: "Can I get a refund?",
      a: "Plans can't be refunded once they've started, so check the plan and total before you pay. If a payment goes wrong, for example you're charged twice or your plan doesn't change after paying, contact us and we'll refund the extra payment in full once we've checked it. The details are in our refund and cancellation policy.",
    },
    {
      q: "Is AI usage included in the price?",
      a: `Yes. AI is built into ${appName}, so there's no API key to set up or provider to pay. Each plan includes an AI allowance, shown on its card as about how many AI actions you get a month; one action is something like summarizing a job or scoring your fit. Your plan also decides which AI features you can use. If you use the whole allowance, AI pauses until it resets (at midnight for the daily limit, on the 1st for the monthly one) and everything else keeps working.${
        ai ? " AI mock interviews are separate: they're charged per minute unless your plan includes them, and they don't use your AI allowance." : ""
      }`,
    },
    ...(ai
      ? [
          {
            q: "How much does an AI mock interview cost?",
            a: `You pay per minute for the length you book: ${ai.levels
              .map((l) => `${rupees(l.finalPerMinutePaise)} for ${l.difficulty}${l.discountPercent ? ` (${l.discountPercent}% off ${rupees(l.ratePerMinutePaise)})` : ""}`)
              .join(", ")
              .replace(/, ([^,]*)$/, " and $1")}. The shortest, a ${ai.cheapest.durationMin}-minute interview, starts at ${rupees(ai.cheapest.pricePaise)}. ${
              plans.some((p) => p.aiInterviewsIncluded > 0)
                ? "Plans that include interviews are marked in the comparison above; those are booked at no charge until they're used. "
                : ""
            }That's the full price, with nothing added at checkout, and a booking can be used for ${ai.bookingValidDays} days.`,
          },
        ]
      : []),
    ...(freeLeadCap !== null && free
      ? [
          {
            q: `What happens if I reach the ${freeLeadCap}-lead limit on ${free.name}?`,
            a: "Your existing leads stay as they are. New jobs from your alerts aren't added until you archive some leads or upgrade, though alerts for jobs you already have still update them. We let you know when you hit the limit.",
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
          a: "Prices are shown in Indian rupees (₹).",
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
      <SiteHeader appName={appName} signupAllowed={signupAllowed} loggedIn={loggedIn} aiInterviews={aiInterviews} />

      <main>
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <h1 className="text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">Simple pricing for a focused job search</h1>
            <p className="mt-5 text-base leading-relaxed text-muted-foreground sm:text-lg">
              {trial
                ? `Start with a ${freeStart.label}. When you're ready for more, pick the plan that fits how hard you're searching.`
                : "Start free. When you're ready for more, pick the plan that fits how hard you're searching."}
            </p>
          </div>

          {plans.length > 0 ? (
            <PricingPlans plans={plans} cta={cta} trial={trial} currentPlanId={currentPlanId} aiInterviews={aiInterviews} />
          ) : (
            <p className="glass mx-auto mt-12 max-w-md rounded-2xl p-6 text-center text-sm text-muted-foreground">
              Plans are being updated. Please check back soon.
            </p>
          )}

          {plans.length > 0 && (
            <div className="mx-auto mt-20 max-w-4xl">
              <h2 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">Included in every plan</h2>
              <ul className="glass mt-8 grid gap-x-8 gap-y-3 rounded-2xl p-6 sm:grid-cols-2">
                {EVERY_PLAN.map((f) => (
                  <li key={f} className="flex items-start gap-2.5 text-sm">
                    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <Check className="size-3.5" aria-hidden />
                    </span>
                    {f}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
          <h2 className="text-center text-3xl font-semibold tracking-tight sm:text-4xl">Pricing questions</h2>
          <Faq items={FAQ_ITEMS} />
        </section>
      </main>

      <SiteFooter appName={appName} tagline={tagline.text} aiInterviews={aiInterviews} />
      <BackToTop />
    </div>
  );
}

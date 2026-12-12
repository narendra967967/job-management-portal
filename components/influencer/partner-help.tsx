"use client";

// The partner guide (docs/referrals/spec.md step 4), as the Help tab on their
// dashboard: How-to guides are behind the job-seeker sign-in, which partners
// don't have. Numbers come from Settings, so the text can't go stale.

import { ChevronDown } from "lucide-react";
import { money } from "@/components/admin/ui/chart-blocks";

function Topic({ title, open, children }: { title: string; open?: boolean; children: React.ReactNode }) {
  return (
    <details open={open} className="group border-b last:border-0">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
      </summary>
      <div className="max-w-prose space-y-3 pb-5 text-sm leading-relaxed text-muted-foreground [&_strong]:font-semibold [&_strong]:text-foreground">{children}</div>
    </details>
  );
}

export function PartnerHelp({ holdDays, minPayoutPaise, linkDays, supportEmail }: { holdDays: number; minPayoutPaise: number; linkDays: number | null; supportEmail: string | null }) {
  const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
  const ask = supportEmail ? (
    <a href={`mailto:${supportEmail}`} className="font-medium text-primary hover:underline">
      Write to us
    </a>
  ) : (
    "Ask us"
  );
  return (
    <div className="rounded-2xl border bg-card px-4 sm:px-6">
      <Topic title="Sharing your code" open>
        {linkDays !== null ? (
          <>
            <p>
              Share the link where you can. Press <strong>Copy link</strong> and put it in your bio, a description or a message. Whoever opens it finds your code already filled in when they pay.
            </p>
            <p>
              The link is remembered for {days(linkDays)}, on the browser they opened it in. Someone who taps it on a phone and pays on a laptop will have to type the code, so say the code out loud or write it next to the link as well.
            </p>
          </>
        ) : (
          <p>
            Press <strong>Copy code</strong> and put it in your bio, a description or a message. People type it at checkout, under <strong>Have a code?</strong>
          </p>
        )}
        <p>Capital letters don&apos;t matter. Your discount doesn&apos;t show on our public pages, only at checkout, so tell people to expect it there.</p>
        <p>Say that you earn from the code. Your audience should know, and advertising rules in India expect it.</p>
      </Topic>

      <Topic title="Which sales count">
        <p>You earn when your code is used on that payment. A person who buys a plan with your code and renews it later without the code earns you commission once, on the first payment. Only one code works per payment, so a sale made with someone else&apos;s code isn&apos;t yours.</p>
        <p>Your share is worked out on what they paid after your discount, without the GST. Say they pay ₹1,180 and ₹180 of it is GST. At 10%, you earn ₹100.</p>
        <p>You can&apos;t use your own code on your own account.</p>
      </Topic>

      <Topic title="From Pending to Paid">
        <p>
          <strong>Pending</strong>{" "}
          {holdDays === 0
            ? "is skipped for you: commission is ready to be paid out right away."
            : `commission is waiting. It becomes available ${days(holdDays)} after the sale, which leaves time to catch a disputed payment.`}
        </p>
        <p>
          <strong>Available</strong> means we can pay it out. <strong>Paid</strong> means it was part of a payout, and payouts cover your oldest commission first.
        </p>
        <p>
          <strong>Reversed</strong> means the commission was taken back, for example after a disputed payment. The reason is shown under it. A <strong>Test payment</strong> is one of our own trial orders and never earns anything.
        </p>
        <p>
          We pay by bank transfer or UPI and email you the reference each time.
          {minPayoutPaise > 0 && ` Payouts start once you have ${money(minPayoutPaise)} available.`} Every payout is listed under <strong>Payouts</strong>, where you can copy its reference to match it with your bank statement.
        </p>
      </Topic>

      <Topic title="Someone says your code doesn't work">
        <p>Ask them what they were buying and what the message said, because the box at checkout gives the reason. The usual ones are easy to spot under <strong>Codes</strong>: the code doesn&apos;t cover what they picked, it has ended, or it&apos;s used up.</p>
        <p>If all your codes have stopped, there&apos;s a notice near the top of this page.</p>
      </Topic>

      <Topic title="Who can see this page">
        <p>
          You can sign in here, and we may also have sent you a private link. Anyone who has that link sees these same numbers without a password, so don&apos;t post it. Sent it to the wrong person? {ask} and we&apos;ll make a new one, which stops the old one right away.
        </p>
        <p>Buyers appear as a first name and an initial. We don&apos;t pass on their email or phone number, so please don&apos;t ask us for them.</p>
        <p>Forgot your password? {ask} for a new sign-in email.</p>
      </Topic>
    </div>
  );
}

import type { Metadata } from "next";
import { LegalLayout } from "@/components/marketing/legal-layout";
import { getAppName, getSupportEmail } from "@/lib/branding";
import { share } from "@/lib/share";
import { getPublicBusiness } from "@/lib/billing-data";
import { BusinessAddress } from "@/components/marketing/business-address";
import { aiInterviewsInPrivacyPolicy } from "@/lib/mock-interviews/public";
import { LEGAL_PAGES } from "@/lib/legal-dates";

// Refund & return policy (owner decision 2026-11-08, updated December 18, 2026:
// docs/website/legal-pages-copy.md). Plans aren't refundable once started, and
// payment errors are refunded in full. AI mock interviews (owner, November 22,
// 2026) and interview packages: not refundable once paid, used or not. Nothing
// sold is physical, so there's nothing to return. Cancelling lives on
// /cancellation. Keep in step with the Payments section of /terms and the
// invoice terms (lib/invoices/model.ts).

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const appName = await getAppName();
  const title = LEGAL_PAGES["/refunds"].title;
  const description = `When ${appName} refunds a payment for a plan, an AI mock interview or an interview package, why there's nothing to return, and how to ask for a refund.`;
  return { title, description, alternates: { canonical: "/refunds" }, ...share({ appName, path: "/refunds", title: `${title} | ${appName}`, description }) };
}

export default async function RefundsPage() {
  // AI mock interviews appear once they're open, or once anyone has booked one.
  const [appName, supportEmail, business, interviews] = await Promise.all([getAppName(), getSupportEmail(), getPublicBusiness(), aiInterviewsInPrivacyPolicy()]);
  const email = supportEmail ? <a href={`mailto:${supportEmail}`}>{supportEmail}</a> : <span>our support address</span>;
  const things = interviews ? "plan, interview or package" : "plan";

  return (
    <LegalLayout title={LEGAL_PAGES["/refunds"].title} updated={LEGAL_PAGES["/refunds"].updated}>
      <p>
        This policy covers payments for {appName} plans{interviews ? ", AI mock interviews and interview packages" : ""}. It sits alongside our{" "}
        <a href="/terms">Terms &amp; conditions</a> and our <a href="/cancellation">Cancellation policy</a>.
      </p>

      <h2>Returns</h2>
      <p>
        Everything {appName} sells is digital and starts as soon as your payment is confirmed, so there&rsquo;s nothing to
        return. If something went wrong with a payment, see &ldquo;When we do refund&rdquo; below.
      </p>

      <h2>Plans</h2>
      <p>
        A plan can&rsquo;t be refunded once it has started, so please check the plan, the billing period and the total
        before you pay. That includes stopping partway through a plan. If you upgrade, the unused part of your old plan
        isn&rsquo;t refunded; it carries over as extra days on the new one.
      </p>
      <p>
        The free trial is free, so there&rsquo;s nothing to refund. Deleting your account doesn&rsquo;t refund a plan
        that&rsquo;s still running. Plans don&rsquo;t renew by themselves; our <a href="/cancellation">Cancellation policy</a>{" "}
        explains what happens when one ends.
      </p>

      {interviews && (
        <>
          <h2>AI mock interviews and packages</h2>
          <p>
            A paid AI mock interview can&rsquo;t be refunded, and that includes one you don&rsquo;t start before its booking
            expires. Please check the level, the length and the price before you pay; the price shown is the full price.
          </p>
          <p>
            An interview package can&rsquo;t be refunded once bought, and that includes interviews you don&rsquo;t use before
            the package expires.
          </p>
          <p>
            If an interview stops because of a problem on our side, we don&rsquo;t refund it. We set up the same interview
            again for you at no charge instead, so contact us from Help &amp; support.
          </p>
        </>
      )}

      <h2>When we do refund</h2>
      <p>If something goes wrong with a payment, we put it right. We refund the extra payment in full if:</p>
      <ul>
        <li>you were charged more than once for the same {things};</li>
        <li>
          your payment went through but {interviews ? "what you bought didn’t reach your account" : "your plan didn’t change"}, and we
          can&rsquo;t put that right; or
        </li>
        <li>you were charged a different amount from the one shown before you paid.</li>
      </ul>
      <p>
        We check each case against our payment records first. If you paid with a discount code, the refund is for the amount
        you actually paid. It goes back to the account or card you paid with, and once we&rsquo;ve sent it your bank usually
        shows it within 5 to 7 working days.
      </p>

      <h2>How to ask</h2>
      <p>
        Email {email}, or send a request from Help &amp; support in the app. Include the invoice number from your payment
        email, or from Orders &amp; payments in the app, and a line about what happened. If your plan didn&rsquo;t change after
        paying, it&rsquo;s worth waiting a few minutes first: a payment confirmed late by your bank still updates your plan on
        its own.
      </p>
      {business && <BusinessAddress business={business} />}
    </LegalLayout>
  );
}

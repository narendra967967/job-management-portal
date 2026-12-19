import type { Metadata } from "next";
import { LegalLayout } from "@/components/marketing/legal-layout";
import { getAppName, getSupportEmail } from "@/lib/branding";
import { share } from "@/lib/share";
import { getPublicBusiness } from "@/lib/billing-data";
import { BusinessAddress } from "@/components/marketing/business-address";
import { aiInterviewsInPrivacyPolicy } from "@/lib/mock-interviews/public";
import { getModuleSettings } from "@/lib/mock-interviews/config";
import { LEGAL_PAGES } from "@/lib/legal-dates";

// Cancellation policy (approved December 18, 2026: docs/website/legal-pages-copy.md).
// Plans don't renew, so there's no subscription to cancel; interviews and packages
// can't be cancelled for a refund; Expert interviews aren't open yet. Keep in step
// with /refunds and the Payments section of /terms.

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const appName = await getAppName();
  const title = LEGAL_PAGES["/cancellation"].title;
  const description = `How ending a ${appName} plan works (plans never renew by themselves), what happens to booked interviews and packages, and how to cancel an account deletion request.`;
  return { title, description, alternates: { canonical: "/cancellation" }, ...share({ appName, path: "/cancellation", title: `${title} | ${appName}`, description }) };
}

export default async function CancellationPage() {
  const [appName, supportEmail, business, interviews, settings] = await Promise.all([
    getAppName(),
    getSupportEmail(),
    getPublicBusiness(),
    aiInterviewsInPrivacyPolicy(),
    getModuleSettings(),
  ]);
  const email = supportEmail ? <a href={`mailto:${supportEmail}`}>{supportEmail}</a> : <span>our support address</span>;

  return (
    <LegalLayout title={LEGAL_PAGES["/cancellation"].title} updated={LEGAL_PAGES["/cancellation"].updated}>
      <p>
        This policy explains how to stop using {appName} and what happens to what you&rsquo;ve paid for. It sits alongside our{" "}
        <a href="/refunds">Refund &amp; return policy</a> and <a href="/terms">Terms &amp; conditions</a>.
      </p>

      <h2>Plans</h2>
      <p>
        Plans don&rsquo;t renew automatically, so there&rsquo;s no subscription to cancel. A plan runs for the month or year you
        paid for, then ends, and we never charge you again unless you choose to renew. We email you each day in its last week,
        so it never ends by surprise.
      </p>
      <p>
        If you don&rsquo;t want to carry on, just don&rsquo;t renew. Your account and your data stay, and you can still log in,
        but most of {appName} is locked until you pick a plan again.
      </p>

      <h2>Stopping partway</h2>
      <p>
        You can stop using a plan at any time, but the rest of it isn&rsquo;t refunded. See our{" "}
        <a href="/refunds">Refund &amp; return policy</a>.
      </p>

      {interviews && (
        <>
          <h2>AI mock interviews and packages</h2>
          <p>
            A booked interview or an unused package can&rsquo;t be cancelled for a refund. A booking you don&rsquo;t start expires
            after {settings.bookingValidDays} days, and a package&rsquo;s interviews expire after the days shown on it.
          </p>
        </>
      )}

      <h2>Expert interviews</h2>
      <p>Expert interviews aren&rsquo;t available yet. Their cancellation rules will be shown before you book, when they open.</p>

      <h2>Your account</h2>
      <p>
        You can ask us to delete your account from Settings → Account. You can cancel that request until we&rsquo;ve done it.
        Deleting your account doesn&rsquo;t refund a plan that&rsquo;s still running.
      </p>

      <h2>Questions</h2>
      <p>Write to us at {email}.</p>
      {business && <BusinessAddress business={business} />}
    </LegalLayout>
  );
}

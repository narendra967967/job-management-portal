import type { Metadata } from "next";
import { LegalLayout } from "@/components/marketing/legal-layout";
import { getAppName, getSupportEmail } from "@/lib/branding";
import { share } from "@/lib/share";
import { getPublicBusiness } from "@/lib/billing-data";
import { BusinessAddress } from "@/components/marketing/business-address";
import { aiInterviewsInPrivacyPolicy } from "@/lib/mock-interviews/public";
import { LEGAL_PAGES } from "@/lib/legal-dates";

// Shipping & delivery policy (owner, December 18, 2026): payment providers such
// as Razorpay ask for one even for a digital service. Everything is delivered
// online, in the account, once the payment is confirmed.

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const appName = await getAppName();
  const title = LEGAL_PAGES["/delivery"].title;
  const description = `${appName} is a digital service: what you buy is delivered online, in your account, as soon as your payment is confirmed. Nothing is shipped.`;
  return { title, description, alternates: { canonical: "/delivery" }, ...share({ appName, path: "/delivery", title: `${title} | ${appName}`, description }) };
}

export default async function DeliveryPage() {
  const [appName, supportEmail, business, interviews] = await Promise.all([getAppName(), getSupportEmail(), getPublicBusiness(), aiInterviewsInPrivacyPolicy()]);
  const email = supportEmail ? <a href={`mailto:${supportEmail}`}>{supportEmail}</a> : <span>our support address</span>;

  return (
    <LegalLayout title={LEGAL_PAGES["/delivery"].title} updated={LEGAL_PAGES["/delivery"].updated}>
      <p>
        {appName} is an online service. Nothing is shipped, and there are no delivery charges.
      </p>

      <h2>How you receive what you buy</h2>
      <ul>
        <li>
          <strong>Plans</strong> start in your account as soon as your payment is confirmed, usually within a minute.
        </li>
        {interviews && (
          <li>
            <strong>AI mock interviews and interview packages</strong> appear in your account as soon as your payment is
            confirmed, ready to start or book.
          </li>
        )}
        <li>
          <strong>Your invoice</strong> comes to your email, and you can download it any time from Orders &amp; payments in the
          app.
        </li>
      </ul>

      <h2>If it doesn&rsquo;t arrive</h2>
      <p>
        Sometimes a bank confirms a payment late. Wait a few minutes and reload the page, and it will catch up on its own. If it
        still hasn&rsquo;t arrived, write to {email} with the invoice number from your payment email, and we&rsquo;ll put it
        right. If we can&rsquo;t, we refund the payment in full, as our <a href="/refunds">Refund &amp; return policy</a>{" "}
        explains.
      </p>
      {business && <BusinessAddress business={business} />}
    </LegalLayout>
  );
}

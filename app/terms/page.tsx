import type { Metadata } from "next";
import { LegalLayout } from "@/components/marketing/legal-layout";
import { getAppName, getSupportEmail } from "@/lib/branding";
import { share } from "@/lib/share";
import { isGmailOAuthEnabled } from "@/lib/email-intake-data";
import { captchaSiteKey } from "@/lib/captcha";
import { getPublicBusiness } from "@/lib/billing-data";
import { BusinessAddress } from "@/components/marketing/business-address";
import { aiInterviewsInPrivacyPolicy } from "@/lib/mock-interviews/public";
import { publicAtsCheckOpen } from "@/lib/ats-reports/public";
import { LEGAL_PAGES } from "@/lib/legal-dates";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const appName = await getAppName();
  const title = "Terms & conditions";
  const description = `The terms for using ${appName}: your account, plans and payments, email forwarding, AI features and practice interviews, acceptable use and how to close your account.`;
  return { title, description, alternates: { canonical: "/terms" }, ...share({ appName, path: "/terms", title: `${title} | ${appName}`, description }) };
}

export default async function TermsPage() {
  // AI mock interviews appear once they're open, or once anyone has booked one.
  const [appName, supportEmail, gmailOn, captchaKey, business, interviews, publicAts] = await Promise.all([
    getAppName(),
    getSupportEmail(),
    isGmailOAuthEnabled(),
    captchaSiteKey(),
    getPublicBusiness(),
    aiInterviewsInPrivacyPolicy(),
    publicAtsCheckOpen(),
  ]);
  return (
    <LegalLayout title={LEGAL_PAGES["/terms"].title} updated={LEGAL_PAGES["/terms"].updated}>
      <p>
        These Terms &amp; Conditions (&ldquo;Terms&rdquo;) apply to your use of {appName} (the
        &ldquo;Service&rdquo;). By creating an account or using the Service, you agree to them. If you
        don&rsquo;t agree, please don&rsquo;t use the Service.
      </p>

      <h2>The service</h2>
      <p>
        {appName} helps you track your job search: job leads from the alerts you forward or the jobs you add,
        resumes and a career profile, resume checks{interviews ? ", practice interviews" : ""} and AI help to
        research and apply. {appName} never applies to jobs or sends messages on your behalf. The Service is
        provided to you for your personal job-search use.
      </p>
      {publicAts && (
        <p>
          You can check a resume before you have an account. We keep it only for the time the page shows, unless
          you sign up.
        </p>
      )}

      <h2>Your account</h2>
      <ul>
        <li>You must provide accurate information and keep your password secure.</li>
        <li>You are responsible for all activity under your account.</li>
        <li>Accounts are for a single person; do not share your login.</li>
        <li>Notify us promptly of any unauthorized use.</li>
        <li>
          Some actions, such as resetting your leads or asking us to delete your account, are confirmed
          with a one-time code sent to your email. Keep access to your email secure; anyone who can read it may be
          able to confirm these actions.
        </li>
        <li>
          While you have an account we may send you important messages about it or the Service, such as
          planned downtime, and you can&rsquo;t opt out of those. Promotional messages are optional, and you
          can turn them off in Settings → Notifications or from any promotional email.
        </li>
      </ul>

      <h2>Plans</h2>
      <p>
        New accounts start with a free trial. When it ends, you need a paid plan to keep using the
        Service. Some features depend on your plan. For example, salary estimates, resume checks and the
        private notepad are available only on plans that include them, and some plans limit how many active
        leads or resumes you can keep. Plan details are shown on the pricing page and in the app.
      </p>
      <p>
        When a plan ends, you can still log in, but the Service is limited to choosing a plan, help and
        your account settings until you pick one. Your data is kept in the meantime. New job alerts
        aren&rsquo;t imported while your plan has ended, and those that arrive during that time aren&rsquo;t
        imported later.
      </p>

      <h2>Payments</h2>
      <ul>
        <li>
          Before you pay, we show the plan, the billing period, the dates it covers and the total, including
          GST where it applies. Prices are in Indian rupees.
        </li>
        <li>
          Payments are handled by our payment provider, Razorpay, whose terms also apply. We never see or
          store your card, UPI or bank details.
        </li>
        <li>
          Plans don&rsquo;t renew automatically, and we never charge you without you starting the payment.
          We remind you by email in the last week of your plan.
        </li>
        <li>
          Renewing before your plan ends adds the new term after the current one, so you don&rsquo;t lose any
          days. Moving to a different plan before a paid plan ends starts the new plan right away, and the
          unused value of the old one is added to it as extra days.
        </li>
        <li>
          Your new plan starts once the payment is confirmed. If you&rsquo;re charged and your plan
          doesn&rsquo;t change, contact us with your invoice number.
        </li>
        <li>
          Before your first payment we ask for your billing details, because every payment gets an invoice.
          You can download your invoices any time from Orders &amp; payments.
        </li>
        <li>
          Plans aren&rsquo;t refundable once they&rsquo;ve started, except for payment errors such as a double
          charge. See our <a href="/refunds">Refund &amp; return policy</a> and <a href="/cancellation">Cancellation policy</a>.
        </li>
        <li>
        A discount code lowers the price you see before you pay. Codes can expire or have limits, can&rsquo;t be
        exchanged for cash, and only one works per payment.
      </li>
      {interviews && (
        <li>
          An interview package gives you a set number of AI mock interviews to use within the days shown on it.
          Interviews not used in time expire. Packages aren&rsquo;t refundable once bought, except for payment
          errors.
        </li>
      )}
      {interviews && (
        <li>
          A paid AI mock interview isn&rsquo;t refundable, even if you don&rsquo;t start it before its booking
            expires, except for payment errors. If one stops because of a problem on our side, we set it up
            again at no charge.
          </li>
        )}
        <li>
          If online payment isn&rsquo;t available, you can ask for a plan from Settings, and we&rsquo;ll help
          you complete the payment.
        </li>
      </ul>

      <h2>Email forwarding</h2>
      <ul>
        <li>
          Your forwarding address is personal, so keep it private. If it is shared by mistake, reset it in
          Settings; the old address stops working immediately.
        </li>
        <li>
          Forward only emails you are entitled to share with us: your own job alerts. Do not forward other
          people&rsquo;s email or sensitive personal mail.
        </li>
        <li>
          We accept only genuine job alerts from supported job sites, including ones you forward by hand.
          Anything else, or anything over our limits, is discarded without notice.
        </li>
        <li>
          Supported sites may change, and forwarding may be paused for maintenance or security; job alerts
          sent during a pause may not be imported.
        </li>
      </ul>

      <h2>AI features</h2>
      <ul>
        <li>
          AI features run on AI providers we choose and pay for; you don&rsquo;t need an account of your own.
        Your plan decides which AI features you can use and may limit how much you use them. If you reach a
        limit, those features pause until it resets, and the rest of the Service keeps working. A limit you
        bought stays the same until that term ends, even if we change the plan later. We may change the
        providers we use.
        </li>
        <li>
          AI output can be wrong or incomplete. That includes summaries, fit scores, salary estimates,
          resume check scores, drafts and job details filled in from a pasted post or screenshot. Review it before relying
          on it. The resume check&rsquo;s score is our estimate, not a prediction of any particular employer&rsquo;s system,
          and no score guarantees an interview or a job.
        </li>
      </ul>

      {interviews && (
        <>
          <h2>Practice interviews</h2>
          <ul>
            <li>
              AI mock interviews are practice with an AI interviewer, not a real hiring process. The report is
              feedback to help you prepare; it doesn&rsquo;t predict how any employer will judge you.
            </li>
            <li>
              Expert interviews aren&rsquo;t available yet. Joining the waitlist doesn&rsquo;t reserve anything or
              promise a date or price. Their own terms will apply when they open.
            </li>
          </ul>
        </>
      )}
      {!interviews && (
        <>
          <h2>Expert interviews</h2>
          <p>
            Expert interviews aren&rsquo;t available yet. Joining the waitlist doesn&rsquo;t reserve anything or
            promise a date or price. Their own terms will apply when they open.
          </p>
        </>
      )}

      <h2>Acceptable use</h2>
      <p>You agree not to misuse the Service, including by:</p>
      <ul>
        <li>breaking the law or infringing others&rsquo; rights;</li>
        <li>attempting to disrupt, reverse-engineer, or gain unauthorized access to the Service;</li>
        <li>using the Service to send spam or unsolicited messages;</li>
        <li>sending email to {appName} addresses that you are not entitled to share, or sending large volumes to overload the Service;</li>
        <li>accessing the Service by automated means, or trying to get around its security checks, rate limits or plan limits.</li>
      </ul>

      <h2>Your content</h2>
      <p>
        You retain ownership of the content you add (leads, notes, resumes, your career profile,
        messages{interviews ? ", interview answers" : ""}). You grant us a limited license to store and process that content solely to operate the
        Service for you. Only add content you&rsquo;re entitled to share, such as job posts and
        screenshots you paste, and keep your own information accurate.
      </p>

      <h2>Third-party services</h2>
      <p>
        The Service works with third parties you choose to use, including the job sites whose alerts you
        forward{gmailOn ? ", Google (read-only Gmail, if you connect it)" : ""}{captchaKey ? ", Google reCAPTCHA (the security check on the log-in and sign-up pages)" : ""}. Your use of
        those services is also subject to their terms. The AI providers we use process what you send to AI
        features on our behalf. Our handling of your data is described in our{" "}
        <a href="/privacy">Privacy Policy</a>.
      </p>

      <h2>Disclaimers</h2>
      <p>
        The Service is provided &ldquo;as is&rdquo; without warranties of any kind. We do not guarantee that
        AI outputs (summaries, scores, drafts) are accurate or complete, so review them before relying on
        them. Job details come from the job sites&rsquo; emails and may be incomplete or out of date, so
        check the posting before you apply. {appName} never sends messages on your behalf; you are responsible
        for anything you send.
      </p>

      <h2>Limitation of liability</h2>
      <p>
        To the maximum extent permitted by law, {appName} is not liable for any indirect, incidental, or
        consequential damages, or for lost opportunities, arising from your use of the Service.
      </p>

      <h2>Termination</h2>
      <ul>
        <li>
          You may stop using the Service at any time. You can ask us to delete your account and all its
          data from Settings → Account (or by contacting us); we delete it after confirming your request and
          email you when it&rsquo;s done. You can cancel the request until then. Your data is deleted as
          described in our <a href="/privacy">Privacy Policy</a>.
        </li>
        <li>
          Reset leads (Settings → Account) permanently deletes all your leads and what is attached to them.
          Deleted data can&rsquo;t be restored, so download a copy first if you might need it.
        </li>
        <li>We may suspend or terminate access if you violate these Terms.</li>
      </ul>

      <h2>Governing law</h2>
      <p>These Terms are governed by Indian law and the applicable state law.</p>

      <h2>Changes</h2>
      <p>
        We may update these Terms from time to time, and the &ldquo;Last updated&rdquo; date above shows the latest
        version. Using the Service after a change means you accept the updated Terms.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about these Terms? Contact us at{" "}
        {supportEmail ? <a href={`mailto:${supportEmail}`}>{supportEmail}</a> : <span>our support address</span>}.
      </p>
      {business && <BusinessAddress business={business} />}
    </LegalLayout>
  );
}

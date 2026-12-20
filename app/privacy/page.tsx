import type { Metadata } from "next";
import { LegalLayout } from "@/components/marketing/legal-layout";
import { getAppName, getSupportEmail } from "@/lib/branding";
import { share } from "@/lib/share";
import { isGmailOAuthEnabled, supportedSiteExamples } from "@/lib/email-intake-data";
import { getRetentionConfig } from "@/lib/retention";
import { captchaSiteKey } from "@/lib/captcha";
import { getPublicBusiness } from "@/lib/billing-data";
import { BusinessAddress } from "@/components/marketing/business-address";
import { publicAtsCheckOpen } from "@/lib/ats-reports/public";
import { aiInterviewsInPrivacyPolicy, voiceServiceInPrivacyPolicy } from "@/lib/mock-interviews/public";
import { LEGAL_PAGES } from "@/lib/legal-dates";

// The Gmail / Google Limited Use section shows only while "Connect Gmail" is
// switched on (admin), the reCAPTCHA line only while the check is on; retention periods come from admin Settings → Data
// retention, so the policy always states what the Service actually does. The AI
// mock interview lines (spec D57) show while they're open, and for good once
// anyone has booked one.

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const appName = await getAppName();
  const title = "Privacy policy";
  const description = `How ${appName} collects, uses and protects your data, what the AI features send, how long data is kept and how to delete your account.`;
  return { title, description, alternates: { canonical: "/privacy" }, ...share({ appName, path: "/privacy", title: `${title} | ${appName}`, description }) };
}

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

export default async function PrivacyPage() {
  const [appName, supportEmail, gmailOn, sites, retention, captchaKey, business, interviews, voiceService, publicAts] = await Promise.all([
    getAppName(),
    getSupportEmail(),
    isGmailOAuthEnabled(),
    supportedSiteExamples(),
    getRetentionConfig(),
    captchaSiteKey(),
    getPublicBusiness(),
    aiInterviewsInPrivacyPolicy(),
    voiceServiceInPrivacyPolicy(),
    publicAtsCheckOpen(),
  ]);
  const contact = supportEmail || "our support address";
  // The cookies the Service sets today, as one readable list.
  const cookies = [
    "one that keeps you logged in",
    ...(publicAts ? ["one that holds a resume check while you sign up"] : []),
    ...(captchaKey ? ["the security check’s own (Google reCAPTCHA)"] : []),
  ];
  const cookieList = cookies.length > 1 ? `${cookies.slice(0, -1).join(", ")} and ${cookies[cookies.length - 1]}` : cookies[0];
  return (
    <LegalLayout title={LEGAL_PAGES["/privacy"].title} updated={LEGAL_PAGES["/privacy"].updated}>
      <p>
        This Privacy Policy explains what information {appName} (&ldquo;we&rdquo;, &ldquo;us&rdquo;) collects
        when you use our job search tracker (the &ldquo;Service&rdquo;), how we use it and how we keep it
        safe. By using the Service, you agree to this policy.
      </p>

      <h2>Information we collect</h2>
      <ul>
        <li><strong>Account information:</strong> your name, email address, and password (never stored in readable form).</li>
        <li><strong>Content you add:</strong> job leads, contacts, notes, outreach messages, and resumes (the file and the text we extract from it).</li>
        <li>
          <strong>Jobs you add with AI:</strong> the job post text or screenshot you paste into &ldquo;Add
          with AI&rdquo;. It is sent to one of the AI providers we use to fill in the form; we keep only the job
          details you save, not the screenshot.
        </li>
        <li>
          <strong>Career profile:</strong> what you choose to tell us about your career and job preferences:
          job title, experience, skills, education, certifications, the countries you can work in, target
          roles, preferred work mode and locations, notice period, and current and expected pay.
        </li>
        <li>
          <strong>Optional questions:</strong> if you choose to answer them, your gender, disability and
          veteran status. These are entirely optional, kept private to your account, never sent to an AI
          provider, and never used to score or rank you. You can clear them at any time.
        </li>
        {interviews && (
          <li>
            <strong>AI mock interviews:</strong> the setup you choose (role, industry, kind of interview, level,
            length and topics), the resume and job description you give it, the questions and your answers, your
            report, and a log of each interview&rsquo;s events, such as when it started, lost connection, resumed
            and ended.
          </li>
        )}
        <li>
          <strong>Job-alert emails you forward:</strong> the emails you, or a filter you set up, send to your
          private {appName} address (see &ldquo;Email forwarding&rdquo; below).
        </li>
        {gmailOn && (
          <li><strong>Gmail data:</strong> if you connect Google, we read email in your Gmail account to find and parse your LinkedIn job-alert messages (see below).</li>
        )}
        <li>
          <strong>Payments:</strong> when you buy a plan{interviews ? ", an AI mock interview or an interview package" : ""}, what you bought{interviews ? " (the plan and billing period, the interview or the package)" : " (the plan and billing period)"}, any discount code you used, the amounts
          (including any GST), the date, your invoice and its number, our payment provider&rsquo;s order and payment
          references, and the kind of method you used, such as UPI or card. Your card, UPI and bank details
          go straight to our payment provider, Razorpay. We never see or store them.
        </li>
        <li>
          <strong>Billing details:</strong> before your first payment we ask for the name and address your
          invoices go to, your mobile number and state, and, if you choose to give them, a GSTIN and business
          name or a PAN. We use them to issue your invoices, which tax law requires. Each invoice keeps a copy
          of the details as they were when you paid; changing them later only affects future invoices.
        </li>
        <li><strong>Usage data:</strong> basic technical logs needed to operate and secure the Service.</li>
        <li>
          <strong>Confirmation codes:</strong> when you reset your leads or ask to delete your account, we
          email you a one-time code. It works once, expires shortly, and is never stored in readable
          form.
        </li>
        {publicAts && (
          <li>
            <strong>Resume ATS checker:</strong> if you check a resume before you have an account, we keep the resume
            (the file or the text you paste), the job title and the job description, and your browser keeps a cookie
            that ties them to you. Nothing is sent to an AI provider yet. If you don&rsquo;t sign up, we delete them
            after the time the page shows. If you do, we keep them while you confirm your email, then they become your
            first ATS report and the uploaded file joins your resumes.
          </li>
        )}
        <li>
          <strong>Expert interviews waitlist:</strong> if you join it, we keep your email address and whether you&rsquo;d
          like to be an interviewer too. We use them only to tell you when Expert interviews open, and you can leave the
          list from the link in that email or by writing to us.
        </li>
        {captchaKey && (
        <li>
          <strong>Security check:</strong> the sign-in, sign-up, resume checker, Expert interviews waitlist and password pages use Google reCAPTCHA to
          keep out automated abuse. It sends Google information about your device and how you use the page
          (Google&rsquo;s{" "}
          <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>{" "}
          and{" "}
          <a href="https://policies.google.com/terms" target="_blank" rel="noopener noreferrer">Terms</a>{" "}
          apply).
        </li>
        )}
      </ul>

      <h2>Email forwarding</h2>
      <p>
        You get a private forwarding address that&rsquo;s unique to you. {appName} never accesses your
        mailbox: it only receives what you choose to send to that address.
      </p>
      <ul>
        <li>
          <strong>What we accept:</strong> emails that genuinely come from a supported job site (for example{" "}
          {sites}). We check that each email really comes from the job site; anything else is discarded.
          Job alerts you forward by hand are checked the same way.
        </li>
        <li>
          <strong>What we keep:</strong> from each accepted email, the job details (title, company,
          location, the job&rsquo;s link and short tags such as salary or experience), saved as leads in
          your account, plus the email&rsquo;s message ID so the same email is never imported twice. If an
          email can&rsquo;t be read, we keep its subject line as an ingestion issue so the problem can be
          fixed.
        </li>
        <li>
          <strong>What we don&rsquo;t keep:</strong> the email itself. It is held only briefly while it is
          processed, then deleted.
        </li>
        <li>
          <strong>Delivery log:</strong> for each email we record when it arrived, the job site and sender
          (only the sender&rsquo;s domain for emails we reject), its size and what happened to it. This log
          is kept for {days(retention.inboundLogDays)}.
        </li>
        <li>
          <strong>Gmail&rsquo;s confirmation email:</strong> when you add your address in Gmail, Google sends
          a confirmation email to it. We show it to you in Settings so you can approve forwarding, and
          delete it once forwarding is confirmed or you reset your address.
        </li>
        <li>
          <strong>While your plan has ended:</strong> emails that arrive are logged but not read, and
          nothing from them is kept.
        </li>
        <li>
          <strong>Stopping:</strong> remove the filter (or forwarding) in Gmail at any time. Resetting your
          address in Settings stops the old address immediately.
        </li>
      </ul>

      {gmailOn ? (
        <>
          <h2>How we use your Google/Gmail data</h2>
          <p>
            Connecting Google is optional and grants only the <strong>read-only</strong> Gmail scope
            (<code>gmail.readonly</code>). We use it for one purpose: to turn your job-alert emails into
            tracked job leads in your account.
          </p>
          <ul>
            <li>
              <strong>What we read:</strong> only messages that match your job-alert search. By default
              that means LinkedIn job-alert emails, and you can change it under Settings → Gmail. We do not open other email.
            </li>
            <li>
              <strong>What we keep:</strong> from each matching message, the job title, company, location
              and posting link, saved as a lead, plus the Gmail message ID so the same email is never
              imported twice. If a message can&rsquo;t be parsed, we keep its subject line so the problem
              can be fixed. We do not store the full content of your emails.
            </li>
            <li>
              <strong>What we never do:</strong> send, modify, label, or delete anything in your mailbox.
            </li>
          </ul>
          <p>
            {appName}&rsquo;s use and transfer of information received from Google APIs adheres to the{" "}
            <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer">
              Google API Services User Data Policy
            </a>
            , including the Limited Use requirements. In particular, Google user data:
          </p>
          <ul>
            <li>is used only to provide and improve the features you see in {appName};</li>
            <li>
              is transferred to others only as needed to provide those features (for example, to an AI
              provider when you request an AI feature, as described below), to comply with the law, or as part of
              a merger or acquisition with your prior notice;
            </li>
            <li>is never sold and never used for advertising;</li>
            <li>
              is never read by a person unless you ask us to (for example, in a support request), it is
              needed for security or to comply with the law, or it has been aggregated and anonymized;
            </li>
            <li>is never used to develop, improve, or train generalized AI or machine-learning models.</li>
          </ul>
          <p>
            Your Google tokens are stored encrypted. Disconnecting Google in Settings revokes our access
            at Google and deletes the stored tokens; you can also remove access at any time from your{" "}
            <a href="https://myaccount.google.com/permissions" target="_blank" rel="noopener noreferrer">
              Google Account permissions
            </a>
            .
          </p>
        </>
      ) : (
        <p>
          Any data obtained in the past through a Gmail connection remains subject to the{" "}
          <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer">
            Google API Services User Data Policy
          </a>
          , including its Limited Use requirements.
        </p>
      )}

      <h2>AI processing</h2>
      <p>
        AI features run only when you request them. We send the request to an AI provider we use, on our own account; you don&rsquo;t need an account of your own.
        For each feature we send only what it needs:
      </p>
      <ul>
        <li><strong>Summaries:</strong> the job description.</li>
        <li>
          <strong>Fit scores:</strong> the job&rsquo;s title, company and description, your resume text and the
          matching parts of your career profile (target roles, skills and tools, current title, years of
          experience, seniority, industries, preferred work mode and locations).
        </li>
        <li>
          <strong>Outreach drafts:</strong> the same details as fit scores, plus your professional summary and
          the contact you&rsquo;re writing to.
        </li>
        <li><strong>Salary insights:</strong> the job&rsquo;s title, company, location and description, your resume text, and the country in your profile.</li>
        <li>
          <strong>ATS reports:</strong> the resume&rsquo;s text, the job title and company, and the job
          description you give it. We keep them with the report until you delete it.
        </li>
        <li><strong>Add with AI:</strong> the job post text or screenshot you paste.</li>
        <li><strong>Structure with AI:</strong> the hiring-team or referral text you paste to add a contact.</li>
        <li><strong>Testing a prompt:</strong> the prompt and sample text you test.</li>
      </ul>
      <p>Your pay details and your answers to the optional questions are never sent.</p>
      <p>
        The provider uses this only to produce the result we show you, under its terms with us. We send
        nothing else, and we never use your data to train AI models.
      </p>
      <p>
        For each AI request we keep a short record: which feature it was for, the model, how much text went
        in and out, whether it worked and when. It never includes what was sent or the answer. We use it to
        count your plan&rsquo;s AI allowance and to keep AI working and its costs in check.
      </p>
      <p>
        <strong>Reading forwarded emails with AI:</strong> if your plan includes it and a forwarded email
        comes from a supported site we can&rsquo;t read automatically, we send that email&rsquo;s text (without
        attachments or images) to the AI provider to pick out the jobs. We keep the text only until it has
        been read, then delete it.
      </p>
      {interviews && (
        <>
          <p>
            <strong>AI mock interviews</strong> run the same way, on an AI provider we use. To plan your questions,
            run the interview and write your report, we send it the interview setup, your resume text, the job
            description, the same parts of your career profile as for fit scores, and the questions and answers so
            far. The provider processes them only to produce your interview and report, under its terms with us. We
            send nothing else, and we never use your interviews to train AI models.
          </p>
          <p>
            <strong>Who can read an interview:</strong> you, and our team. Our team can read a finished interview,
            its report, and the resume and job description used for it, to support you and improve the Service.
            Each time someone opens one, we record who and when. Employers never can.
          </p>
          <p>
            <strong>Speaking your answers:</strong> if you use the mic during an interview, your browser turns
            your speech into text with its own speech service (for example, Google&rsquo;s in Chrome or
            Apple&rsquo;s in Safari), under that company&rsquo;s terms. We only receive the text you send. We
            never receive or keep any audio.
          </p>
          {voiceService && (
            <p>
              <strong>The interviewer&rsquo;s voice:</strong> in a spoken interview, we send the interviewer&rsquo;s
              words to a company that turns them into speech. A question can mention something from your resume
              or the job description. Your answers aren&rsquo;t sent to it.
            </p>
          )}
        </>
      )}

      <h2>How we store and protect your data</h2>
      <p>
        Only our team can reach your data{interviews ? ", and every time someone opens a finished interview we record who and when" : ""}. We encrypt it on its way to and from your device, and never
        store passwords, keys or other credentials in readable form. Sensitive actions, such as resetting
        your leads or requesting account deletion, are confirmed with a one-time code sent to your email.
        No method of storage is perfectly secure, but we work to keep your information safe.
      </p>

      <h2>Cookies</h2>
      <p>
        We use only the cookies the Service needs: {cookieList}. We don&rsquo;t use advertising or tracking cookies.
      </p>

      <h2>Messages from us</h2>
      <p>
        Some emails are part of having an account, so they can&rsquo;t be turned off: payment confirmations with your invoice,
        and a reminder each day during the last week before your plan or free trial ends. The reminders
        stop as soon as you renew.
      </p>
      <p>
        Now and then we also send messages to everyone with an account, in the app, by email, or both.
        They come in two kinds:
      </p>
      <ul>
        <li>
          <strong>Important:</strong> things that affect your account or the Service, like planned downtime
          or a change to this policy. These always reach you while you have an account.
        </li>
        <li>
          <strong>Promotional:</strong> new features, tips and offers. You can turn these off in Settings →
          Notifications, or with the unsubscribe link at the bottom of any promotional email, which works
          without logging in.
        </li>
      </ul>
      <p>
        We only send these messages to addresses that have been confirmed.
      </p>
      <p>
        For every email we send you, of any kind, we keep a short record: your address, which email it was
        and its subject line, and whether it went out or failed. We don&rsquo;t keep a copy of the email
        itself. These records are deleted after the period given under Data retention.
      </p>

      <h2>Sharing</h2>
      <p>
        We do <strong>not</strong> sell your personal information. We share data only with the service
        providers we need to run {appName}, such as {gmailOn ? "Google (for Gmail access you authorize), " : ""}
        the AI providers we use, Razorpay (to take payments, under{" "}
        <a href="https://razorpay.com/privacy/" target="_blank" rel="noopener noreferrer">its privacy policy</a>) and our
        hosting and email providers, and only as far as needed to deliver the Service or comply with the
        law.
      </p>
      <p>
        Some discount codes are referral codes that belong to people who recommend {appName}. If you pay with one,
        the person who owns it sees your first name and the first letter of your last name, what you bought and when,
        and what you paid. They never see your email address, phone number or anything else about your account.
      </p>
      <p>
        Some of the providers we use process data outside India. We share only what each one needs, under their
        terms with us.
      </p>

      <h2>Your choices and rights</h2>
      <ul>
        <li>Access or update your information from Settings.</li>
        <li>Stop forwarding at any time by removing your Gmail filter; reset your address in Settings.</li>
        {gmailOn && <li>Disconnect Google at any time to revoke Gmail access.</li>}
        <li>See every email that reached your forwarding address in Settings → Email log.</li>
        <li>
          Turn off promotional messages in Settings → Notifications, or from the unsubscribe link in any
          promotional email.
        </li>
        <li>
          Delete all your leads and everything attached to them at any time (Settings → Account → Reset
          leads), after downloading a copy if you wish.
        </li>
        {interviews && (
          <li>
            Archive your AI mock interviews to clear them from your own screens, and restore them at any time
            (Settings → Account → Interview archive). Archiving doesn&rsquo;t delete them.
          </li>
        )}
        <li>
          Request deletion of your account and all associated data from Settings → Account, or by contacting
          us. When it&rsquo;s done we delete everything, including stored resume files, and email you; we keep
          only an anonymized record that the request was handled, and the payment records the law requires
          (see Data retention).
        </li>
      </ul>
      <p>
        Under Indian law you can also ask us what personal data we hold about you and how we use it, ask us to
        correct or erase it, name someone to act for you if you can&rsquo;t, and complain if you think we&rsquo;ve
        handled it wrongly. Write to our grievance officer (below), and we&rsquo;ll reply within 30 days.
      </p>

      <h2>Data retention</h2>
      <p>
        We keep your data while your account is active. Leads stay until you delete them, or until they
        are removed by automatic clean-up of stale leads when that is enabled. Records kept to run the
        Service are deleted automatically: the email delivery log after {days(retention.inboundLogDays)},
        ingestion issues after {days(retention.ingestIssueDays)}, the message IDs used to avoid importing
        an email twice after {days(retention.processedLedgerDays)}, notifications after{" "}
        {days(retention.notificationDays)}, the record of who our messages to everyone were emailed to after{" "}
        {days(retention.broadcastQueueDays)}, the record of each email we send you after{" "}
        {days(retention.sentEmailLogDays)}, the record of each AI request after {days(retention.aiUsageLogDays)},
        and the history of automatic status changes on your leads after {days(retention.autoActionDays)}, except
        changes you undid, which stay with the lead.
        {interviews
          ? ` AI mock interviews and their reports, including ones you've archived, stay in your account until it's deleted; the log of each interview's events is deleted after ${days(retention.aiInterviewEventDays)}.`
          : ""}
        {gmailOn ? " Disconnecting Google stops all further reading of your mailbox." : ""}
        {retention.unconfirmedSignupDays > 0
          ? ` If you sign up but never confirm your email or log in, we delete that account ${days(retention.unconfirmedSignupDays)} after sign-up.`
          : ""}{" "}
        We keep a waitlist email until you leave the list or ask us to remove it. Confirmation
        codes expire shortly and are then deleted. When you reset your leads they are deleted
        right away. When you ask us to delete your account, we delete your data, including resume
        files and everything taken from your job-alert emails, within 30 days and email you when
        it&rsquo;s done. Copies in backups expire within a further 30 days. We keep only an anonymized record that your
        request was handled, and limited records that the law requires. Those include payment records
        (the payment details above, with the name and email on the account when you paid) and your
        invoices, with the billing details printed on them, which we keep for as long as tax and accounting
        law requires, even after your account is deleted. The billing details saved on your account are
        deleted with it.
      </p>

      <h2>Grievance officer</h2>
      <p>
        For any question or complaint about your personal data, write to our grievance officer at{" "}
        {supportEmail ? <a href={`mailto:${supportEmail}`}>{supportEmail}</a> : <span>{contact}</span>}.
      </p>

      <h2>Changes to this policy</h2>
      <p>We may update this policy from time to time; the &ldquo;Last updated&rdquo; date above reflects the latest version.</p>

      <h2>Contact</h2>
      <p>
        Questions about this policy? Contact us at{" "}
        {supportEmail ? <a href={`mailto:${supportEmail}`}>{supportEmail}</a> : <span>{contact}</span>}.
      </p>
      {business && <BusinessAddress business={business} />}
    </LegalLayout>
  );
}

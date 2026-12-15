// The public ATS check (docs/ats-reports/spec.md, step 4). Not linked from the
// site or listed for search engines yet: its full copy is written with the new
// public site. A 404 while sign-up is closed or the sign-up plan has no reports.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { GlassBackdrop } from "@/components/marketing/glass-backdrop";
import { PublicAtsCheck } from "@/components/ats/public-ats-check";
import { ACTION_BUTTON_BG } from "@/components/ui/button";
import { getAppName, getTagline } from "@/lib/branding";
import { captchaSiteKey } from "@/lib/captcha";
import { getSessionUserId } from "@/lib/current-user";
import { durationText } from "@/lib/ats-reports/config-model";
import { getAtsConfig, publicAtsCheckOpen } from "@/lib/ats-reports/public";
import { guardMaintenance } from "@/lib/maintenance";
import { publicAiInterviewsOpen } from "@/lib/mock-interviews/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Resume ATS checker",
  description: "Upload your resume and a job description, and see what an applicant tracking system can read, which keywords are missing and what to fix first.",
  alternates: { canonical: "/resume-ats-checker" },
  robots: { index: false, follow: false },
};

export default async function ResumeAtsCheckerPage() {
  await guardMaintenance();
  if (!(await publicAtsCheckOpen())) notFound();
  const [appName, tagline, sessionId, siteKey, config, aiInterviews] = await Promise.all([getAppName(), getTagline(), getSessionUserId(), captchaSiteKey(), getAtsConfig(), publicAiInterviewsOpen()]);
  return (
    <div className="relative isolate min-h-dvh">
      <GlassBackdrop />
      <SiteHeader appName={appName} signupAllowed loggedIn={!!sessionId} aiInterviews={aiInterviews} />
      <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:py-16">
        <div className="mx-auto max-w-2xl text-center">
          <h1 className="text-4xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-5xl">Will your resume get past the software?</h1>
          <p className="mt-5 text-base leading-relaxed text-muted-foreground sm:text-lg">
            Many employers sort resumes with an applicant tracking system before anyone reads them. Add yours and the job you want, and see what to fix first.
          </p>
        </div>
        <div className="mt-10">
          {sessionId ? (
            <div className="glass rounded-3xl p-8 text-center">
              <p className="text-sm text-muted-foreground">You&apos;re signed in, so you can check your resume and keep every report in your account.</p>
              <Link href="/ats-reports" className={`mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-medium ${ACTION_BUTTON_BG}`}>
                Open ATS Check and Report <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          ) : (
            <PublicAtsCheck captchaSiteKey={siteKey} keptFor={durationText(config.holdMinutes)} />
          )}
        </div>
      </main>
      <SiteFooter appName={appName} tagline={tagline.text} aiInterviews={aiInterviews} />
    </div>
  );
}

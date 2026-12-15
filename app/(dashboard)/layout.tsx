import type { Metadata } from "next";
import { Logo } from "@/components/app-shell/logo";
import {
  SidebarNav,
  SidebarFooter,
  MobileNav,
  BottomNav,
} from "@/components/app-shell/main-nav";
import {
  NotificationsMenu,
  TopBarStats,
  TopBarSearch,
  PlanChip,
} from "@/components/app-shell/top-bar";
import { AutoSync } from "@/components/app-shell/auto-sync";
import { NotesButton } from "@/components/notes/notes-button";
import { NotesFloating } from "@/components/notes/notes-floating";
import { Toaster } from "@/components/ui/toast";
import {
  AddLeadProvider,
  HeaderAddLeadButton,
  AddLeadFab,
} from "@/components/leads/add-lead-dialog";
import { ContactSupportProvider, SupportIconButton } from "@/components/support/contact-support";
import { SupportWidget } from "@/components/support/support-widget";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getSessionUser, accessState, allowedInLimitedMode, redirectToLogin } from "@/lib/current-user";
import { guardMaintenance } from "@/lib/maintenance";
import { getAppName } from "@/lib/branding";
import { loadWorkspace } from "@/lib/queries";
import { WorkspaceProvider } from "@/lib/workspace-provider";
import { GlassBackdrop } from "@/components/marketing/glass-backdrop";
import { CareerProfileNotice } from "@/components/career/career-profile-notice";
import { careerCompletionFor } from "@/lib/career-data";
import { Suspense } from "react";
import { OnboardingTour } from "@/components/onboarding/onboarding-tour";
import { tourDue } from "@/lib/tour";
import { AtsPickup } from "@/components/ats/ats-pickup";
import { publicCheckWaiting } from "@/lib/ats-reports/public";
import { NotLimited } from "@/components/billing/not-limited";
import { LimitedModeProvider } from "@/lib/access-mode";
import { CodeTargetsProvider } from "@/components/coupons/code-box";
import { getCodeLimits } from "@/lib/coupons/config";
import { OPEN_LIMITS, codesWorkOn } from "@/lib/coupons/model";
import { FreshPage } from "@/lib/nav-reset";
import { LeadAreaOnly } from "@/components/app-shell/use-nav-area";
import { HideDuringInterview } from "@/components/mock-interviews/hide-during-interview";
import { InterviewPromptHost } from "@/components/leads/interview-date";
import { candidateAiOpen } from "@/lib/mock-interviews/config";
import { listPackagesOnSale } from "@/lib/mock-interviews/packages-data";

/** Sidebar offers with something to sell right now (AI interview packages: on sale and AI interviews open). */
async function activePromos(): Promise<string[]> {
  try {
    if (!(await candidateAiOpen())) return [];
    return (await listPackagesOnSale()).length > 0 ? ["ai-interview-packages"] : [];
  } catch {
    return [];
  }
}

// Per-user, session-gated routes — never statically prerendered (no DB at build).
export const dynamic = "force-dynamic";

// Private workspace: keep it out of search results.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Maintenance mode takes the whole user side offline (admin panel stays up).
  await guardMaintenance();
  // Gate on the account state: deactivated users can sign in but don't reach
  // the dashboard. Expired users get limited mode: only Upgrade Plan, Help &
  // support, guides, Settings (Help + Account) and Mock interviews open; lead
  // feature Server Actions refuse them too (getActiveUserId).
  const u = await getSessionUser();
  if (!u) return redirectToLogin();
  const state = accessState(u);
  if (state === "deactivated") redirect("/deactivated");
  const limited = state === "expired";
  if (limited) {
    // Set by middleware for every dashboard route.
    const path = (await headers()).get("x-pathname");
    if (path && !allowedInLimitedMode(path)) redirect("/upgrade");
  }
  const [workspace, appName, career, showTour, promoIds, atsWaiting] = await Promise.all([
    loadWorkspace(u.id),
    getAppName(),
    careerCompletionFor(u.id),
    tourDue(u.id),
    activePromos(),
    limited ? false : publicCheckWaiting(u.id),
  ]);
  // Where any code can work, per Settings' master switches: the "Have a code?" box shows only there.
  const codeLimits = await getCodeLimits().catch(() => OPEN_LIMITS);
  const codeTargets = (["plans", "ai_interviews", "packages"] as const).filter((t) => codesWorkOn(codeLimits, t));
  return (
    // App shell: full-height flex. On mobile the header + bottom nav are
    // fixed-height flex children and only <main> scrolls, so the bottom nav is
    // always pinned to the visible bottom (no reliance on position:fixed).
    <CodeTargetsProvider targets={codeTargets}>
    <LimitedModeProvider limited={limited}>
    <WorkspaceProvider initial={workspace}>
    <NotLimited>
      <AutoSync />
    </NotLimited>
    <ContactSupportProvider>
    <AddLeadProvider>
    {/* overflow-clip, not hidden: a hidden container can still be scrolled by script
        (select menus scrolling their option into view nudged the whole frame up).
        Clip doesn't let a flex item shrink below its content the way hidden does,
        hence min-h-0 on the content column below. */}
    {/* --notes-dock: the docked notepad's width, so the page makes room for it. */}
    <div className="app-glass relative isolate flex h-dvh flex-col overflow-clip pr-[var(--notes-dock,0px)] md:flex-row">
      {/* Fixed colour field behind the glass surfaces; <main> scrolls over it. */}
      <GlassBackdrop variant="app" />
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col overflow-y-auto border-r border-sidebar-border bg-sidebar md:flex">
        <div className="flex h-16 shrink-0 items-center border-b border-sidebar-border px-4">
          <Logo name={appName} />
        </div>
        <SidebarNav />
        <SidebarFooter promoIds={promoIds} />
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-clip">
        {/* Top app bar */}
        <header className="shrink-0 border-b border-white/80 bg-white/55 shadow-[0_1px_2px_-1px_oklch(0.51_0.24_277_/_0.12)] backdrop-blur-md">
          <div className="flex h-16 items-center gap-2 px-4 md:gap-3 md:px-6">
            <MobileNav name={appName} promoIds={promoIds} />
            <div className="md:hidden">
              <Logo showName={false} name={appName} />
            </div>
            <NotLimited>
              <LeadAreaOnly>
                <TopBarSearch />
              </LeadAreaOnly>
            </NotLimited>
            <div className="ml-auto flex items-center gap-1.5 sm:gap-2.5">
              <PlanChip className="hidden xl:inline-flex" />
              <NotLimited>
                <LeadAreaOnly>
                  <TopBarStats className="hidden lg:flex" />
                  <HeaderAddLeadButton />
                </LeadAreaOnly>
                <NotesButton />
              </NotLimited>
              {/* On phones the floating help bubble covers this — keep room for search. */}
              <div className="hidden sm:block">
                <SupportIconButton />
              </div>
              <NotLimited>
                <NotificationsMenu />
              </NotLimited>
            </div>
          </div>
        </header>
        {!career.complete && (
          <NotLimited>
            <CareerProfileNotice percent={career.percent} />
          </NotLimited>
        )}

        <main className="flex-1 overflow-y-auto px-4 pt-4 pb-6 md:px-6 md:pt-6 md:pb-8">
          <FreshPage>{children}</FreshPage>
        </main>

        {/* Mobile bottom nav — a flex child pinned below <main>, not fixed. */}
        <BottomNav />
      </div>

      {/* Mobile-only floating "Add lead" button (above the bottom nav). */}
      <NotLimited>
        <LeadAreaOnly>
          <AddLeadFab />
        </LeadAreaOnly>
      </NotLimited>
      </div>
      {/* Floating notepad (desktop): edge tab and window. Not on the live
          interview screen, so practice stays like a real interview. */}
      <NotLimited>
        <HideDuringInterview>
          <NotesFloating />
        </HideDuringInterview>
      </NotLimited>
      {/* Floating help launcher + panel (bottom-right, all dashboard pages). */}
      <HideDuringInterview>
        <SupportWidget />
      </HideDuringInterview>
      <Toaster />
      {/* "When is it? Practice now?" when a lead moves to Interview. */}
      <InterviewPromptHost />
      {/* First-login walkthrough + "Take the tour" (?tour=1 on /leads). */}
      <Suspense fallback={null}>
        <OnboardingTour autoStart={showTour} />
      </Suspense>
      {/* A resume checked on the public page before signing up: its report starts now. */}
      {atsWaiting && <AtsPickup />}
    </AddLeadProvider>
    </ContactSupportProvider>
    </WorkspaceProvider>
    </LimitedModeProvider>
    </CodeTargetsProvider>
  );
}

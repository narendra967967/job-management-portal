"use client";

// Onboarding tour (Driver.js) for the signed-in app. Runs on the Leads page:
// on its own for a user who hasn't seen the current tour version yet, or when
// the URL has ?tour=1 ("Take the tour" in the sidebar / phone menu). Desktop
// and phone get different steps; a step whose element isn't on screen (no
// leads yet, view switch hidden…) is skipped. Finishing or skipping stores the
// version (actions/tour.ts), so it never nags. Mock interview practice is only
// mentioned while AI interviews are open. Refreshed November 29, 2026.

import { useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { driver, type DriveStep } from "driver.js";
import "driver.js/dist/driver.css";
import { useFeatures, usePractice, useProfile } from "@/lib/mock-store";
import { markTourSeenAction } from "@/actions/tour";
import { ATS_CHANGED, fetchAtsStatus } from "@/components/ats/use-ats-menu";
import { ATS_REPORTS_PATH } from "@/lib/ats-reports/model";
import { NOTES_DESKTOP_QUERY } from "@/lib/notes-floating";

const sel = (id: string) => `[data-tour="${id}"]`;

/** First visible match (the phone menu duplicates sidebar anchors while open). */
function visible(selector: string): Element | null {
  for (const el of document.querySelectorAll(selector)) {
    if (el.getClientRects().length > 0) return el;
  }
  return null;
}

/** The notes step differs by plan (a lock when notes aren't included) and by
 *  screen: desktop has the tab on the right edge, phones the header button. */
function notesStep(hasNotes: boolean): DriveStep {
  const tab = window.matchMedia(NOTES_DESKTOP_QUERY).matches;
  const where = tab ? " Open it from this tab or press Alt + N, and drag it wherever it suits you." : "";
  return {
    element: sel("notes"),
    popover: {
      title: "Your notes",
      description: hasNotes
        ? `A private notepad for interview prep, questions to ask and anything else you don't want to lose. It saves as you type.${where}`
        : "A private notepad for interview prep and questions to ask. It's on higher plans, so you'll see a lock here until you upgrade.",
      side: tab ? "left" : "bottom",
      align: tab ? "center" : "end",
    },
  };
}

const NOTIFICATIONS_STEP: DriveStep = {
  element: sel("notifications"),
  popover: {
    title: "Notifications",
    description: "Follow-ups that are due and other updates land here, with a count on the bell. Open one to go straight to it.",
    side: "bottom",
    align: "end",
  },
};

const SUPPORT_STEP: DriveStep = {
  element: sel("support-widget"),
  popover: {
    title: "Talk to us",
    description: "This button is on every page. Write to us from here without leaving what you're doing. Our replies come back here too, with a badge so you don't miss them.",
    side: "left",
    align: "end",
  },
};

function desktopSteps(firstName: string, hasNotes: boolean, practiceOpen: boolean): DriveStep[] {
  return [
    {
      popover: {
        title: `Welcome to Jobtiva${firstName ? `, ${firstName}` : ""}`,
        description:
          "Here's a quick tour of the essentials. It takes a minute or two. AI summaries, fit scores and drafts work from the start, with nothing to set up.",
        nextBtnText: "Start tour",
        showButtons: ["next", "close"],
      },
    },
    {
      element: sel("nav-leads"),
      popover: {
        title: "Your leads",
        description: "Every job you're tracking lives here. New jobs from your job alerts land on this page.",
        side: "right",
      },
    },
    {
      element: sel("add-lead"),
      popover: {
        title: "Add a job",
        description: "Add a job by hand, or paste a job post or a screenshot and AI fills in the details for you.",
        side: "bottom",
        align: "end",
      },
    },
    {
      element: sel("status-tiles"),
      popover: {
        title: "Jobs by stage",
        description: "See how many jobs are at each stage. Click a tile to show only those jobs.",
        side: "bottom",
      },
    },
    {
      element: sel("view-toggle"),
      popover: {
        title: "List or board",
        description: "Work through a list, or switch to the board and drag jobs from one stage to the next.",
        side: "bottom",
        align: "end",
      },
    },
    {
      element: sel("lead-card"),
      popover: {
        title: "One card per job",
        description: `Change the status, set a reminder, add a contact or draft a message right from the card. Open it to read the full job description, the AI summary and your fit score.${
          practiceOpen ? " You can also practice a mock interview built from that job." : ""
        }`,
        side: "bottom",
      },
    },
    // Index 6 on purpose: mobileSteps reuses steps 0, 2, 5 and the last by position.
    {
      element: sel("main-menu"),
      popover: {
        title: "Two main menus",
        description:
          "Lead management holds everything for tracking jobs. Mock interviews is where you prepare for the interview itself. Switch between them here.",
        side: "right",
      },
    },
    ...(practiceOpen
      ? [
          {
            element: sel("menu-mock"),
            popover: {
              title: "Practice before the real one",
              description:
                "An AI interviewer asks questions built from the job and your résumé, then scores your answers in a report. Interview history and Performance show how you're improving. Your plan may include some interviews; others are paid per minute.",
              side: "right" as const,
            },
          },
        ]
      : []),
    {
      element: sel("group-leads"),
      popover: {
        title: "Your pipeline",
        description:
          "Ready to action lists your shortlisted and applied jobs, so you can act on them. Outreached holds the jobs you've messaged someone about, and Archive keeps closed, discarded and stale jobs.",
        side: "right",
      },
    },
    {
      element: sel("group-follow-up"),
      popover: {
        title: "Follow-ups",
        description: "To-do and Reminders keep track of what to do next, so no application goes quiet.",
        side: "right",
      },
    },
    {
      element: sel("group-network"),
      popover: {
        title: "Your network",
        description: "Contacts lists the recruiters and referrals you're talking to, and Outreach collects your messages.",
        side: "right",
      },
    },
    {
      element: sel("search"),
      popover: {
        title: "Search",
        description: "Find any job by company or title, from any page.",
        side: "bottom",
      },
    },
    {
      element: sel("nav-ats-reports"),
      popover: {
        title: "ATS Check and Report",
        description: "Check your résumé against any job. You get a score, the keywords you're missing and what to fix first. A number here means a report is ready to read.",
        side: "right",
      },
    },
    notesStep(hasNotes),
    NOTIFICATIONS_STEP,
    {
      element: sel("nav-orders"),
      popover: {
        title: "Orders & payments",
        description: "Every payment you make, for plans and mock interviews, with its invoice to download.",
        side: "right",
        align: "end",
      },
    },
    {
      element: sel("nav-settings"),
      popover: {
        title: "Settings",
        description:
          "Set up email forwarding here so your job alerts arrive on their own. This is also where your résumés, career profile and AI prompts live, and where you see how much of your plan's AI you've used. Under Account you can reset your leads or delete your account.",
        side: "right",
        align: "end",
      },
    },
    {
      element: sel("help"),
      popover: {
        title: "Guides and this tour",
        description: "How-to guides explain each feature step by step, and Take the tour starts this walkthrough again whenever you like.",
        side: "right",
        align: "end",
      },
    },
    SUPPORT_STEP,
    {
      popover: {
        title: "You're all set",
        description: "The most useful next step is setting up email forwarding, so new jobs start arriving on their own.",
        doneBtnText: "Done",
      },
    },
  ];
}

function mobileSteps(firstName: string, hasNotes: boolean, practiceOpen: boolean): DriveStep[] {
  // Positions 0, 2 and 5 (welcome, add a job, lead card) and the last are reused.
  const all = desktopSteps(firstName, hasNotes, practiceOpen);
  return [
    all[0],
    {
      element: sel("bottom-nav"),
      popover: {
        title: "Your main pages",
        description: "Leads, Ready to action, Outreached, To-do and Reminders are always one tap away.",
        side: "top",
      },
    },
    { element: sel("add-lead-fab"), popover: { ...all[2].popover, side: "left" } },
    { element: sel("lead-card"), popover: { ...all[5].popover, side: "bottom" } },
    notesStep(hasNotes),
    NOTIFICATIONS_STEP,
    {
      element: sel("menu"),
      popover: {
        title: "Everything else",
        description: `Open the menu to switch between Lead management and Mock interviews${
          practiceOpen ? ", where an AI interviewer helps you practice" : ""
        }. Contacts, Outreach, Orders & payments, Settings, guides and support are there too, along with Take the tour.`,
        side: "bottom",
        align: "start",
      },
    },
    { ...SUPPORT_STEP, popover: { ...SUPPORT_STEP.popover, side: "top" } },
    all[all.length - 1],
  ];
}

export function OnboardingTour({ autoStart }: { autoStart: boolean }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const { name } = useProfile();
  const { notes: hasNotes } = useFeatures();
  const { open: practiceOpen } = usePractice();
  const running = useRef(false);
  const autoDone = useRef(!autoStart);

  const requested = params.get("tour") === "1";

  // A report is new or being written (they came from the public ATS check): the
  // tour ends by taking them to it.
  const atsReport = useRef(false);
  useEffect(() => {
    const ask = () =>
      void fetchAtsStatus().then((s) => {
        atsReport.current = !!s && (s.unseen > 0 || s.working);
      });
    ask();
    window.addEventListener(ATS_CHANGED, ask);
    return () => window.removeEventListener(ATS_CHANGED, ask);
  }, []);

  useEffect(() => {
    if (pathname !== "/leads" || running.current) return;
    if (!requested && autoDone.current) return;

    // Let the page paint (leads, tiles) before measuring.
    const t = setTimeout(() => {
      if (running.current) return;
      running.current = true;
      autoDone.current = true;
      if (requested) router.replace("/leads", { scroll: false });

      const firstName = (name || "").trim().split(/\s+/)[0] ?? "";
      const isDesktop = window.matchMedia("(min-width: 768px)").matches;
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const steps = (isDesktop ? desktopSteps(firstName, hasNotes, practiceOpen) : mobileSteps(firstName, hasNotes, practiceOpen))
        .filter((s) => !s.element || visible(s.element as string))
        .map((s) => (s.element ? { ...s, element: () => visible(s.element as string)! } : s));
      const last = steps.length - 1;

      const tour = driver({
        steps,
        animate: !reduceMotion,
        smoothScroll: !reduceMotion,
        showProgress: true,
        progressText: "{{current}} of {{total}}",
        nextBtnText: "Next",
        prevBtnText: "Back",
        doneBtnText: "Done",
        allowClose: true,
        // Only × / Skip / Esc end the tour: a stray tap on the dimmed page does
        // nothing, and the highlighted element can't be clicked through.
        overlayClickBehavior: "none",
        disableActiveInteraction: true,
        overlayColor: "#1e1b4b",
        overlayOpacity: 0.55,
        stagePadding: 6,
        stageRadius: 12,
        popoverClass: "jobtiva-tour",
        onPopoverRender: (popover, { state }) => {
          // First step: a clear way out. Last step: jump to email forwarding.
          if (state.activeIndex === 0) {
            const skip = document.createElement("button");
            skip.type = "button";
            skip.textContent = "Skip";
            skip.className = "jobtiva-tour-skip";
            skip.addEventListener("click", () => tour.destroy());
            popover.footerButtons.prepend(skip);
          }
          if (state.activeIndex === last) {
            const report = atsReport.current;
            const cta = document.createElement("button");
            cta.type = "button";
            cta.textContent = report ? "See my ATS report" : "Set up email forwarding";
            cta.className = "jobtiva-tour-cta";
            cta.addEventListener("click", () => {
              tour.destroy();
              router.push(report ? ATS_REPORTS_PATH : "/settings?tab=forwarding");
            });
            popover.footerButtons.prepend(cta);
          }
        },
        onDestroyed: () => {
          running.current = false;
          // Finished, skipped or closed — don't start on its own again.
          void markTourSeenAction().catch(() => {});
        },
      });
      tour.drive();
    }, 600);
    return () => clearTimeout(t);
  }, [pathname, requested, router, name, hasNotes, practiceOpen]);

  return null;
}

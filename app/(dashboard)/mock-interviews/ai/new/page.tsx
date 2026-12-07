import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AiComingSoon } from "@/components/mock-interviews/coming-soon";
import { NewInterviewForm } from "@/components/mock-interviews/new-interview-form";
import { getCurrentUserId } from "@/lib/current-user";
import { aiInterviewsOpen, getModuleSettings } from "@/lib/mock-interviews/config";
import { getAllowance, getBookingSetup } from "@/lib/mock-interviews/data";
import { DIFFICULTIES, type Difficulty } from "@/lib/mock-interviews/model";
import { SAMPLE_MY_CREDITS, SAMPLE_PACKAGES } from "@/lib/mock-interviews/packages-sample";

export const metadata: Metadata = { title: "New AI interview" };
export const dynamic = "force-dynamic";

export default async function NewAiInterviewPage({
  searchParams,
}: {
  searchParams: Promise<{ lead?: string; resume?: string; edit?: string; level?: string; length?: string; preview?: string }>;
}) {
  const settings = await getModuleSettings();
  if (!aiInterviewsOpen(settings)) return <AiComingSoon />;
  const [userId, sp] = await Promise.all([getCurrentUserId(), searchParams]);
  const [realAllowance, editing] = await Promise.all([getAllowance(userId), sp.edit ? getBookingSetup(userId, sp.edit) : null]);
  // AI interview packages, build step 1 only: ?preview=no-allowance shows the form as if the
  // plan's interviews were used up, so the credit messages can be checked. Gone with the sample data.
  const allowance = SAMPLE_PACKAGES && sp.preview === "no-allowance" ? ({ kind: "none" } as const) : realAllowance;
  // Only a booking that hasn't started can be edited (D13c).
  if (sp.edit && !editing) notFound();
  // "Use a credit" links open the form on that credit's level and length.
  const level = DIFFICULTIES.find((d) => d === sp.level) as Difficulty | undefined;
  const length = Number(sp.length);
  return (
    <NewInterviewForm
      allowance={allowance}
      options={{
        categories: settings.categories,
        categoryIcons: settings.categoryIcons,
        durations: settings.durations,
        minutesPerQuestion: settings.minutesPerQuestion,
        wrapUpMinutes: settings.wrapUpMinutes,
        pricing: settings.pricing,
      }}
      leadId={sp.lead}
      resumeId={sp.resume}
      editing={editing ?? undefined}
      // AI interview packages, build step 1: sample credits outside production.
      credits={SAMPLE_PACKAGES ? SAMPLE_MY_CREDITS : []}
      initialType={level && settings.durations.includes(length) ? { difficulty: level, durationMin: length } : undefined}
    />
  );
}

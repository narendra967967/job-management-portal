import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AiComingSoon } from "@/components/mock-interviews/coming-soon";
import { NewInterviewForm } from "@/components/mock-interviews/new-interview-form";
import { getCurrentUserId } from "@/lib/current-user";
import { aiInterviewsOpen, getModuleSettings } from "@/lib/mock-interviews/config";
import { getAllowance, getBookingSetup } from "@/lib/mock-interviews/data";
import { DIFFICULTIES, type Difficulty } from "@/lib/mock-interviews/model";
import { listMyCredits } from "@/lib/mock-interviews/packages-data";

export const metadata: Metadata = { title: "New AI interview" };
export const dynamic = "force-dynamic";

export default async function NewAiInterviewPage({
  searchParams,
}: {
  searchParams: Promise<{ lead?: string; resume?: string; edit?: string; level?: string; length?: string }>;
}) {
  const settings = await getModuleSettings();
  if (!aiInterviewsOpen(settings)) return <AiComingSoon />;
  const [userId, sp] = await Promise.all([getCurrentUserId(), searchParams]);
  const [allowance, editing, credits] = await Promise.all([getAllowance(userId), sp.edit ? getBookingSetup(userId, sp.edit) : null, listMyCredits(userId)]);
  // Only a booking that hasn't started can be edited (D13c).
  if (sp.edit && !editing) notFound();
  // "Use a credit" links open the form on that credit's level and length.
  const level = DIFFICULTIES.find((d) => d === sp.level) as Difficulty | undefined;
  const length = Number(sp.length);
  return (
    <Suspense>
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
        // Unused AI interview package credits, so the form can say one covers it (P17–P18).
        credits={credits}
        initialType={level && settings.durations.includes(length) ? { difficulty: level, durationMin: length } : undefined}
      />
    </Suspense>
  );
}

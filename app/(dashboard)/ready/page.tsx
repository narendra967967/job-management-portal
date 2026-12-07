import { InfoTip } from "@/components/ui/info-tip";
import { LeadsBrowser } from "@/components/leads/leads-browser";
import { InterviewsComingUp } from "@/components/leads/lead-practice";

export default function ReadyPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h1 className="text-lg font-semibold tracking-tight">Ready to action</h1>
        <InfoTip label="What's in Ready to action" className="self-center">
          Your shortlisted and applied jobs.
        </InfoTip>
      </div>
      <InterviewsComingUp compact />
      <LeadsBrowser scope="ready" />
    </div>
  );
}

import { InfoTip } from "@/components/ui/info-tip";
import { LeadsBrowser } from "@/components/leads/leads-browser";

export default function ArchivePage() {
  return (
    <div className="mx-auto max-w-5xl space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h1 className="text-lg font-semibold tracking-tight">Archive</h1>
        <InfoTip label="What's in Archive" className="self-center">
          Stale, closed and discarded leads.
        </InfoTip>
      </div>
      <LeadsBrowser scope="archive" />
    </div>
  );
}

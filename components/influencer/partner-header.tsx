"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Logo } from "@/components/app-shell/logo";
import { partnerSignOut } from "@/lib/auth-partner-client";

/** Top bar of the partner dashboard. Signed in: Sign out; on the private link there's nothing to sign out of. */
export function PartnerHeader({ appName, signedIn }: { appName: string; signedIn: boolean }) {
  const router = useRouter();
  return (
    <header className="mx-auto mb-6 flex max-w-6xl items-center justify-between gap-3">
      <Logo name={appName} />
      {signedIn && (
        <button
          type="button"
          onClick={async () => {
            await partnerSignOut().catch(() => {});
            router.replace("/influencer");
            router.refresh();
          }}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <LogOut className="size-4" aria-hidden /> Sign out
        </button>
      )}
    </header>
  );
}

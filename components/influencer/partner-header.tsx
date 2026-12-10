import Link from "next/link";
import { LogOut } from "lucide-react";
import { Logo } from "@/components/app-shell/logo";

/** Top bar of the partner dashboard. Signed in: a sign-out link; on the private link: nothing to sign out of. */
export function PartnerHeader({ appName, signedIn }: { appName: string; signedIn: boolean }) {
  return (
    <header className="mx-auto mb-6 flex max-w-6xl items-center justify-between gap-3">
      <Logo name={appName} />
      {signedIn && (
        <Link href="/influencer" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
          <LogOut className="size-4" aria-hidden /> Sign out
        </Link>
      )}
    </header>
  );
}

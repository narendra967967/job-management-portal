// Public marketing footer. Pages use PublicFooter (public-chrome.tsx), which
// decides the product links and passes the support email. Brand and contact on
// the left, two link columns, and the legal links in the bottom row. Every link
// is 44px tall on phones.

import Link from "next/link";
import { ArrowUpRight, Mail, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/app-shell/logo";

type FooterLink = { href: string; label: string };

function Column({ title, links }: { title: string; links: FooterLink[] }) {
  return (
    <nav aria-label={title}>
      <p className="text-sm font-semibold">{title}</p>
      <ul className="mt-2 text-sm md:mt-4 md:space-y-2.5">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="group inline-flex min-h-11 items-center gap-1 text-muted-foreground transition-colors hover:text-primary md:min-h-0">
              {l.label}
              <ArrowUpRight className="size-3.5 -translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100 motion-reduce:transition-none" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function SiteFooter({ appName, tagline, product, supportEmail, advice = false }: { appName: string; tagline?: string; product: FooterLink[]; supportEmail?: string | null; advice?: boolean }) {
  const year = new Date().getFullYear();
  const productLinks = product.map((l) =>
    l.href === "/ai-mock-interviews" ? { ...l, label: "AI mock interviews" } : l.href === "/resume-ats-checker" ? { ...l, label: "Resume ATS checker" } : l,
  );
  return (
    <footer className="relative mt-8 overflow-hidden border-t border-white/80 bg-white/55 backdrop-blur-md">
      {/* A thin colored line along the top, and a soft glow behind the brand. */}
      <div aria-hidden className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/40 to-transparent" />
      <div aria-hidden className="pointer-events-none absolute -top-32 -left-24 size-80 rounded-full bg-primary/10 blur-3xl" />

      <div className="relative mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-10 px-4 pt-14 pb-10 sm:px-6 md:grid-cols-[1.6fr_1fr_1fr] md:gap-x-10">
        <div className="col-span-2 md:col-span-1">
          <Link href="/#home" className="inline-flex min-h-11 items-center gap-2.5">
            <Logo showName={false} name={appName} />
            <span className="text-lg font-semibold tracking-tight">{appName}</span>
          </Link>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">{tagline || "Your job search, organized end to end."}</p>
          <div className="mt-5 flex flex-col items-start gap-2.5">
            {supportEmail && (
              <a href={`mailto:${supportEmail}`} className="glass inline-flex min-h-11 items-center gap-2 rounded-xl px-3.5 text-sm font-medium break-all transition-colors hover:bg-white/90">
                <Mail className="size-4 shrink-0 text-primary" aria-hidden /> {supportEmail}
              </a>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200">
              <ShieldCheck className="size-3.5" aria-hidden /> Your data is never sold or used for ads
            </span>
          </div>
        </div>
        <Column title="Product" links={productLinks} />
        <Column
          title="Company"
          links={[
            { href: "/about", label: "About" },
            { href: "/help", label: "Guides" },
            ...(advice ? [{ href: "/career-advice", label: "Career advice" }] : []),
            { href: "/#faq", label: "FAQ" },
            { href: "/about#contact", label: "Contact" },
            { href: "/login", label: "Log in" },
          ]}
        />
      </div>

      <div className="relative border-t border-white/80">
        {/* Right padding: the floating back-to-top button sits in that corner. */}
        <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-4 pb-20 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:pr-20 sm:pb-4">
          <p className="py-2">
            © {year} {appName}. All rights reserved.
          </p>
          <nav aria-label="Legal" className="flex flex-wrap gap-x-5">
            {[
              { href: "/privacy", label: "Privacy" },
              { href: "/terms", label: "Terms" },
              { href: "/refunds", label: "Refunds" },
              { href: "/cancellation", label: "Cancellation" },
              { href: "/delivery", label: "Delivery" },
              { href: "/site-map", label: "Site map" },
            ].map((l) => (
              <Link key={l.href} href={l.href} className="inline-flex min-h-11 items-center hover:text-primary sm:min-h-0 sm:py-2">
                {l.label}
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </footer>
  );
}

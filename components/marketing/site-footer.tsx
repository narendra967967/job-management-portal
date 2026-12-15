// Public marketing footer: brand, links, legal links, copyright. Pages use
// PublicFooter (public-chrome.tsx), which decides the product links. Touch
// targets are 44px tall on phones.

import Link from "next/link";
import { Logo } from "@/components/app-shell/logo";

const linkCls = "inline-flex min-h-11 items-center text-muted-foreground hover:text-foreground md:min-h-0";

function Column({ title, links }: { title: string; links: { href: string; label: string }[] }) {
  return (
    <div>
      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</p>
      <ul className="mt-2 text-sm md:mt-3 md:space-y-2">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className={linkCls}>
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SiteFooter({ appName, tagline, product }: { appName: string; tagline?: string; product: { href: string; label: string }[] }) {
  const year = new Date().getFullYear();
  return (
    <footer className="glass-subtle mt-8 rounded-none border-x-0 border-b-0">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-8 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="col-span-2 max-w-xs md:col-span-1">
          <Link href="/#home" className="flex items-center gap-2.5">
            <Logo showName={false} name={appName} />
            <span className="text-base font-semibold tracking-tight">{appName}</span>
          </Link>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{tagline || "Your job search, organized end to end."}</p>
        </div>
        <Column title="Product" links={product.map((l) => (l.href === "/ai-mock-interviews" ? { ...l, label: "AI mock interviews" } : l.href === "/resume-ats-checker" ? { ...l, label: "Resume ATS checker" } : l))} />
        <Column
          title="Company"
          links={[
            { href: "/#about", label: "About" },
            { href: "/#faq", label: "FAQ" },
            { href: "/#contact", label: "Contact" },
            { href: "/login", label: "Log in" },
          ]}
        />
        <Column
          title="Legal"
          links={[
            { href: "/privacy", label: "Privacy policy" },
            { href: "/terms", label: "Terms & conditions" },
            { href: "/refunds", label: "Refund policy" },
          ]}
        />
      </div>
      <div className="border-t border-white/70">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <p>© {year} {appName}. All rights reserved.</p>
          <p>Your data is never sold or used for advertising.</p>
        </div>
      </div>
    </footer>
  );
}

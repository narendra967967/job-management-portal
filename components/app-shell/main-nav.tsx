"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import {
  LayoutGrid,
  ListChecks,
  Users,
  MessageSquare,
  Bell,
  Archive,
  Settings,
  LogOut,
  Menu,
  X,
  Rocket,
  ScanSearch,
  Send,
  ChevronDown,
  Lock,
  type LucideIcon,
} from "lucide-react";
import { BookOpen, Bot, Briefcase, Compass, History, LifeBuoy, MessagesSquare, PackageOpen, Receipt, Sparkles, TrendingUp, UserRound } from "lucide-react";
import { useNavArea } from "@/components/app-shell/use-nav-area";
import { LEADS_HOME, MOCK_INTERVIEWS_HOME, type NavArea } from "@/lib/nav-area";
import { Logo } from "@/components/app-shell/logo";
import { SidebarAddLeadButton } from "@/components/leads/add-lead-dialog";
import { SupportNavButton, useContactSupport } from "@/components/support/contact-support";
import { PlanBadge } from "@/components/ui/plan-badge";
import { useProfile } from "@/lib/mock-store";
import { signOutToHome } from "@/lib/auth-client";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useLimitedMode } from "@/lib/access-mode";
import { freshNavigation } from "@/lib/nav-reset";
import { useAtsUnseen } from "@/components/ats/use-ats-menu";
import { ATS_REPORTS_PATH, ATS_REPORTS_TITLE } from "@/lib/ats-reports/model";

function initials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("");
}

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

/** `direct`: no heading to open, its items are always in view. */
type NavGroupDef = { label: string; items: NavItem[]; direct?: boolean };

// Two main menus (lib/nav-area.ts), each organised into collapsible groups.
// Lead management: the job tracker.
const LEAD_GROUPS: NavGroupDef[] = [
  {
    label: "Leads",
    items: [
      { href: "/leads", label: "Leads", icon: LayoutGrid },
      { href: "/ready", label: "Ready to action", icon: Rocket },
      { href: "/outreached", label: "Outreached", icon: Send },
      { href: "/archive", label: "Archive", icon: Archive },
    ],
  },
  {
    label: "Follow-up",
    items: [
      { href: "/todo", label: "To-do", icon: ListChecks },
      { href: "/reminders", label: "Reminders", icon: Bell },
    ],
  },
  {
    label: "Network",
    items: [
      { href: "/contacts", label: "Contacts", icon: Users },
      { href: "/outreach", label: "Outreach", icon: MessageSquare },
    ],
  },
  { label: "Resume", direct: true, items: [{ href: ATS_REPORTS_PATH, label: ATS_REPORTS_TITLE, icon: ScanSearch }] },
];

// Mock interviews: the Interview Preparation module (docs/interview-prep/spec.md).
const MOCK_GROUPS: NavGroupDef[] = [
  {
    label: "Practice",
    items: [
      { href: "/mock-interviews/ai", label: "AI mock interviews", icon: Bot },
      { href: "/mock-interviews/expert", label: "Expert interviews", icon: UserRound },
    ],
  },
  {
    label: "Progress",
    items: [
      { href: "/mock-interviews/history", label: "Interview history", icon: History },
      { href: "/mock-interviews/performance", label: "Performance", icon: TrendingUp },
    ],
  },
];

const GROUPS: Record<NavArea, NavGroupDef[]> = { leads: LEAD_GROUPS, mock: MOCK_GROUPS };

// Mobile bottom tab bar — the most-used destinations of the open main menu.
const BOTTOM_NAV: Record<NavArea, NavItem[]> = {
  leads: [
    { href: "/leads", label: "Leads", icon: LayoutGrid },
    { href: "/ready", label: "Ready", icon: Rocket },
    { href: "/outreached", label: "Outreached", icon: Send },
    { href: "/todo", label: "To-do", icon: ListChecks },
    { href: "/reminders", label: "Reminders", icon: Bell },
  ],
  mock: [
    { href: "/mock-interviews/ai", label: "AI interview", icon: Bot },
    { href: "/mock-interviews/expert", label: "Expert", icon: UserRound },
    { href: "/mock-interviews/history", label: "History", icon: History },
    { href: "/mock-interviews/performance", label: "Performance", icon: TrendingUp },
  ],
};

const MAIN_MENUS: { area: NavArea; href: string; label: string; icon: LucideIcon }[] = [
  { area: "leads", href: LEADS_HOME, label: "Lead management", icon: Briefcase },
  { area: "mock", href: MOCK_INTERVIEWS_HOME, label: "Mock interviews", icon: MessagesSquare },
];

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}

function NavLink({
  href,
  label,
  icon: Icon,
  pathname,
  badge = 0,
}: NavItem & { pathname: string; badge?: number }) {
  const active = isActive(pathname, href);
  return (
    <Link
      href={href}
      onClick={() => freshNavigation(href)}
      data-tour={`nav${href.replace(/\//g, "-")}`}
      className={cn(
        "relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
        active
          ? "bg-gradient-to-r from-primary/12 to-primary/[0.03] font-semibold text-primary before:absolute before:top-1/2 before:left-0 before:h-5 before:w-1 before:-translate-y-1/2 before:rounded-r-full before:bg-primary"
          : "font-medium text-muted-foreground hover:bg-sidebar-accent hover:text-foreground",
      )}
    >
      <Icon className="size-5 shrink-0" aria-hidden />
      {label}
      {badge > 0 && (
        <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground tabular-nums">
          {badge}
          <span className="sr-only"> new</span>
        </span>
      )}
    </Link>
  );
}

/** Limited mode: a locked item. Still visible (so users see what they'd get
 *  back) and it leads to Upgrade Plan. */
function LockedNavLink({ label, icon: Icon }: NavItem) {
  return (
    <Link
      href="/upgrade"
      onClick={() => freshNavigation("/upgrade")}
      aria-label={`${label} (locked, upgrade your plan to unlock)`}
      className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground/60 transition-colors hover:bg-sidebar-accent"
    >
      <Icon className="size-5 shrink-0" aria-hidden />
      <span className="flex-1">{label}</span>
      <Lock className="size-3.5 shrink-0" aria-hidden />
    </Link>
  );
}

/** The one open menu in limited mode. */
function UpgradePlanLink({ pathname }: { pathname: string }) {
  const active = isActive(pathname, "/upgrade");
  return (
    <Link
      href="/upgrade"
      onClick={() => freshNavigation("/upgrade")}
      className={cn(
        "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors",
        active
          ? "bg-gradient-to-r from-primary to-[oklch(0.5_0.2_308)] text-primary-foreground shadow-sm"
          : "bg-primary/10 text-primary hover:bg-primary/15",
      )}
    >
      <Sparkles className="size-5 shrink-0" aria-hidden />
      Upgrade Plan
    </Link>
  );
}

/* ---------------- promotions ---------------- */

/**
 * The sidebar's promotions section (owner, December 7, 2026): the one place for
 * marketing and upselling, just above Help & support, in the sidebar and the
 * phone menu. To promote something new, add an entry here; it shows as a card.
 */
interface Promo {
  id: string;
  href: string;
  title: string;
  line: string;
  badge?: string;
  icon: LucideIcon;
}

const PROMOS: Promo[] = [
  {
    // AI interview packages (docs/interview-packs): shown while one is on sale and AI interviews are open.
    id: "ai-interview-packages",
    href: "/mock-interviews/packages",
    title: "AI interview packages",
    line: "Buy in bulk and save",
    badge: "Save",
    icon: PackageOpen,
  },
];

/** The offers that have something to sell right now, worked out by the dashboard layout. */
export type PromoId = (typeof PROMOS)[number]["id"];

function SidebarPromos({ ids }: { ids: string[] }) {
  const pathname = usePathname();
  const promos = PROMOS.filter((p) => ids.includes(p.id));
  if (promos.length === 0) return null;
  return (
    <section aria-label="Offers" className="space-y-2 px-3 pb-3">
      {promos.map(({ id, href, title, line, badge, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <Link
            key={id}
            href={href}
            onClick={() => freshNavigation(href)}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-11 items-center gap-3 rounded-xl border px-3 py-2 text-sm transition-colors",
              active
                ? "border-transparent bg-gradient-to-r from-primary to-[oklch(0.5_0.2_308)] text-primary-foreground shadow-sm"
                : "border-primary/25 bg-gradient-to-r from-primary/10 to-violet-500/8 text-foreground hover:border-primary/50",
            )}
          >
            <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", active ? "bg-white/20" : "bg-gradient-to-br from-primary to-violet-600 text-white shadow-sm")}>
              <Icon className="size-4" aria-hidden />
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block font-semibold">{title}</span>
              <span className={cn("block text-[11px]", active ? "text-primary-foreground/80" : "text-muted-foreground")}>{line}</span>
            </span>
            {badge && (
              <span className={cn("shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold", active ? "bg-white/20 text-primary-foreground" : "bg-emerald-600 text-white")}>
                {badge}
              </span>
            )}
          </Link>
        );
      })}
    </section>
  );
}

/** A collapsible group of nav links (controlled — the parent runs the accordion). */
function NavGroup({
  label,
  items,
  pathname,
  open,
  onToggle,
  locked = false,
}: {
  label: string;
  items: NavItem[];
  pathname: string;
  open: boolean;
  onToggle: () => void;
  locked?: boolean;
}) {
  return (
    <div data-tour={`group-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground/70 uppercase transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <span>{label}</span>
        <ChevronDown
          className={cn("size-3.5 transition-transform duration-200", !open && "-rotate-90")}
          aria-hidden
        />
      </button>
      {/* Smooth height collapse via grid-rows 1fr↔0fr (animates both directions). */}
      <div
        className={cn(
          "grid transition-[grid-template-rows] duration-200 ease-out",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className="overflow-hidden">
          <div className="mt-0.5 space-y-1" aria-hidden={!open}>
            {items.map((item) =>
              locked ? (
                <LockedNavLink key={item.href} {...item} />
              ) : (
                <NavLink key={item.href} {...item} pathname={pathname} />
              ),
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Index of the group that holds the active route, or -1. */
function activeGroupIndex(groups: NavGroupDef[], pathname: string): number {
  return groups.findIndex((g) => g.items.some((it) => isActive(pathname, it.href)));
}

/** The two main menus. Each opens its area's first page; the open one is
 *  highlighted and its groups are listed below. */
function MainMenu({ area }: { area: NavArea }) {
  const limited = useLimitedMode();
  return (
    <div data-tour="main-menu" className="space-y-1 rounded-xl border border-sidebar-border bg-sidebar-accent/40 p-1">
      {MAIN_MENUS.map(({ area: a, href: home, label, icon: Icon }) => {
        const current = a === area;
        // With the plan ended, Lead management is locked: Upgrade Plan stands in for it.
        const href = limited && a === "leads" ? "/upgrade" : home;
        return (
          <Link
            key={a}
            href={href}
            onClick={() => freshNavigation(href)}
            aria-current={current ? "true" : undefined}
            data-tour={`menu-${a}`}
            className={cn(
              "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-semibold transition-colors",
              current
                ? "bg-card text-primary shadow-sm"
                : "text-muted-foreground hover:bg-card/60 hover:text-foreground",
            )}
          >
            <Icon className="size-5 shrink-0" aria-hidden />
            {label}
          </Link>
        );
      })}
    </div>
  );
}

/** The collapsible groups of one main menu — an accordion: only one group is open
 *  at a time, and the one holding the current page opens itself. */
function AreaGroups({ groups, locked }: { groups: NavGroupDef[]; locked: boolean }) {
  const pathname = usePathname();
  const unseen = useAtsUnseen(!locked && groups.some((g) => g.items.some((i) => i.href === ATS_REPORTS_PATH)));
  const activeIdx = activeGroupIndex(groups, pathname);
  const [openIdx, setOpenIdx] = useState<number | null>(activeIdx >= 0 ? activeIdx : 0);

  // Follow navigation: when the active page moves to another group, open it.
  useEffect(() => {
    if (activeIdx >= 0) setOpenIdx(activeIdx);
  }, [activeIdx]);

  return (
    <>
      {groups.map((g, i) =>
        g.direct ? (
          <div key={g.label} className="space-y-1">
            {g.items.map((item) => (locked ? <LockedNavLink key={item.href} {...item} /> : <NavLink key={item.href} {...item} pathname={pathname} badge={item.href === ATS_REPORTS_PATH ? unseen : 0} />))}
          </div>
        ) : (
          <NavGroup
            key={g.label}
            label={g.label}
            items={g.items}
            pathname={pathname}
            open={openIdx === i}
            onToggle={() => setOpenIdx((cur) => (cur === i ? null : i))}
            locked={locked}
          />
        ),
      )}
    </>
  );
}

/** Persistent left sidebar — desktop only (md+); the phone menu reuses it.
 *  In limited mode (plan ended) Lead management is locked but Mock interviews
 *  stays open (spec D4). */
export function SidebarNav() {
  const pathname = usePathname();
  const limited = useLimitedMode();
  const area = useNavArea();

  return (
    <nav className="flex flex-col gap-3 p-3">
      {limited ? (
        <UpgradePlanLink pathname={pathname} />
      ) : (
        area === "leads" && <SidebarAddLeadButton />
      )}
      <MainMenu area={area} />
      {/* Keyed by area so each main menu starts with its own accordion state. */}
      <AreaGroups key={area} groups={GROUPS[area]} locked={limited && area === "leads"} />
    </nav>
  );
}

/** Sidebar footer — desktop: Settings link + profile + logout. */
export function SidebarFooter({ promoIds = [] }: { promoIds?: string[] }) {
  const pathname = usePathname();
  const limited = useLimitedMode();
  const profile = useProfile();
  const active = isActive(pathname, "/settings");
  const guidesActive = isActive(pathname, "/guides");
  const ordersActive = isActive(pathname, "/orders");
  return (
    <div className="mt-auto">
      <SidebarPromos ids={promoIds} />
      <div className="border-t p-3">
      <div data-tour="help">
      <SupportNavButton className="mb-1" />
      <Link
        href="/guides"
        onClick={() => freshNavigation("/guides")}
        className={cn(
          "relative mb-1 flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
          guidesActive
            ? "bg-gradient-to-r from-primary/12 to-primary/[0.03] font-semibold text-primary before:absolute before:top-1/2 before:left-0 before:h-5 before:w-1 before:-translate-y-1/2 before:rounded-r-full before:bg-primary"
            : "font-medium text-muted-foreground hover:bg-sidebar-accent hover:text-foreground",
        )}
      >
        <BookOpen className="size-5 shrink-0" aria-hidden />
        How-to guides
      </Link>
      {/* Restart the onboarding tour (components/onboarding/onboarding-tour.tsx). */}
      {!limited && (
      <Link
        href="/leads?tour=1"
        onClick={() => freshNavigation("/leads?tour=1")}
        className="relative mb-1 flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
      >
        <Compass className="size-5 shrink-0" aria-hidden />
        Take the tour
      </Link>
      )}
      </div>
      {/* Account: orders and settings, just above the profile (owner, November 18, 2026). */}
      <div className="my-2 border-t" aria-hidden />
      <Link
        href="/orders"
        data-tour="nav-orders"
        onClick={() => freshNavigation("/orders")}
        className={cn(
          "relative mb-1 flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
          ordersActive
            ? "bg-gradient-to-r from-primary/12 to-primary/[0.03] font-semibold text-primary before:absolute before:top-1/2 before:left-0 before:h-5 before:w-1 before:-translate-y-1/2 before:rounded-r-full before:bg-primary"
            : "font-medium text-muted-foreground hover:bg-sidebar-accent hover:text-foreground",
        )}
      >
        <Receipt className="size-5 shrink-0" aria-hidden />
        Orders &amp; payments
      </Link>
      <Link
        href="/settings"
        onClick={() => freshNavigation("/settings")}
        data-tour="nav-settings"
        className={cn(
          "relative mb-1 flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
          active
            ? "bg-gradient-to-r from-primary/12 to-primary/[0.03] font-semibold text-primary before:absolute before:top-1/2 before:left-0 before:h-5 before:w-1 before:-translate-y-1/2 before:rounded-r-full before:bg-primary"
            : "font-medium text-muted-foreground hover:bg-sidebar-accent hover:text-foreground",
        )}
      >
        <Settings className="size-5 shrink-0" aria-hidden />
        Settings
      </Link>
      <div className="flex items-center gap-2.5 rounded-lg px-3 py-2">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-[oklch(0.56_0.2_305)] text-[11px] font-semibold text-primary-foreground shadow-sm">
          {initials(profile.name)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium">{profile.name}</p>
          <p className="truncate text-[11px] text-muted-foreground">
            {profile.email}
          </p>
          {profile.plan && (
            <PlanBadge name={profile.plan.name} accent={profile.plan.accent} className="mt-1" />
          )}
        </div>
        <button
          type="button"
          onClick={signOutToHome}
          aria-label="Log out"
          className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <LogOut className="size-4" aria-hidden />
        </button>
      </div>
      </div>
    </div>
  );
}

/** Account menu — mobile top bar: avatar → Settings / Log out. */
export function AccountMenu() {
  const router = useRouter();
  const profile = useProfile();
  const { open: openSupport } = useContactSupport();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Account menu"
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-[oklch(0.56_0.2_305)] text-[11px] font-semibold text-primary-foreground shadow-sm"
      >
        {initials(profile.name)}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="truncate">
            {profile.name}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => router.push("/orders")}>
          <Receipt className="size-4" aria-hidden />
          Orders &amp; payments
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.push("/settings")}>
          <Settings className="size-4" aria-hidden />
          Settings
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => openSupport()}>
          <LifeBuoy className="size-4" aria-hidden />
          Contact support
        </DropdownMenuItem>
        <DropdownMenuItem onClick={signOutToHome}>
          <LogOut className="size-4" aria-hidden />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Hamburger + slide-in sidebar drawer — mobile only (below md). */
export function MobileNav({ name, promoIds = [] }: { name?: string; promoIds?: string[] }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const unseen = useAtsUnseen(!useLimitedMode());

  // Close on navigation.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Lock body scroll + close on Escape while open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <div className="md:hidden">
      <button
        type="button"
        aria-label={unseen ? `Open menu, ${unseen} new ATS ${unseen === 1 ? "report" : "reports"}` : "Open menu"}
        aria-expanded={open}
        data-tour="menu"
        onClick={() => setOpen(true)}
        className="relative inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <Menu className="size-5" aria-hidden />
        {unseen > 0 && (
          <span aria-hidden className="absolute top-1 right-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground tabular-nums">
            {unseen}
          </span>
        )}
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          // Portalled to <body> so `fixed` isn't trapped by the header's
          // backdrop-filter containing block (which clamped it to the header).
          <div className="fixed inset-0 z-50 md:hidden">
            <button
              type="button"
              aria-label="Close menu"
              tabIndex={-1}
              onClick={() => setOpen(false)}
              className="absolute inset-0 bg-black/40"
            />
            <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85%] flex-col border-r border-sidebar-border bg-sidebar shadow-xl">
              <div className="flex items-center justify-between border-b border-sidebar-border p-4">
                <Logo name={name} />
                <button
                  type="button"
                  aria-label="Close menu"
                  onClick={() => setOpen(false)}
                  className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <X className="size-5" aria-hidden />
                </button>
              </div>
              {/* Close when any link inside is tapped (covers same-route taps too). */}
              <div
                className="flex min-h-0 flex-1 flex-col overflow-y-auto"
                onClick={(e) => {
                  const el = e.target as HTMLElement;
                  if (el.closest("a") || el.closest("[data-closes-nav]"))
                    setOpen(false);
                }}
              >
                <SidebarNav />
                <SidebarFooter promoIds={promoIds} />
              </div>
            </aside>
          </div>,
          document.body,
        )}
    </div>
  );
}

/** Bottom tab bar — mobile only (below md). */
export function BottomNav() {
  const pathname = usePathname();
  const limited = useLimitedMode();
  const area = useNavArea();
  const { open: openSupport } = useContactSupport();
  // Limited mode outside Mock interviews: only the pages that stay open. Mock
  // interviews keeps its own tabs, since it stays open (spec D4).
  if (limited && area === "leads") {
    const tab = "flex min-h-14 flex-col items-center justify-center gap-1 px-0.5 text-[10px] font-medium whitespace-nowrap transition-colors";
    return (
      <nav className="grid shrink-0 grid-cols-4 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
        <Link href="/upgrade" onClick={() => freshNavigation("/upgrade")} className={cn(tab, isActive(pathname, "/upgrade") ? "text-primary" : "text-muted-foreground")}>
          <Sparkles className="size-5 shrink-0" aria-hidden />
          Upgrade Plan
        </Link>
        <Link href={MOCK_INTERVIEWS_HOME} onClick={() => freshNavigation(MOCK_INTERVIEWS_HOME)} className={cn(tab, "text-muted-foreground")}>
          <MessagesSquare className="size-5 shrink-0" aria-hidden />
          Interviews
        </Link>
        <button type="button" onClick={() => openSupport()} className={cn(tab, "text-muted-foreground")}>
          <LifeBuoy className="size-5 shrink-0" aria-hidden />
          Help
        </button>
        <Link href="/settings" onClick={() => freshNavigation("/settings")} className={cn(tab, isActive(pathname, "/settings") ? "text-primary" : "text-muted-foreground")}>
          <Settings className="size-5 shrink-0" aria-hidden />
          Settings
        </Link>
      </nav>
    );
  }
  const tabs = BOTTOM_NAV[area];
  return (
    <nav
      data-tour="bottom-nav"
      className={cn(
        "grid shrink-0 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden",
        tabs.length === 5 ? "grid-cols-5" : "grid-cols-4",
      )}
    >
      {tabs.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            onClick={() => freshNavigation(href)}
            className={cn(
              "flex min-h-14 flex-col items-center justify-center gap-1 px-0.5 text-[10px] font-medium whitespace-nowrap transition-colors",
              active ? "text-primary" : "text-muted-foreground",
            )}
          >
            <Icon className="size-5 shrink-0" aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

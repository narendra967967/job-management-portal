"use client";

// Admin panel shell — grouped collapsible sidebar + top bar. Admin-only; does
// NOT reuse any user-dashboard component so admin styling evolves independently.
// All configuration + the admin's account live on one Settings page, reached from
// the sidebar footer.

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  CalendarClock,
  Mails,
  Newspaper,
  Timer,
  GraduationCap,
  Users,
  BookOpen,
  MailOpen,
  Send,
  Sparkles,
  Tag,
  CreditCard,
  Ticket,
  Megaphone,
  Gift,
  ScrollText,
  Settings,
  LifeBuoy,
  MessageSquareQuote,
  ChevronDown,
  ChartColumn,
  Library,
  LogOut,
  Bot,
  SlidersHorizontal,
  UserRound,
  ListPlus,
  Archive,
  AppWindow,
  CalendarCheck,
  Wallet,
  Package,
  PackageCheck,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { adminSignOut } from "@/lib/auth-admin-client";
import { AdminNotesButton } from "@/components/admin/notes/admin-notes-button";
import { AdminNotesFloating } from "@/components/admin/notes/admin-notes-floating";
import { AdminBackdrop } from "@/components/admin/admin-backdrop";
import { Toaster } from "@/components/admin/ui/toast";
import { FreshPage, freshNavigation } from "@/lib/nav-reset";
import { POPUPS_PREVIEW } from "@/lib/popups/preview";

interface Item {
  href?: string;
  label: string;
  icon: LucideIcon;
  soon?: boolean;
  /** A third level: the item folds out to these pages (e.g. Referrals). */
  children?: Item[];
}

/** An item and its fold-out pages, flattened (for "is this page in the group" and the phone bar). */
const withChildren = (items: Item[]): Item[] => items.flatMap((it) => (it.children ? it.children : [it]));
interface Group {
  label: string;
  items: Item[];
}

const SETTINGS_HREF = "/jmp-admin/settings";

// Content admins maintain and the app reuses: guides and email wording. In the
// bottom section, above Settings (owner, December 10, 2026).
const MASTERS: Item = {
  label: "Masters",
  icon: Library,
  children: [
    { href: "/jmp-admin/guides", label: "How-to guides", icon: GraduationCap },
    { href: "/jmp-admin/career-advice", label: "Career advice", icon: Newspaper },
    { href: "/jmp-admin/email-templates", label: "Email templates", icon: Mails },
  ],
};

interface Admin {
  name: string;
  email: string;
}

// Dashboard stands on its own at the top; everything else sits in a group.
// Group order (owner, December 10, 2026): Mock interviews, Customers, Sales,
// Engagement, then Monitoring; Masters sits in the bottom section above Settings.
// Labels are sentence case, like the user-side menu.
const DASHBOARD: Item = { href: "/jmp-admin/dashboard", label: "Dashboard", icon: LayoutDashboard };

const GROUPS: Group[] = [
  {
    // The Interview Preparation module (docs/interview-prep). R1.3: the AI pages
    // run on sample data, so production shows them as "soon" until R1.4.
    label: "Mock interviews",
    items: [
      { href: "/jmp-admin/mock-interviews/ai", label: "AI interview sessions", icon: Bot },
      { href: "/jmp-admin/mock-interviews/archives", label: "Interview archives", icon: Archive },
      { href: "/jmp-admin/mock-interviews/packages", label: "AI interview packages", icon: Package },
      { href: "/jmp-admin/mock-interviews/settings", label: "Interview settings", icon: SlidersHorizontal },
      { href: "/jmp-admin/mock-interviews/waitlist", label: "Expert waitlist", icon: ListPlus },
      { label: "Expert interviewers", icon: UserRound, soon: true },
      { label: "Expert bookings", icon: CalendarCheck, soon: true },
      { label: "Expert payouts", icon: Wallet, soon: true },
    ],
  },
  {
    label: "Customers",
    items: [
      { href: "/jmp-admin/users", label: "Users", icon: Users },
      { href: "/jmp-admin/tickets", label: "Support tickets", icon: LifeBuoy },
      { href: "/jmp-admin/other-answers", label: "“Other” answers", icon: MessageSquareQuote },
    ],
  },
  {
    // Selling and the money it brings in.
    label: "Sales",
    // Most used first: daily money, then follow-up, then setup pages (owner, December 9, 2026).
    items: [
      { href: "/jmp-admin/orders", label: "Orders & payments", icon: CreditCard },
      { href: "/jmp-admin/renewals", label: "Plan renewals", icon: CalendarClock },
      { href: "/jmp-admin/package-purchases", label: "AI interview package sales", icon: PackageCheck },
      { href: "/jmp-admin/plans", label: "Plans & pricing", icon: Tag },
      { href: "/jmp-admin/coupons", label: "Coupons & discounts", icon: Ticket },
    ],
  },
  {
    // Reaching people: notices to users, and partners who promote us (owner, December 10, 2026).
    label: "Engagement",
    items: [
      { href: "/jmp-admin/broadcasts", label: "Broadcasts", icon: Megaphone },
      // Nothing opens on the site until step 4 (docs/popups/plan.md), so it's here only on a developer's machine.
      { href: "/jmp-admin/popups", label: "Popups", icon: AppWindow, soon: !POPUPS_PREVIEW },
      {
        label: "Referrals",
        icon: Gift,
        // Each part of referrals is its own page (owner, December 10, 2026).
        children: [
          { href: "/jmp-admin/referrals/partners", label: "Partners", icon: Users },
          { href: "/jmp-admin/referrals/codes", label: "Codes", icon: Ticket },
          { href: "/jmp-admin/referrals/payouts", label: "Payouts", icon: Wallet },
          { href: "/jmp-admin/referrals/analytics", label: "Analytics", icon: ChartColumn },
        ],
      },
    ],
  },
  {
    // Watching the system run.
    label: "Monitoring",
    items: [
      { href: "/jmp-admin/inbound-log", label: "Forwarded email log", icon: MailOpen },
      { href: "/jmp-admin/sent-emails", label: "Sent emails", icon: Send },
      { href: "/jmp-admin/ai-usage", label: "AI usage", icon: Sparkles },
      { label: "Scheduled jobs", icon: Timer, soon: true },
      { label: "Activity log", icon: ScrollText, soon: true },
    ],
  },
];

const TITLES: Record<string, string> = {
  "/jmp-admin/dashboard": "Dashboard",
  "/jmp-admin/users": "Users",
  "/jmp-admin/tickets": "Support tickets",
  "/jmp-admin/other-answers": "“Other” answers",
  "/jmp-admin/plans": "Plans & pricing",
  "/jmp-admin/orders": "Orders & payments",
  "/jmp-admin/renewals": "Plan renewals",
  "/jmp-admin/guides": "How-to guides",
  "/jmp-admin/inbound-log": "Forwarded email log",
  "/jmp-admin/sent-emails": "Sent emails",
  "/jmp-admin/ai-usage": "AI usage",
  "/jmp-admin/guides/new": "New guide",
  "/jmp-admin/career-advice": "Career advice",
  "/jmp-admin/career-advice/new": "New article",
  "/jmp-admin/settings": "Settings",
  "/jmp-admin/knowledge-base": "Knowledge base",
  "/jmp-admin/broadcasts": "Broadcasts",
  "/jmp-admin/broadcasts/new": "New broadcast",
  "/jmp-admin/popups": "Popups",
  "/jmp-admin/popups/new": "New popup",
  "/jmp-admin/email-templates": "Email templates",
  "/jmp-admin/mock-interviews/ai": "AI interview sessions",
  "/jmp-admin/mock-interviews/settings": "Interview settings",
  "/jmp-admin/mock-interviews/packages": "AI interview packages",
  "/jmp-admin/mock-interviews/waitlist": "Expert waitlist",
  "/jmp-admin/mock-interviews/archives": "Interview archives",
  "/jmp-admin/package-purchases": "AI interview package sales",
  "/jmp-admin/coupons": "Coupons & discounts",
  "/jmp-admin/referrals/partners": "Referral partners",
  "/jmp-admin/referrals/codes": "Referral codes",
  "/jmp-admin/referrals/payouts": "Referral payouts",
  "/jmp-admin/referrals/analytics": "Referral analytics",
};

const KB_HREF = "/jmp-admin/knowledge-base";

function isActive(pathname: string, href?: string) {
  if (!href) return false;
  return pathname === href || pathname.startsWith(href + "/");
}

function Brand() {
  return (
    <div className="flex items-center gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/api/branding/logo" alt="Logo" width={32} height={32} className="size-8 shrink-0 rounded-full object-cover" />
      <div className="leading-tight">
        <p className="text-sm font-semibold text-white">Jobtiva Admin</p>
        <p className="text-[10px] text-slate-400">Control panel</p>
      </div>
    </div>
  );
}

/** An item that folds out to its own pages (third level). Open while one of them is showing, or when tapped. */
function FoldRow({ item, pathname }: { item: Item; pathname: string }) {
  const Icon = item.icon;
  const inside = (item.children ?? []).some((c) => isActive(pathname, c.href));
  const [open, setOpen] = useState(inside);
  useEffect(() => {
    if (inside) setOpen(true);
  }, [inside]);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={cn(
          "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
          inside ? "text-white" : "text-slate-300 hover:bg-slate-800/60 hover:text-white",
        )}
      >
        <Icon className="size-4 shrink-0" aria-hidden />
        {item.label}
        <ChevronDown className={cn("ml-auto size-3.5 transition-transform", !open && "-rotate-90")} aria-hidden />
      </button>
      {open && (
        <div className="mt-0.5 ml-5 space-y-0.5 border-l border-slate-800 pl-2">
          {item.children!.map((c) => (
            <ItemRow key={c.label} item={c} pathname={pathname} />
          ))}
        </div>
      )}
    </div>
  );
}

function ItemRow({ item, pathname }: { item: Item; pathname: string }) {
  const Icon = item.icon;
  if (item.children) return <FoldRow item={item} pathname={pathname} />;
  if (item.soon || !item.href) {
    return (
      <span className="flex cursor-default items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-500">
        <Icon className="size-4 shrink-0" aria-hidden />
        {item.label}
        <span className="ml-auto rounded-full bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-400">soon</span>
      </span>
    );
  }
  const active = isActive(pathname, item.href);
  return (
    <Link
      href={item.href}
      onClick={() => freshNavigation(item.href!)}
      className={cn(
        "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
        active ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800/60 hover:text-white",
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      {item.label}
    </Link>
  );
}

function NavGroup({
  group,
  pathname,
  open,
  onToggle,
}: {
  group: Group;
  pathname: string;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-[10px] font-semibold tracking-wide text-slate-500 uppercase transition-colors hover:text-slate-300"
      >
        <span>{group.label}</span>
        <ChevronDown className={cn("size-3.5 transition-transform", !open && "-rotate-90")} aria-hidden />
      </button>
      {open && (
        <div className="mt-0.5 space-y-0.5">
          {group.items.map((it) => (
            <ItemRow key={it.label} item={it} pathname={pathname} />
          ))}
        </div>
      )}
    </div>
  );
}

function UserFooter({ pathname, admin, onLogout }: { pathname: string; admin: Admin; onLogout: () => void }) {
  const settingsActive = isActive(pathname, SETTINGS_HREF);
  const kbActive = isActive(pathname, KB_HREF);
  return (
    <div className="mt-4 space-y-1 border-t border-slate-800 pt-3">
      <Link
        href={KB_HREF}
        onClick={() => freshNavigation(KB_HREF)}
        className={cn(
          "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
          kbActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800/60 hover:text-white",
        )}
      >
        <BookOpen className="size-4 shrink-0" aria-hidden />
        Knowledge base
      </Link>
      <ItemRow item={MASTERS} pathname={pathname} />
      <Link
        href={SETTINGS_HREF}
        onClick={() => freshNavigation(SETTINGS_HREF)}
        className={cn(
          "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
          settingsActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800/60 hover:text-white",
        )}
      >
        <Settings className="size-4 shrink-0" aria-hidden />
        Settings
      </Link>
      <div className="flex items-center gap-2 rounded-lg px-2 py-2">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
          {(admin.name || "A").charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-xs font-medium text-white">{admin.name}</p>
          <p className="truncate text-[10px] text-slate-400">{admin.email}</p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          aria-label="Log out"
          className="shrink-0 rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
        >
          <LogOut className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}

export function AdminShell({
  children,
  admin = { name: "Admin", email: "" },
}: {
  children: React.ReactNode;
  admin?: Admin;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const title =
    TITLES[pathname] ??
    (pathname.startsWith("/jmp-admin/guides/")
      ? "Edit guide"
      : pathname.startsWith("/jmp-admin/career-advice/")
      ? "Edit article"
      : pathname.startsWith(KB_HREF)
        ? "Knowledge base"
        : pathname.startsWith("/jmp-admin/referrals/partners/")
          ? "Referral partner"
          : pathname.startsWith("/jmp-admin/mock-interviews/ai/")
          ? "AI interview"
          : pathname.startsWith("/jmp-admin/mock-interviews/packages/")
          ? "AI interview package"
        : pathname.startsWith("/jmp-admin/broadcasts/")
          ? "Broadcast"
          : pathname.startsWith("/jmp-admin/popups/")
            ? "Popup"
          : pathname.startsWith("/jmp-admin/email-templates/")
            ? "Email template"
            : "Admin");

  // Accordion: one group open at a time. The group holding the active page opens
  // on load and whenever navigation moves into it; opening another closes the rest.
  const activeGroup = GROUPS.find((g) => withChildren(g.items).some((it) => isActive(pathname, it.href)))?.label ?? null;
  const [openGroup, setOpenGroup] = useState<string | null>(activeGroup);
  useEffect(() => {
    setOpenGroup(activeGroup);
  }, [activeGroup]);
  const mobileLinks: Item[] = [
    DASHBOARD,
    // Fold-out pages are named with their parent in the one-row phone bar ("Referrals: Codes").
    ...GROUPS.flatMap((g) => g.items.flatMap((it) => (it.children ? it.children.map((c) => ({ ...c, label: `${it.label}: ${c.label}` })) : [it]))).filter((i) => i.href && !i.soon),
    { href: KB_HREF, label: "Knowledge base", icon: BookOpen },
    ...MASTERS.children!,
    { href: SETTINGS_HREF, label: "Settings", icon: Settings },
  ];

  async function logout() {
    try {
      await adminSignOut();
    } finally {
      router.push("/jmp-admin/login");
    }
  }

  return (
    // --notes-dock: the docked notepad's width, so the page makes room for it.
    <div className="admin-glass relative isolate flex h-dvh flex-col overflow-hidden pr-[var(--notes-dock,0px)] md:flex-row">
      <AdminBackdrop />
      {/* Desktop sidebar — dark glass; scrolls on its own only if it overflows. */}
      <aside className="hidden w-60 shrink-0 flex-col justify-between overflow-y-auto border-r border-white/10 bg-slate-900/88 p-4 backdrop-blur-xl md:flex">
        <div className="flex flex-col gap-5">
          <Brand />
          <div className="flex flex-col gap-3">
            <ItemRow item={DASHBOARD} pathname={pathname} />
            {GROUPS.map((g) => (
              <NavGroup
                key={g.label}
                group={g}
                pathname={pathname}
                open={openGroup === g.label}
                onToggle={() => setOpenGroup((cur) => (cur === g.label ? null : g.label))}
              />
            ))}
          </div>
        </div>
        <UserFooter pathname={pathname} admin={admin} onLogout={logout} />
      </aside>

      {/* Mobile top bar + nav row */}
      <div className="flex shrink-0 items-center justify-between bg-slate-900/90 px-4 py-3 backdrop-blur-xl md:hidden">
        <Brand />
        <button
          type="button"
          onClick={logout}
          aria-label="Log out"
          className="flex size-9 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          <LogOut className="size-4" aria-hidden />
        </button>
      </div>
      <div className="flex shrink-0 gap-1 overflow-x-auto bg-slate-900/90 px-3 pb-3 backdrop-blur-xl md:hidden">
        {mobileLinks.map((it) => {
          const Icon = it.icon;
          const active = isActive(pathname, it.href);
          return (
            <Link
              key={it.href}
              href={it.href!}
              onClick={() => freshNavigation(it.href!)}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium",
                active ? "bg-slate-800 text-white" : "text-slate-300",
              )}
            >
              <Icon className="size-3.5" aria-hidden />
              {it.label}
            </Link>
          );
        })}
      </div>

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex shrink-0 items-center gap-3 border-b border-white/70 bg-white/55 px-4 py-3 backdrop-blur-md md:px-6">
          <h1 className="text-base font-semibold md:text-lg">{title}</h1>
          <AdminNotesButton />
        </header>
        <main className="flex-1 overflow-y-auto p-4 md:p-6">
          <FreshPage>{children}</FreshPage>
        </main>
      </div>
      <AdminNotesFloating />
      <Toaster />
    </div>
  );
}

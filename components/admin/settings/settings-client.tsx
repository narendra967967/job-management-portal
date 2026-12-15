"use client";

// Admin Settings (client) — tabbed sections, each loaded from the DB (initial) and
// saved via Server Actions. Secrets show a "configured" state and are only sent
// when the admin types a new value.

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  User,
  Lock,
  Cog,
  CreditCard,
  Wallet,
  Handshake,
  TicketPercent,
  Mail,
  Sparkles,
  Coins,
  Clock,
  ScanSearch,
  ShieldCheck,
  Archive,
  Eye,
  EyeOff,
  Send,
  ChevronDown,
  Upload,
  Image as ImageIcon,
  Inbox,
  type LucideIcon,
  GitCompare,
} from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Label } from "@/components/admin/ui/label";
import { PasswordField, isPasswordValid } from "@/components/admin/ui/password-field";
import { setPasswordPolicy } from "@/lib/admin/password-policy";
import type { AdminSettings } from "@/lib/admin/settings-data";
import {
  updateAdminProfileAction,
  updateAdminPasswordAction,
  updateGeneralAction,
  updateSecurityAction,
  updateCronAction,
  updateBillingAction,
  updateInvoiceTermsAction,
  updateAiAction,
  updateEmailAction,
  sendTestEmailAction,
  uploadBrandingAction,
  removeBrandingAction,
} from "@/actions/admin-settings";
import { cn } from "@/lib/utils";
import { LEAD_STATUSES, LEAD_STATUS_LABELS } from "@/lib/types";
import { Field, SaveRow, SubHead, Toggle, selectCls } from "@/components/admin/settings/form-bits";
import { EmailIntakeCard } from "@/components/admin/settings/email-intake-card";
import { RetentionCard } from "@/components/admin/settings/retention-card";
import { AiPricesCard } from "@/components/admin/settings/ai-prices-card";
import { AiAreaCard } from "@/components/admin/settings/central-ai/ai-area-card";
import { AiActionLimitsCard } from "@/components/admin/settings/ai-action-limits-card";
import { PromptCompare } from "@/components/admin/settings/prompt-compare";
import type { CompareKind } from "@/lib/prompt-compare-model";
import { CaptchaCard } from "@/components/admin/settings/captcha-card";
import { ReferralsCard } from "@/components/admin/settings/referrals-card";
import { AtsCard } from "@/components/admin/settings/ats-card";
import { CouponsCard } from "@/components/admin/settings/coupons-card";
import { PaymentsCard } from "@/components/admin/settings/payments-card";
import { EmailDeliverySection } from "@/components/admin/settings/email-delivery-card";
import { Badge } from "@/components/admin/ui/badge";
import { billingMissing, isValidGstin, isValidPan, isValidSac } from "@/lib/billing-model";
import { InvoiceTermsEditor } from "@/components/admin/settings/invoice-terms-editor";
import { INDIA_STATES } from "@/lib/india-states";
import { DEFAULT_AI_INTERVIEW_TERMS, DEFAULT_INVOICE_TERMS, DEFAULT_PACKAGE_TERMS, INVOICE_PREFIX_MAX, financialYear, formatInvoiceNumber, invoicePrefixError } from "@/lib/invoices/model";

interface SettingsSection {
  id: string;
  label: string;
  icon: LucideIcon;
  render: (i: AdminSettings) => React.ReactNode;
}

const SECTION = {
  profile: { id: "profile", label: "Profile", icon: User, render: (i: AdminSettings) => <ProfileCard initial={i.profile} /> },
  password: { id: "password", label: "Password", icon: Lock, render: () => <PasswordCard /> },
  general: { id: "general", label: "General", icon: Cog, render: (i: AdminSettings) => <GeneralCard initial={i.general} branding={i.branding} /> },
  billing: { id: "billing", label: "Billing", icon: CreditCard, render: (i: AdminSettings) => <BillingCard initial={i.billing} /> },
  payments: {
    id: "payments",
    label: "Payments",
    icon: Wallet,
    render: (i: AdminSettings) => <PaymentsCard gateways={i.gateways} billingMissing={billingMissing({ ...i.billing, taxRate: i.billing.taxRate })} />,
  },
  email: {
    id: "email",
    label: "Email delivery",
    icon: Mail,
    render: (i: AdminSettings) => (
      <EmailDeliverySection smtp={i.smtp} delivery={i.delivery}>
        <EmailCard initial={i.smtp} />
      </EmailDeliverySection>
    ),
  },
  intake: { id: "intake", label: "Email intake", icon: Inbox, render: (i: AdminSettings) => <EmailIntakeCard initial={i.intake} /> },
  ai: {
    id: "ai",
    label: "AI",
    icon: Sparkles,
    // Central AI (docs/central-ai/spec.md): both areas' keys, then the default prompts.
    render: (i: AdminSettings) => (
      <div className="space-y-4">
        <AiAreaCard area="app" initial={i.aiAreas.app} />
        <AiAreaCard area="interviews" initial={i.aiAreas.interviews} />
        <AiActionLimitsCard initial={i.aiActionLimits} />
        <AiPromptsCard initial={i.ai} />
      </div>
    ),
  },
  aiPrices: { id: "ai-prices", label: "AI model prices", icon: Coins, render: (i: AdminSettings) => <AiPricesCard initial={i.aiPrices} /> },
  cron: { id: "cron", label: "Cron & schedule", icon: Clock, render: (i: AdminSettings) => <CronCard initial={i.cron} gmailEnabled={i.intake.config.gmailOAuthEnabled} /> },
  security: { id: "security", label: "Security", icon: ShieldCheck, render: (i: AdminSettings) => (
    <div className="space-y-4">
      <SecurityCard initial={i.security} />
      <CaptchaCard initial={i.captcha} />
    </div>
  ) },
  retention: { id: "retention", label: "Data retention", icon: Archive, render: (i: AdminSettings) => <RetentionCard initial={i.retention} /> },
  // The influencer master settings (docs/referrals/spec.md F30).
  referrals: { id: "referrals", label: "Referrals", icon: Handshake, render: () => <ReferralsCard /> },
  ats: { id: "ats", label: "ATS reports", icon: ScanSearch, render: () => <AtsCard /> },
  // Master values over every code (docs/settings-coupons-referrals.md).
  coupons: { id: "coupons", label: "Coupons & discounts", icon: TicketPercent, render: () => <CouponsCard /> },
} satisfies Record<string, SettingsSection>;

const GROUPS: { label: string; items: SettingsSection[] }[] = [
  { label: "Account", items: [SECTION.profile, SECTION.password] },
  { label: "Application", items: [SECTION.general, SECTION.billing, SECTION.payments, SECTION.coupons, SECTION.referrals, SECTION.email, SECTION.intake, SECTION.ai, SECTION.aiPrices, SECTION.ats, SECTION.cron, SECTION.security, SECTION.retention] },
];
const SECTIONS: SettingsSection[] = GROUPS.flatMap((g) => g.items);

function TabButton({ section, active, onSelect }: { section: SettingsSection; active: boolean; onSelect: (id: string) => void }) {
  const Icon = section.icon;
  return (
    <button
      type="button"
      onClick={() => onSelect(section.id)}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm whitespace-nowrap transition-colors lg:w-full",
        active
          ? "bg-primary/10 font-semibold text-primary shadow-sm ring-1 ring-primary/10"
          : "font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <Icon className={cn("size-4 shrink-0", active ? "text-primary" : "text-muted-foreground/70")} />
      {section.label}
    </button>
  );
}

export function SettingsClient({ initial }: { initial: AdminSettings }) {
  // Keep the open section in the URL (?section=) so a reload stays put. Read it
  // from searchParams (SSR-consistent — no flash) and update it in place via
  // history so switching tabs doesn't re-hit the server.
  const searchParams = useSearchParams();
  const fromUrl = searchParams.get("section");
  const initialActive = SECTIONS.some((s) => s.id === fromUrl) ? (fromUrl as string) : SECTIONS[0].id;
  const [active, setActive] = useState(initialActive);
  const current = SECTIONS.find((s) => s.id === active) ?? SECTIONS[0];

  function selectSection(id: string) {
    setActive(id);
    const url = new URL(window.location.href);
    url.searchParams.set("section", id);
    window.history.replaceState(null, "", url.toString());
  }

  // Hydrate the client password-policy store from the saved Security config so
  // every PasswordField (here, add user, reset) reflects the real policy.
  useEffect(() => {
    setPasswordPolicy({
      minLength: initial.security.pwMinLength,
      requireUpper: initial.security.pwRequireUpper,
      requireLower: initial.security.pwRequireLower,
      requireNumber: initial.security.pwRequireNumber,
      requireSpecial: initial.security.pwRequireSpecial,
    });
  }, [initial.security]);

  return (
    <div className="mx-auto max-w-5xl">
      <div className="lg:flex lg:gap-6">
        <nav aria-label="Settings sections" className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 lg:hidden">
          {SECTIONS.map((s) => (
            <TabButton key={s.id} section={s} active={s.id === active} onSelect={selectSection} />
          ))}
        </nav>
        <nav aria-label="Settings sections" className="hidden lg:block lg:w-56 lg:shrink-0 lg:space-y-5">
          {GROUPS.map((g) => (
            <div key={g.label} className="space-y-1">
              <p className="px-3 text-[11px] font-semibold tracking-wider text-muted-foreground/60 uppercase">{g.label}</p>
              {g.items.map((s) => (
                <TabButton key={s.id} section={s} active={s.id === active} onSelect={selectSection} />
              ))}
            </div>
          ))}
        </nav>
        <div className="mt-4 min-w-0 flex-1 lg:mt-0">{current.render(initial)}</div>
      </div>
    </div>
  );
}

/* ---------------- shared ---------------- */

const textareaCls =
  "min-h-20 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

// Keep in sync with actions/admin-settings.ts (server enforces the same limit).
const BRANDING_MAX_BYTES = 512 * 1024;

type SaveResult = { ok: boolean; error?: string };

function useSaver() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  async function save(fn: () => Promise<SaveResult>) {
    setBusy(true);
    setError("");
    const res = await fn();
    setBusy(false);
    if (res.ok) {
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
      router.refresh();
    } else {
      setError(res.error ?? "Couldn't save.");
    }
  }
  return { busy, saved, error, setError, save };
}


const TIMEZONES = ["Asia/Kolkata", "UTC", "America/New_York", "America/Los_Angeles", "Europe/London", "Asia/Dubai", "Asia/Singapore"];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const PURGE_STATUS_OPTIONS = LEAD_STATUSES.map((s) => ({ value: s, label: LEAD_STATUS_LABELS[s] }));

function MultiSelect({ options, selected, onChange, placeholder = "Select…" }: { options: { value: string; label: string }[]; selected: string[]; onChange: (next: string[]) => void; placeholder?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);
  const label = selected.length ? options.filter((o) => selected.includes(o.value)).map((o) => o.label).join(", ") : placeholder;
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} className={cn(selectCls, "flex items-center justify-between gap-2 text-left")}>
        <span className={cn("truncate", !selected.length && "text-muted-foreground")}>{label}</span>
        <ChevronDown className="size-4 shrink-0 opacity-60" aria-hidden />
      </button>
      {open && (
        <div className="absolute z-20 mt-1 w-full rounded-lg border border-border bg-popover p-1 shadow-lg">
          {options.map((o) => (
            <label key={o.value} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
              <input type="checkbox" checked={selected.includes(o.value)} onChange={() => onChange(selected.includes(o.value) ? selected.filter((x) => x !== o.value) : [...selected, o.value])} className="size-4 cursor-pointer rounded border-input accent-primary" />
              {o.label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- Account: Profile ---------------- */

function ProfileCard({ initial }: { initial: AdminSettings["profile"] }) {
  const [name, setName] = useState(initial.name);
  const [mobile, setMobile] = useState(initial.mobile);
  const sv = useSaver();
  return (
    <section className="rounded-2xl border bg-card p-4 md:p-5">
      <h2 className="text-sm font-medium">Profile</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Email (sign-in)">
          <Input value={initial.email} disabled title="Your login email can't be changed here" />
        </Field>
        <Field label="Contact number" hint="Optional. Used to reach you.">
          <Input
            type="tel"
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
            placeholder="e.g. +91 98765 43210"
            autoComplete="tel"
          />
        </Field>
      </div>
      <SaveRow busy={sv.busy} saved={sv.saved} error={sv.error} onSave={() => sv.save(() => updateAdminProfileAction({ name, mobile }))} />
    </section>
  );
}

/* ---------------- Account: Password ---------------- */

function PasswordCard() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const mismatch = confirmPw.length > 0 && next !== confirmPw;

  async function changePw() {
    if (!current) return setError("Enter your current password.");
    if (!isPasswordValid(next)) return setError("New password doesn't meet all the requirements below.");
    if (next !== confirmPw) return setError("New passwords don't match.");
    setError("");
    setBusy(true);
    const res = await updateAdminPasswordAction({ currentPassword: current, newPassword: next });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setCurrent("");
    setNext("");
    setConfirmPw("");
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <section className="rounded-2xl border bg-card p-4 md:p-5">
      <h2 className="text-sm font-medium">Password</h2>
      <div className="mt-4 space-y-3">
        <Field label="Current password">
          <Input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
        </Field>
        <Field label="New password">
          <PasswordField value={next} onChange={setNext} placeholder="Create a strong password" />
        </Field>
        <Field label="Confirm new password">
          <Input type="password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} autoComplete="new-password" className={cn(mismatch && "border-destructive")} />
        </Field>
        {error && <p className="text-xs text-destructive">{error}</p>}
        <div className="flex items-center gap-3">
          <Button onClick={changePw} disabled={busy}>{busy ? "Updating…" : "Change password"}</Button>
          {saved && <span className="text-xs text-status-applied-foreground">Password updated</span>}
        </div>
      </div>
    </section>
  );
}

/* ---------------- Application: General ---------------- */

function GeneralCard({ initial, branding }: { initial: AdminSettings["general"]; branding: AdminSettings["branding"] }) {
  const [appName, setAppName] = useState(initial.appName);
  const [tagline, setTagline] = useState(initial.tagline);
  const [showTagline, setShowTagline] = useState(initial.showTagline);
  const [supportEmail, setSupportEmail] = useState(initial.supportEmail);
  const [allowSignup, setAllowSignup] = useState(initial.allowSignup);
  const [maintenance, setMaintenance] = useState(initial.maintenance);
  const sv = useSaver();
  return (
    <section className="rounded-2xl border bg-card p-4 md:p-5">
      <h2 className="text-sm font-medium">General</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="App name" hint="Shown in the browser tab, the app, and emails">
          <Input value={appName} onChange={(e) => setAppName(e.target.value)} />
        </Field>
        <Field label="Support email" hint="Where user queries are directed">
          <Input type="email" value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} placeholder="support@example.com" />
        </Field>
        <Field label="Tagline" hint="A short line shown under your app name on the sign-in screen and browser tab" className="sm:col-span-2">
          <Input value={tagline} onChange={(e) => setTagline(e.target.value)} maxLength={160} placeholder="e.g. Your job search, organized end to end." />
        </Field>
      </div>
      <div className="mt-4 space-y-3">
        <Toggle checked={showTagline} onChange={setShowTagline} label="Show tagline" hint="Display the tagline on the sign-in screen and in the browser tab" />
        <Toggle checked={allowSignup} onChange={setAllowSignup} label="Allow self sign-up" hint="Off = new users are added by an admin only" />
        <Toggle checked={maintenance} onChange={setMaintenance} label="Maintenance mode" hint="Temporarily blocks user access to the app" />
      </div>
      <SaveRow busy={sv.busy} saved={sv.saved} error={sv.error} onSave={() => sv.save(() => updateGeneralAction({ appName, tagline, showTagline, supportEmail, allowSignup, maintenance }))} />

      <SubHead>Branding</SubHead>
      <div className="grid gap-3 sm:grid-cols-2">
        <BrandingAsset
          kind="logo"
          label="Logo"
          hint="PNG, JPG, or WebP · under 512 KB"
          accept="image/png,image/jpeg,image/webp"
          alwaysPreview
          version={branding.logoVersion}
          hasAsset={branding.hasLogo}
        />
        <BrandingAsset
          kind="favicon"
          label="Favicon"
          hint="PNG or ICO · square, under 512 KB"
          accept="image/png,image/x-icon,.ico"
          version={branding.faviconVersion}
          hasAsset={branding.hasFavicon}
        />
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">Favicon changes can take a moment to show in the browser tab.</p>
    </section>
  );
}

function BrandingAsset({
  kind,
  label,
  hint,
  accept,
  version,
  hasAsset,
  alwaysPreview = false,
}: {
  kind: "logo" | "favicon";
  label: string;
  hint: string;
  accept: string;
  version: number;
  hasAsset: boolean;
  alwaysPreview?: boolean;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const showPreview = alwaysPreview || hasAsset;
  const src = `/api/branding/${kind}?v=${version}`;

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file
    if (!file) return;

    // Validate on the client first — mirrors the server rules, and (critically)
    // stops oversized files before they hit Next's Server Action body limit,
    // which would otherwise throw a raw "Body exceeded 1 MB limit" error.
    const ext = (file.name.split(".").pop() ?? "").toLowerCase();
    const okExt = kind === "logo" ? ["png", "jpg", "jpeg", "webp"] : ["png", "ico"];
    if (!okExt.includes(ext)) {
      setError(kind === "logo" ? "Upload a PNG, JPG, or WebP image." : "Upload a PNG or ICO file.");
      return;
    }
    if (file.size > BRANDING_MAX_BYTES) {
      setError(`File must be under 512 KB; this one is ${(file.size / 1024).toFixed(0)} KB.`);
      return;
    }

    setBusy(true);
    setError("");
    setMsg("");
    try {
      const fd = new FormData();
      fd.set("kind", kind);
      fd.set("file", file);
      const res = await uploadBrandingAction(fd);
      if (res.ok) {
        setMsg("Updated");
        setTimeout(() => setMsg(""), 1800);
        router.refresh();
      } else {
        setError(res.error);
      }
    } catch {
      setError("Upload failed. Try a smaller file.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError("");
    setMsg("");
    const res = await removeBrandingAction(kind);
    setBusy(false);
    if (res.ok) {
      setMsg("Removed");
      setTimeout(() => setMsg(""), 1800);
      router.refresh();
    } else {
      setError(res.error);
    }
  }

  return (
    <div className="rounded-xl border p-3">
      <div className="flex items-center gap-3">
        <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted/30">
          {showPreview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={label} className="size-full object-contain" />
          ) : (
            <ImageIcon className="size-5 text-muted-foreground" aria-hidden />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{label}</p>
          <p className="text-[11px] text-muted-foreground">{hint}</p>
        </div>
      </div>
      <input ref={inputRef} type="file" accept={accept} onChange={onFile} className="hidden" />
      <div className="mt-3 flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
          <Upload /> {hasAsset ? "Replace" : "Upload"}
        </Button>
        {hasAsset && (
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={remove}>
            Remove
          </Button>
        )}
        {busy && <span className="text-xs text-muted-foreground">Working…</span>}
        {msg && !busy && <span className="text-xs text-status-applied-foreground">{msg}</span>}
      </div>
      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
    </div>
  );
}

/* ---------------- Application: Billing ---------------- */

function BillingCard({ initial }: { initial: AdminSettings["billing"] }) {
  // The payment gateway itself is set in Settings → Payments.
  const { currency } = initial;
  const [gstRegistered, setGstRegistered] = useState<boolean | null>(initial.gstRegistered);
  const [companyName, setCompanyName] = useState(initial.companyName);
  const [companyAddress, setCompanyAddress] = useState(initial.companyAddress);
  const [pan, setPan] = useState(initial.pan);
  const [gstin, setGstin] = useState(initial.gstin);
  const [sacCode, setSacCode] = useState(initial.sacCode);
  const [taxRate, setTaxRate] = useState(String(initial.taxRate));
  const [pricesIncludeTax, setPricesIncludeTax] = useState(initial.pricesIncludeTax);
  const [invoicePrefix, setInvoicePrefix] = useState(initial.invoicePrefix);
  // Invoices (docs/invoices/spec.md): the business state and the terms printed
  // under each kind of sale's invoices.
  const [businessState, setBusinessState] = useState(initial.businessState);
  const [planTerms, setPlanTerms] = useState<string[]>(initial.invoiceTerms?.plan ?? DEFAULT_INVOICE_TERMS);
  const [interviewTerms, setInterviewTerms] = useState<string[]>(initial.invoiceTerms?.ai_interview ?? DEFAULT_AI_INTERVIEW_TERMS);
  // What's saved, so each list knows whether it has changes to update.
  const [savedPlanTerms, setSavedPlanTerms] = useState(planTerms);
  const [savedInterviewTerms, setSavedInterviewTerms] = useState(interviewTerms);
  const [packageTerms, setPackageTerms] = useState<string[]>(initial.invoiceTerms?.package ?? DEFAULT_PACKAGE_TERMS);
  const [savedPackageTerms, setSavedPackageTerms] = useState(packageTerms);
  const prefixError = invoicePrefixError(invoicePrefix);

  const sv = useSaver();

  const profile = {
    gstRegistered,
    companyName,
    companyAddress,
    pan,
    gstin,
    sacCode,
    taxRate: Number(taxRate),
    pricesIncludeTax,
    invoicePrefix,
    businessState,
    invoiceTerms: { plan: planTerms, ai_interview: interviewTerms, package: packageTerms },
  };
  const missing = billingMissing(profile);
  const ready = missing.length === 0;
  // Inline format checks (only once something is typed).
  const panError = pan.trim() && !isValidPan(pan) ? "5 letters, 4 digits, 1 letter (e.g. ABCDE1234F)." : "";
  const gstinError = gstin.trim() && !isValidGstin(gstin) ? "Not a valid GSTIN. Check all 15 characters." : "";
  const sacError = sacCode.trim() && !isValidSac(sacCode) ? "Six digits starting with 99." : "";

  const choice = (value: boolean, label: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={gstRegistered === value}
      onClick={() => setGstRegistered(value)}
      className={cn(
        "min-h-10 rounded-lg px-4 text-sm font-medium transition-colors",
        gstRegistered === value ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </button>
  );

  return (
    <section className="rounded-2xl border bg-card p-4 md:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-medium">Billing</h2>
        <Badge variant={ready ? "success" : "warning"}>{ready ? "Ready" : "Incomplete"}</Badge>
      </div>
      {!ready && (
        <p className="mt-2 rounded-lg bg-status-shortlisted/50 px-3 py-2 text-xs text-status-shortlisted-foreground">
          Online payment stays off until this is complete. Users request plans through support meanwhile. Still
          needed: {missing.join(", ")}.
        </p>
      )}

      <SubHead>GST registered</SubHead>
      <div role="radiogroup" aria-label="GST registered" className="inline-flex rounded-xl bg-muted/70 p-1">
        {choice(true, "Yes")}
        {choice(false, "No")}
      </div>

      {gstRegistered !== null && (
        <>
          <SubHead>Business</SubHead>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Business name" hint="As registered; shown on invoices">
                <Input value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
              </Field>
              <Field
                label="Invoice number prefix"
                hint={prefixError ? undefined : `Next invoice: ${formatInvoiceNumber(invoicePrefix, financialYear(new Date()), 1)} (restarts every April 1)`}
              >
                <Input
                  value={invoicePrefix}
                  onChange={(e) => setInvoicePrefix(e.target.value.toUpperCase().replace(/\s/g, ""))}
                  maxLength={INVOICE_PREFIX_MAX}
                  aria-invalid={!!prefixError}
                  className="font-mono"
                />
                {prefixError && <span className="block text-[11px] text-destructive">{prefixError}</span>}
              </Field>
            </div>
            <Field label="Business address" hint="Full postal address, shown on invoices">
              <textarea className={textareaCls} value={companyAddress} onChange={(e) => setCompanyAddress(e.target.value)} />
            </Field>
            <Field label="State" hint={gstRegistered ? "Where you're registered for GST. Decides CGST + SGST or IGST" : "Shown on invoices"}>
              <select className={cn(selectCls, "w-full sm:max-w-xs")} value={businessState} onChange={(e) => setBusinessState(e.target.value)}>
                <option value="">Choose the state</option>
                {INDIA_STATES.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <SubHead>{gstRegistered ? "GST" : "Tax"}</SubHead>
          {gstRegistered ? (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="GSTIN" hint="15 characters, from your GST certificate">
                  <Input
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value.toUpperCase().replace(/\s/g, ""))}
                    maxLength={15}
                    aria-invalid={!!gstinError}
                    className="font-mono"
                  />
                  {gstinError && <span className="block text-[11px] text-destructive">{gstinError}</span>}
                </Field>
                <Field label="SAC code" hint="6-digit service code for what you sell (ask your CA)">
                  <Input
                    value={sacCode}
                    onChange={(e) => setSacCode(e.target.value.replace(/\D/g, ""))}
                    maxLength={6}
                    inputMode="numeric"
                    aria-invalid={!!sacError}
                    className="font-mono"
                  />
                  {sacError && <span className="block text-[11px] text-destructive">{sacError}</span>}
                </Field>
                <Field label="GST rate (%)" hint="Usually 18 for software services">
                  <Input type="number" min={1} max={100} value={taxRate} onChange={(e) => setTaxRate(e.target.value)} className="w-32" />
                </Field>
              </div>
              <Toggle
                checked={pricesIncludeTax}
                onChange={setPricesIncludeTax}
                label="Plan prices include GST"
                hint="Off = GST is added on top of the plan price at checkout"
              />
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="PAN" hint="10 characters, e.g. ABCDE1234F">
                  <Input
                    value={pan}
                    onChange={(e) => setPan(e.target.value.toUpperCase().replace(/\s/g, ""))}
                    maxLength={10}
                    aria-invalid={!!panError}
                    className="font-mono"
                  />
                  {panError && <span className="block text-[11px] text-destructive">{panError}</span>}
                </Field>
              </div>
              <p className="text-xs text-muted-foreground">
                No GST is charged. Invoices are titled &ldquo;Invoice&rdquo; and say{" "}
                &ldquo;{companyName.trim() || "Your business"} is not registered under GST, so no GST has been charged on
                this invoice.&rdquo;
              </p>
            </div>
          )}

        </>
      )}

      {/* Business and tax details only; each terms list below saves itself. */}
      <SaveRow
        label="Save business details"
        busy={sv.busy}
        saved={sv.saved}
        error={sv.error}
        onSave={() =>
          sv.save(async () =>
            prefixError
              ? { ok: false, error: prefixError }
              : updateBillingAction({
                  currency,
                  gstRegistered,
                  pan,
                  gstin,
                  sacCode,
                  taxRate: Number(taxRate),
                  pricesIncludeTax,
                  companyName,
                  companyAddress,
                  invoicePrefix,
                  businessState,
                }),
          )
        }
      />

      {gstRegistered !== null && (
        <div className="mt-5 border-t">
          <SubHead>Invoice terms</SubHead>
          <div className="space-y-3">
            <InvoiceTermsEditor
              label="Plans"
              terms={planTerms}
              saved={savedPlanTerms}
              onChange={setPlanTerms}
              onUpdate={async (terms) => {
                const res = await updateInvoiceTermsAction({ kind: "plan", terms });
                if (res.ok) setSavedPlanTerms(terms);
                return res;
              }}
              emptyNote="Plan invoices print no terms."
            />
            <InvoiceTermsEditor
              label="AI mock interviews"
              terms={interviewTerms}
              saved={savedInterviewTerms}
              onChange={setInterviewTerms}
              onUpdate={async (terms) => {
                const res = await updateInvoiceTermsAction({ kind: "ai_interview", terms });
                if (res.ok) setSavedInterviewTerms(terms);
                return res;
              }}
              emptyNote="Interview invoices print no terms."
            />
            <InvoiceTermsEditor
              label="AI interview packages"
              terms={packageTerms}
              saved={savedPackageTerms}
              onChange={setPackageTerms}
              onUpdate={async (terms) => {
                const res = await updateInvoiceTermsAction({ kind: "package", terms });
                if (res.ok) setSavedPackageTerms(terms);
                return res;
              }}
              emptyNote="Package invoices print no terms."
            />
          </div>
        </div>
      )}
    </section>
  );
}

/* ---------------- Application: Email delivery → SMTP ---------------- */

function EmailCard({ initial }: { initial: AdminSettings["smtp"] }) {
  const [enabled, setEnabled] = useState(initial.enabled);
  const [host, setHost] = useState(initial.host);
  const [port, setPort] = useState(String(initial.port));
  const [encryption, setEncryption] = useState(initial.encryption);
  const [username, setUsername] = useState(initial.username);
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [fromName, setFromName] = useState(initial.fromName);
  const [fromEmail, setFromEmail] = useState(initial.fromEmail);
  const [replyTo, setReplyTo] = useState(initial.replyTo);
  const [testTo, setTestTo] = useState("");
  const [testMsg, setTestMsg] = useState("");
  const [testBusy, setTestBusy] = useState(false);
  const sv = useSaver();

  async function sendTest() {
    setTestMsg("");
    setTestBusy(true);
    const res = await sendTestEmailAction(testTo);
    setTestBusy(false);
    setTestMsg(res.ok ? `Test email sent to ${testTo}.` : res.error ?? "Couldn't send.");
  }

  return (
    // Its card and heading come from the Email delivery tabs.
    <div>
      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="size-4 cursor-pointer rounded border-input accent-primary" />
        Send emails via SMTP
      </label>
      <div className={cn("mt-4 space-y-3", !enabled && "pointer-events-none opacity-50")}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="SMTP host" hint="Your provider's mail server, e.g. smtp.gmail.com">
            <Input value={host} onChange={(e) => setHost(e.target.value)} placeholder="smtp.example.com" autoComplete="off" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Port" hint="587 STARTTLS · 465 SSL · 25 none">
              <Input type="number" value={port} onChange={(e) => setPort(e.target.value)} placeholder="587" />
            </Field>
            <Field label="Encryption" hint="Match your provider">
              <select className={selectCls} value={encryption} onChange={(e) => setEncryption(e.target.value)}>
                <option value="none">None</option>
                <option value="starttls">STARTTLS</option>
                <option value="ssl">SSL</option>
                <option value="tls">TLS</option>
              </select>
            </Field>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Username" hint="Usually your full email address">
            <Input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="user@example.com" autoComplete="off" />
          </Field>
          <Field label="Password" hint={initial.hasPassword ? "Saved · type to replace" : "Use an app password if required · stored encrypted"}>
            <div className="relative">
              <Input type={showPw ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={initial.hasPassword ? "••••••••" : ""} autoComplete="off" className="pr-9 font-mono" />
              <button type="button" onClick={() => setShowPw((s) => !s)} aria-label={showPw ? "Hide password" : "Show password"} className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                {showPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="From name" hint="Sender name recipients see">
            <Input value={fromName} onChange={(e) => setFromName(e.target.value)} placeholder="Jobtiva" />
          </Field>
          <Field label="From email" hint="Address emails are sent from">
            <Input type="email" value={fromEmail} onChange={(e) => setFromEmail(e.target.value)} placeholder="noreply@example.com" />
          </Field>
        </div>
        <Field label="Reply-to (optional)" hint="Where replies go, if different from the From address">
          <Input type="email" value={replyTo} onChange={(e) => setReplyTo(e.target.value)} placeholder="support@example.com" />
        </Field>
      </div>

      <SaveRow
        busy={sv.busy}
        saved={sv.saved}
        error={sv.error}
        onSave={() =>
          sv.save(() =>
            updateEmailAction({
              enabled, host, port: Number(port), encryption, username,
              password: password || undefined, fromName, fromEmail, replyTo,
            }),
          )
        }
      />

      <div className="mt-5 border-t pt-4">
        <h3 className="text-sm font-medium">Send a test email</h3>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <Input type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="you@example.com" className="sm:flex-1" />
          <Button variant="outline" onClick={sendTest} disabled={testBusy}>
            <Send /> {testBusy ? "Sending…" : "Send test"}
          </Button>
        </div>
        <p className="mt-1.5 text-[11px] text-muted-foreground">Uses the saved settings above.</p>
        {testMsg && <p className="mt-2 text-xs text-muted-foreground">{testMsg}</p>}
      </div>
    </div>
  );
}

/* ---------------- Application: AI ---------------- */

function AiPromptsCard({ initial }: { initial: AdminSettings["ai"] }) {
  const [summary, setSummary] = useState(initial.defaultPromptSummary);
  const [draft, setDraft] = useState(initial.defaultPromptDraft);
  const [score, setScore] = useState(initial.defaultPromptScore);
  const [comparing, setComparing] = useState<CompareKind | null>(null);
  const sv = useSaver();
  const compareBtn = (kind: CompareKind, value: string) => (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="min-h-11 gap-1.5 sm:min-h-8"
      onClick={() => setComparing(kind)}
      disabled={!value.trim()}
      title={value.trim() ? "Compare with the built-in prompt" : "Write a prompt to compare"}
    >
      <GitCompare className="size-3.5" aria-hidden />
      Compare
    </Button>
  );
  return (
    <section className="rounded-2xl border bg-card p-4 md:p-5">
      <h2 className="text-sm font-medium">Default user prompts</h2>
      <div className="mt-4 space-y-3">
        <Field label="Summarize job description" hint="Fallback users can override in their own settings">
          <textarea className={textareaCls} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Instructions for summarizing a job description…" />
        </Field>
        {compareBtn("summary", summary)}
        <Field label="Draft outreach" hint="Fallback users can override">
          <textarea className={textareaCls} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Instructions for drafting outreach…" />
        </Field>
        {compareBtn("draft", draft)}
        <Field label="Fit score" hint="Fallback users can override">
          <textarea className={textareaCls} value={score} onChange={(e) => setScore(e.target.value)} placeholder="Instructions for scoring résumé/job fit…" />
        </Field>
        {compareBtn("score", score)}
      </div>
      <PromptCompare
        kind={comparing}
        prompt={comparing === "summary" ? summary : comparing === "draft" ? draft : score}
        onClose={() => setComparing(null)}
      />

      <SaveRow
        busy={sv.busy}
        saved={sv.saved}
        error={sv.error}
        onSave={() =>
          sv.save(() =>
            updateAiAction({
              defaultPromptSummary: summary, defaultPromptDraft: draft, defaultPromptScore: score,
            }),
          )
        }
      />
    </section>
  );
}

/* ---------------- Application: Cron & schedule ---------------- */

function CronCard({ initial, gmailEnabled }: { initial: AdminSettings["cron"]; gmailEnabled: boolean }) {
  const [quietEnabled, setQuietEnabled] = useState(initial.quietEnabled);
  const [quietFrom, setQuietFrom] = useState(initial.quietFrom);
  const [quietTo, setQuietTo] = useState(initial.quietTo);
  const [quietTz, setQuietTz] = useState(initial.quietTz);
  const [quietDays, setQuietDays] = useState<string[]>(initial.quietDays);
  const [purgeEnabled, setPurgeEnabled] = useState(initial.purgeEnabled);
  const [purgeDays, setPurgeDays] = useState(String(initial.purgeDays));
  const [purgeStatuses, setPurgeStatuses] = useState<string[]>(initial.purgeStatuses);
  const sv = useSaver();
  // Quiet hours only govern Gmail sync, so they follow the Connect Gmail switch
  // (values are kept while hidden).

  function toggleDay(d: string) {
    setQuietDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));
  }

  return (
    <section className="rounded-2xl border bg-card p-4 md:p-5">
      <h2 className="text-sm font-medium">Cron & schedule</h2>
      {gmailEnabled && (
      <>
      <p className="mt-2 text-xs text-muted-foreground">Each user sets their own sync frequency. These controls override it for everyone.</p>

      <SubHead>Quiet hours</SubHead>
      <Toggle checked={quietEnabled} onChange={setQuietEnabled} label="Pause syncs during quiet hours" hint="No background syncs run in this window" />
      <div className={cn("mt-3 space-y-3", !quietEnabled && "pointer-events-none opacity-50")}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="From"><Input type="time" value={quietFrom} onChange={(e) => setQuietFrom(e.target.value)} /></Field>
          <Field label="To"><Input type="time" value={quietTo} onChange={(e) => setQuietTo(e.target.value)} /></Field>
          <Field label="Timezone">
            <select className={selectCls} value={quietTz} onChange={(e) => setQuietTz(e.target.value)}>
              {TIMEZONES.map((tz) => <option key={tz} value={tz}>{tz}</option>)}
            </select>
          </Field>
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">Applies on</Label>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {DAYS.map((d) => (
              <button key={d} type="button" onClick={() => toggleDay(d)} className={cn("rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors", quietDays.includes(d) ? "border-primary bg-primary/10 text-primary" : "border-input text-muted-foreground hover:bg-muted")}>
                {d}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-muted-foreground">For an overnight window, pick the start day; it carries past midnight (Sat covers Saturday night into Sunday morning). No days picked means every day.</p>
        </div>
      </div>
      </>
      )}

      <SubHead>Lead retention</SubHead>
      <Toggle checked={purgeEnabled} onChange={setPurgeEnabled} label="Auto-delete stale leads" hint="Keeps the database lean over time" />
      <div className={cn("mt-3 grid gap-3 sm:grid-cols-2", !purgeEnabled && "pointer-events-none opacity-50")}>
        <Field label="Delete leads older than (days)" hint="Based on last activity">
          <Input type="number" min={1} value={purgeDays} onChange={(e) => setPurgeDays(e.target.value)} />
        </Field>
        <Field label="Applies to statuses" hint="Only leads in these statuses are purged">
          <MultiSelect options={PURGE_STATUS_OPTIONS} selected={purgeStatuses} onChange={setPurgeStatuses} placeholder="Select statuses…" />
        </Field>
      </div>

      <SaveRow
        busy={sv.busy}
        saved={sv.saved}
        error={sv.error}
        onSave={() =>
          sv.save(() =>
            updateCronAction({
              quietEnabled, quietFrom, quietTo, quietTz, quietDays,
              purgeEnabled, purgeDays: Number(purgeDays), purgeStatuses,
            }),
          )
        }
      />
    </section>
  );
}

/* ---------------- Application: Security ---------------- */

function SecurityCard({ initial }: { initial: AdminSettings["security"] }) {
  const [minLength, setMinLength] = useState(String(initial.pwMinLength));
  const [reqUpper, setReqUpper] = useState(initial.pwRequireUpper);
  const [reqLower, setReqLower] = useState(initial.pwRequireLower);
  const [reqNumber, setReqNumber] = useState(initial.pwRequireNumber);
  const [reqSpecial, setReqSpecial] = useState(initial.pwRequireSpecial);
  const [sessionValue, setSessionValue] = useState(String(initial.sessionValue));
  const [sessionUnit, setSessionUnit] = useState(initial.sessionUnit);
  const sv = useSaver();

  async function onSave() {
    const n = Number(minLength);
    if (!Number.isFinite(n) || n < 6) {
      sv.setError("Minimum password length must be at least 6.");
      return;
    }
    await sv.save(async () => {
      const res = await updateSecurityAction({
        pwMinLength: Math.round(n),
        pwRequireUpper: reqUpper,
        pwRequireLower: reqLower,
        pwRequireNumber: reqNumber,
        pwRequireSpecial: reqSpecial,
        sessionValue: Number(sessionValue),
        sessionUnit,
      });
      // Reflect the new policy in this session's PasswordField checks immediately.
      if (res.ok) {
        setPasswordPolicy({
          minLength: Math.round(n),
          requireUpper: reqUpper,
          requireLower: reqLower,
          requireNumber: reqNumber,
          requireSpecial: reqSpecial,
        });
      }
      return res;
    });
  }

  return (
    <section className="rounded-2xl border bg-card p-4 md:p-5">
      <h2 className="text-sm font-medium">Security</h2>

      <SubHead>Password policy</SubHead>
      <Field label="Minimum length" hint="Applies to every new password across the app">
        <Input type="number" min={6} value={minLength} onChange={(e) => setMinLength(e.target.value)} className="w-28" />
      </Field>
      <div className="mt-3 space-y-2">
        <Toggle checked={reqUpper} onChange={setReqUpper} label="Require an uppercase letter" />
        <Toggle checked={reqLower} onChange={setReqLower} label="Require a lowercase letter" />
        <Toggle checked={reqNumber} onChange={setReqNumber} label="Require a number" />
        <Toggle checked={reqSpecial} onChange={setReqSpecial} label="Require a special character" />
      </div>

      <SubHead>Sessions</SubHead>
      <Field label="Stay signed in for" hint="How long a user login stays active">
        <div className="flex gap-2">
          <Input type="number" min={1} value={sessionValue} onChange={(e) => setSessionValue(e.target.value)} className="w-24" />
          <select className={cn(selectCls, "w-28")} value={sessionUnit} onChange={(e) => setSessionUnit(e.target.value)}>
            <option value="hours">Hours</option>
            <option value="days">Days</option>
          </select>
        </div>
      </Field>

      <SaveRow busy={sv.busy} saved={sv.saved} error={sv.error} onSave={onSave} />
    </section>
  );
}

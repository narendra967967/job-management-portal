"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bot,
  CalendarClock,
  IndianRupee,
  ListChecks,
  MessageSquareText,
  Mic,
  Package,
  Plus,
  Power,
  Scale,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { ConfirmDialog } from "@/components/admin/ui/confirm-dialog";
import { toast } from "@/components/admin/ui/toast";
import { Field, SubHead, Toggle } from "@/components/admin/settings/form-bits";
import { InfoTip } from "@/components/ui/info-tip";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/admin/ui/dialog";
import { KIND_ICONS, KIND_ICON_KEYS, categoryIcon, kindIconKey, type KindIconKey } from "@/components/mock-interviews/category-icons";
import { saveModuleSettingsAction } from "@/actions/admin-mock-interviews";
import { savePackageSettingsAction } from "@/actions/admin-packages";
import { AiAreaCard } from "@/components/admin/settings/central-ai/ai-area-card";
import { InterviewModelPrices } from "@/components/admin/mock-interviews/interview-model-prices";
import { ConversationSettings, talkError } from "@/components/admin/mock-interviews/conversation-settings";
import { InterviewPromptCompare } from "@/components/admin/mock-interviews/interview-prompt-compare";
import type { PackageSettings } from "@/lib/mock-interviews/packages-model";
import { costBasis, type CostBasis, type RealCosts } from "@/lib/mock-interviews/packages-model";
import type { AiPricesData } from "@/lib/admin/ai-prices-data";
import type { AiAreaSettings } from "@/lib/central-ai-model";
import {
  AI_DURATIONS,
  DEFAULT_PROMPTS,
  DIFFICULTIES,
  METRICS,
  PROMPT_PLACEHOLDERS,
  aiInterviewQuote,
  overallScore,
  plannedQuestions,
  rupees,
  type Difficulty,
  type MetricKey,
  type ModuleSettings,
  type PartState,
} from "@/lib/mock-interviews/model";
import { exact, type VoiceUse } from "@/lib/mock-interviews/admin-model";
import { VOICE_GST_PERCENT, voiceProviderName, type VoiceKeyStatus } from "@/lib/mock-interviews/voices";
import { useMounted } from "@/lib/use-mounted";
import { cn } from "@/lib/utils";

// Admin → Mock interviews → Module settings (docs/interview-prep/spec.md section
// 4). Each section saves on its own; every booking keeps a copy of the settings
// it was made under (D36), so a change here never alters past bookings.

type SectionId = "availability" | "ai" | "rules" | "talk" | "pricing" | "packages" | "bookings" | "scoring" | "prompts";
const SECTIONS: { id: SectionId; label: string; icon: LucideIcon }[] = [
  { id: "availability", label: "Availability", icon: Power },
  { id: "ai", label: "AI service", icon: Bot },
  { id: "rules", label: "Interview rules", icon: ListChecks },
  { id: "talk", label: "Conversation mode", icon: Mic },
  { id: "pricing", label: "Pricing", icon: IndianRupee },
  // AI interview packages (docs/interview-packs/spec.md §2).
  { id: "packages", label: "AI interview packages", icon: Package },
  { id: "bookings", label: "Bookings", icon: CalendarClock },
  { id: "scoring", label: "Scoring", icon: Scale },
  { id: "prompts", label: "Prompts", icon: MessageSquareText },
];

const cardCls = "rounded-2xl border bg-card p-4 md:p-5";
const textareaCls =
  "min-h-32 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm leading-relaxed outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function ModuleSettingsClient({
  initial,
  section,
  aiArea,
  prices,
  packageSettings,
  voiceKeys,
  realCosts,
  voiceUse,
}: {
  initial: ModuleSettings;
  section?: string;
  aiArea: AiAreaSettings;
  prices: AiPricesData;
  packageSettings: PackageSettings;
  voiceKeys: Record<string, VoiceKeyStatus>;
  realCosts: RealCosts;
  voiceUse: VoiceUse[];
}) {
  const router = useRouter();
  const fromUrl = (section ?? null) as SectionId | null;
  const [active, setActive] = useState<SectionId>(SECTIONS.some((s) => s.id === fromUrl) ? (fromUrl as SectionId) : "availability");
  const [s, setS] = useState<ModuleSettings>(initial);
  const [keys, setKeys] = useState(voiceKeys);
  const set = <K extends keyof ModuleSettings>(k: K, v: ModuleSettings[K]) => setS((cur) => ({ ...cur, [k]: v }));

  function pick(id: SectionId) {
    setActive(id);
    const url = new URL(window.location.href);
    url.searchParams.set("section", id);
    router.replace(url.pathname + url.search, { scroll: false });
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="lg:flex lg:gap-6">
        <nav aria-label="Settings sections" className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 lg:mx-0 lg:block lg:w-52 lg:shrink-0 lg:space-y-1 lg:px-0">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => pick(id)}
              aria-current={active === id ? "page" : undefined}
              className={cn(
                "flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm whitespace-nowrap transition-colors lg:min-h-9 lg:w-full",
                active === id ? "bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden />
              {label}
            </button>
          ))}
        </nav>
        <div className="mt-4 min-w-0 flex-1 lg:mt-0">
          {active === "availability" && <Availability s={s} set={set} />}
          {active === "ai" && (
            <div className="space-y-4">
              {/* The same keys as admin Settings → AI (central AI D2). */}
              <AiAreaCard area="interviews" initial={aiArea} />
              <InterviewModelPrices initial={prices} />
            </div>
          )}
          {active === "rules" && <Rules s={s} set={set} />}
          {active === "talk" && (
            <ConversationSettings talk={s.talk} kinds={s.categories} onChange={(t) => set("talk", t)} keys={keys} onKeys={setKeys} use={<VoiceUseNote use={voiceUse} real={realCosts} />} save={<Save error={talkError(s.talk, keys)} payload={() => ({ section: "talk", ...s.talk })} />} />
          )}
          {active === "pricing" && <Pricing s={s} set={set} basis={costBasis(realCosts, packageSettings)} feePercent={packageSettings.gatewayFeePercent} />}
          {active === "packages" && <PackagesSettings initial={packageSettings} />}
          {active === "bookings" && <Bookings s={s} set={set} />}
          {active === "scoring" && <Scoring s={s} set={set} />}
          {active === "prompts" && <Prompts s={s} set={set} />}
        </div>
      </div>
    </div>
  );
}

type SectionProps = { s: ModuleSettings; set: <K extends keyof ModuleSettings>(k: K, v: ModuleSettings[K]) => void };

/** Saves one section; the action validates again and keeps the other sections. */
function Save({ error, payload, onSaved }: { error?: string; payload: () => Record<string, unknown> & { section: SectionId }; onSaved?: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      const r = await saveModuleSettingsAction(payload());
      if (!r.ok) return toast.error("Not saved", r.error);
      toast.success("Settings saved");
      onSaved?.();
      router.refresh();
    } catch {
      toast.error("Not saved", "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-5 flex flex-wrap items-center gap-3">
      <Button onClick={save} disabled={!!error || busy}>
        {busy ? "Saving…" : "Save changes"}
      </Button>
      {error && (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/* ---------------- Availability ---------------- */

function PartSwitch({ label, value, onChange, note }: { label: string; value: PartState; onChange: (v: PartState) => void; note?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white/50 px-3 py-3">
      <span className="flex items-center gap-1.5 text-sm font-medium">
        {label}
        {note && <InfoTip label={`About ${label}`}>{note}</InfoTip>}
      </span>
      <div role="radiogroup" aria-label={label} className="inline-grid grid-cols-2 gap-1 rounded-lg bg-muted/70 p-1">
        {(
          [
            ["open", "Open"],
            ["coming_soon", "Coming soon"],
          ] as const
        ).map(([v, l]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            onClick={() => onChange(v)}
            className={cn(
              "min-h-11 rounded-md px-3 text-xs font-medium sm:min-h-8",
              value === v ? (v === "open" ? "bg-emerald-600 text-white" : "bg-card text-foreground shadow-sm") : "text-muted-foreground hover:text-foreground",
            )}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}

type AvailabilityValues = Pick<ModuleSettings, "aiState" | "humanState" | "applicationsOpen" | "pauseBookings">;

/** Switches take effect the moment they're changed (no separate Save). */
function Availability({ s, set }: SectionProps) {
  const router = useRouter();
  const [confirm, setConfirm] = useState<PartState | null>(null);
  const [busy, setBusy] = useState(false);

  async function apply(patch: Partial<AvailabilityValues>, done: string) {
    const before: AvailabilityValues = { aiState: s.aiState, humanState: s.humanState, applicationsOpen: s.applicationsOpen, pauseBookings: s.pauseBookings };
    const next = { ...before, ...patch };
    for (const [k, v] of Object.entries(patch)) set(k as keyof AvailabilityValues, v as never);
    setBusy(true);
    try {
      const r = await saveModuleSettingsAction({ section: "availability", ...next });
      if (!r.ok) throw new Error(r.error);
      toast.success(done);
      router.refresh();
    } catch (err) {
      // Put the switch back, so the screen never shows something that isn't saved.
      for (const [k, v] of Object.entries(before)) set(k as keyof AvailabilityValues, v as never);
      toast.error("Not saved", err instanceof Error && err.message ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={cardCls} aria-busy={busy}>
      <h2 className="text-base font-semibold">Availability</h2>
      <div className="mt-4 space-y-2">
        <PartSwitch
          label="AI interviews"
          value={s.aiState}
          onChange={(v) => !busy && v !== s.aiState && setConfirm(v)}
          note="Coming soon shows candidates a coming-soon page instead. Open lets them book and start AI interviews. Changes apply right away."
        />
        <PartSwitch
          label="Expert interviews"
          value={s.humanState}
          onChange={(v) => !busy && v !== s.humanState && void apply({ humanState: v }, v === "open" ? "Expert interviews are open" : "Expert interviews show Coming soon")}
          note="For Release 2. Keep it on Coming soon until interviewers are set up."
        />
      </div>
      <SubHead>Release 2</SubHead>
      <div className="space-y-3">
        <Toggle
          checked={s.applicationsOpen}
          onChange={(v) => !busy && void apply({ applicationsOpen: v }, v ? "Interviewer applications are open" : "Interviewer applications are closed")}
          label="Accept new interviewer applications"
        />
        <Toggle
          checked={s.pauseBookings}
          onChange={(v) => !busy && void apply({ pauseBookings: v }, v ? "New bookings are paused" : "New bookings are back on")}
          label="Pause new bookings"
        />
      </div>
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm === "open" ? "Open AI interviews to candidates?" : "Switch AI interviews to Coming soon?"}
        description={
          confirm === "open"
            ? "Candidates can book and start AI interviews right away."
            : "Candidates see a Coming soon page instead, from now on. Their bookings, history and reports are kept and come back when you open it again. Anyone in the middle of an interview can't carry on until then."
        }
        confirmLabel={confirm === "open" ? "Open" : "Switch to Coming soon"}
        onConfirm={() => {
          const v = confirm;
          setConfirm(null);
          if (v) void apply({ aiState: v }, v === "open" ? "AI interviews are open" : "AI interviews now show Coming soon");
        }}
      />
    </section>
  );
}

/* ---------------- Interview rules ---------------- */

function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
  hint,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  suffix: string;
  hint?: string;
}) {
  const bad = !Number.isFinite(value) || value < min || value > max;
  return (
    <Field label={label} hint={bad ? `Between ${min} and ${max}` : hint}>
      <div className="flex items-center gap-2">
        <Input
          type="number"
          min={min}
          max={max}
          step={step}
          value={Number.isFinite(value) ? value : ""}
          onChange={(e) => onChange(e.target.value === "" ? NaN : Number(e.target.value))}
          aria-invalid={bad}
          className="h-11 w-24 sm:h-9"
        />
        <span className="text-sm text-muted-foreground">{suffix}</span>
      </div>
    </Field>
  );
}

const NEW = "\u0000new";

/** A grid of the icons a kind of interview can use (category-icons.ts). */
function IconPicker({
  open,
  title,
  current,
  onPick,
  onClose,
}: {
  open: boolean;
  title: string;
  current: KindIconKey | null;
  onPick: (key: KindIconKey) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="pr-8">{title}</DialogTitle>
        </DialogHeader>
        <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {KIND_ICON_KEYS.map((key) => {
            const { icon: Icon, label } = KIND_ICONS[key];
            const on = key === current;
            return (
              <li key={key}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => onPick(key)}
                  className={cn(
                    "flex min-h-16 w-full flex-col items-center justify-center gap-1 rounded-lg border px-1 py-2 text-[11px] leading-tight transition-colors",
                    on ? "border-primary bg-primary/10 text-primary" : "bg-white/60 text-muted-foreground hover:border-primary/40 hover:text-foreground",
                  )}
                >
                  <Icon className="size-5" aria-hidden />
                  <span className="max-w-full truncate">{label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

/** AI interview packages: the numbers behind the profit section and guardrails (spec P9–P12). */
function PackagesSettings({ initial }: { initial: PackageSettings }) {
  const router = useRouter();
  const [v, setV] = useState<PackageSettings>(initial);
  const [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true);
    try {
      const r = await savePackageSettingsAction(v);
      if (!r.ok) return void toast.error("Not saved", r.error);
      toast.success("Package settings saved");
      router.refresh();
    } catch {
      toast.error("Not saved", "Something went wrong. Try again.");
    } finally {
      setSaving(false);
    }
  }
  const num = (x: string) => (x === "" ? NaN : Number(x));
  const errors = [
    !(v.gatewayFeePercent >= 0 && v.gatewayFeePercent <= 10) && "Gateway fee: 0% to 10%",
    !(Number.isInteger(v.minMarginPercent) && v.minMarginPercent >= 0 && v.minMarginPercent <= 90) && "Minimum margin: 0% to 90%",
    !(Number.isInteger(v.minSample) && v.minSample >= 1 && v.minSample <= 500) && "Interviews before real costs are used: 1 to 500",
    ...DIFFICULTIES.map((d) => !(v.costEstimatePaisePerMin[d] >= 1 && v.costEstimatePaisePerMin[d] <= 10_000) && `${d} cost estimate: ₹0.01 to ₹100 a minute`),
  ].filter(Boolean) as string[];
  return (
    <section className={cardCls}>
      <div className="flex items-center gap-2">
        <h2 className="text-base font-semibold">AI interview packages</h2>
        <InfoTip label="About package settings">
          Used by the profit section and the guardrails when you build a package in Mock interviews → AI interview packages. Packages are for AI mock interviews only. They don&apos;t change any price.
        </InfoTip>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Field label="Payment gateway fee" hint="Razorpay's 2% plus GST on it.">
          <div className="flex items-center gap-1.5">
            <Input type="number" min={0} max={10} step={0.01} value={Number.isFinite(v.gatewayFeePercent) ? v.gatewayFeePercent : ""} onChange={(e) => setV({ ...v, gatewayFeePercent: num(e.target.value) })} className="h-11 w-24 sm:h-9" />
            <span className="text-sm text-muted-foreground">%</span>
          </div>
        </Field>
        <Field label="Minimum margin" hint="Below this, making a package active asks to confirm.">
          <div className="flex items-center gap-1.5">
            <Input type="number" min={0} max={90} value={Number.isFinite(v.minMarginPercent) ? v.minMarginPercent : ""} onChange={(e) => setV({ ...v, minMarginPercent: num(e.target.value) })} className="h-11 w-24 sm:h-9" />
            <span className="text-sm text-muted-foreground">%</span>
          </div>
        </Field>
        <Field label="Interviews before real costs count" hint="Per level, in the last 30 days.">
          <Input type="number" min={1} max={500} value={Number.isFinite(v.minSample) ? v.minSample : ""} onChange={(e) => setV({ ...v, minSample: num(e.target.value) })} className="h-11 w-24 sm:h-9" />
        </Field>
      </div>
      <SubHead>Cost estimate per minute</SubHead>
      <p className="-mt-1 mb-3 text-xs text-muted-foreground">The AI and the voice with its GST. Used for a level until it has enough real interviews, unless interviews have cost more than this so far.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {DIFFICULTIES.map((d) => (
          <Field key={d} label={d}>
            <div className="flex items-center gap-1.5">
              <span className="text-sm text-muted-foreground">₹</span>
              <Input
                type="number"
                min={0.01}
                max={100}
                step={0.01}
                value={Number.isFinite(v.costEstimatePaisePerMin[d]) ? v.costEstimatePaisePerMin[d] / 100 : ""}
                onChange={(e) => setV({ ...v, costEstimatePaisePerMin: { ...v.costEstimatePaisePerMin, [d]: e.target.value === "" ? NaN : Math.round(Number(e.target.value) * 100) } })}
                className="h-11 w-24 sm:h-9"
              />
              <span className="text-xs text-muted-foreground">a minute</span>
            </div>
          </Field>
        ))}
      </div>
      {errors.length > 0 && (
        <ul className="mt-3 space-y-0.5 text-xs text-destructive">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <div className="mt-4">
        <Button disabled={errors.length > 0 || saving} onClick={save}>
          Save changes
        </Button>
      </div>
    </section>
  );
}

function Rules({ s, set }: SectionProps) {
  const [newCat, setNewCat] = useState("");
  // The icon for the kind being added: admin's pick, else the default for that name.
  const [newIcon, setNewIcon] = useState<KindIconKey | null>(null);
  // Whose icon the picker is choosing: a kind's name, or NEW for the one being added.
  const [picking, setPicking] = useState<string | null>(null);
  const shownNewIcon = newIcon ?? kindIconKey(newCat.trim());
  const ranges: [number, number, number][] = [
    [s.minutesPerQuestion, 1, 5],
    [s.wrapUpMinutes, 0, 20],
    [s.resumeWindowMinutes, 5, 60],
    [s.paceGraceMinutes, 0, 15],
  ];
  const outOfRange = ranges.some(([v, lo, hi]) => !Number.isFinite(v) || v < lo || v > hi);
  const error = s.categories.length === 0 ? "Keep at least one kind of interview." : s.durations.length === 0 ? "Allow at least one length." : outOfRange ? "Fix the numbers marked in red." : "";
  function addCat() {
    const c = newCat.trim();
    if (!c || c.length > 40 || s.categories.some((x) => x.toLowerCase() === c.toLowerCase())) return;
    set("categories", [...s.categories, c]);
    if (newIcon) set("categoryIcons", { ...s.categoryIcons, [c]: newIcon });
    setNewCat("");
    setNewIcon(null);
  }
  function removeCat(c: string) {
    set("categories", s.categories.filter((x) => x !== c));
    const { [c]: _gone, ...rest } = s.categoryIcons;
    void _gone;
    set("categoryIcons", rest);
  }
  function chooseIcon(key: KindIconKey) {
    if (picking === NEW) setNewIcon(key);
    else if (picking) set("categoryIcons", { ...s.categoryIcons, [picking]: key });
    setPicking(null);
  }
  const NewIcon = KIND_ICONS[shownNewIcon].icon;
  return (
    <section className={cardCls}>
      <h2 className="text-base font-semibold">Interview rules</h2>

      <SubHead>Kinds of interview</SubHead>
      <ul className="flex flex-wrap gap-2">
        {s.categories.map((c) => {
          const Icon = categoryIcon(c, s.categoryIcons);
          return (
            <li key={c} className="inline-flex max-w-full items-center gap-1 rounded-full border bg-white/60 py-1 pr-1 pl-1 text-sm">
              <button
                type="button"
                aria-label={`Change the icon for ${c}`}
                title="Change icon"
                onClick={() => setPicking(c)}
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary transition-colors hover:bg-primary/20 sm:size-7"
              >
                <Icon className="size-4" aria-hidden />
              </button>
              <span className="min-w-0 truncate pl-1">{c}</span>
              <button
                type="button"
                aria-label={`Remove ${c}`}
                onClick={() => removeCat(c)}
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground sm:size-6"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          aria-label="Choose an icon for the new kind"
          title="Choose icon"
          onClick={() => setPicking(NEW)}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg border bg-white/60 text-primary transition-colors hover:border-primary/40 sm:size-9"
        >
          <NewIcon className="size-4" aria-hidden />
        </button>
        <Input
          value={newCat}
          onChange={(e) => setNewCat(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addCat())}
          placeholder="Add a kind of interview"
          maxLength={40}
          className="h-11 min-w-0 flex-1 sm:h-9 sm:max-w-xs sm:flex-none"
        />
        <Button variant="outline" onClick={addCat} disabled={!newCat.trim()}>
          <Plus className="size-4" aria-hidden />
          Add
        </Button>
      </div>
      <IconPicker
        open={picking !== null}
        title={picking === NEW ? `Icon for ${newCat.trim() || "the new kind"}` : `Icon for ${picking ?? ""}`}
        current={picking === NEW ? shownNewIcon : picking ? kindIconKey(picking, s.categoryIcons) : null}
        onPick={chooseIcon}
        onClose={() => setPicking(null)}
      />

      <SubHead>Lengths candidates can pick</SubHead>
      <div className="flex flex-wrap gap-2">
        {AI_DURATIONS.map((m) => {
          const on = s.durations.includes(m);
          return (
            <label
              key={m}
              className={cn(
                "flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm sm:min-h-9",
                on ? "border-primary bg-primary/5 text-primary" : "bg-white/60",
              )}
            >
              <input
                type="checkbox"
                checked={on}
                onChange={() => set("durations", on ? s.durations.filter((d) => d !== m) : [...s.durations, m].sort((a, b) => a - b))}
                className="size-4 accent-primary"
              />
              {m} min
              <span className="text-xs text-muted-foreground">~{plannedQuestions(m, s.minutesPerQuestion || 2)} questions</span>
            </label>
          );
        })}
      </div>

      <SubHead>Timing</SubHead>
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField label="Minutes per question" value={s.minutesPerQuestion} onChange={(v) => set("minutesPerQuestion", v)} min={1} max={5} step={0.5} suffix="min" hint="Sets how many questions are planned" />
        <NumberField label="Wrap-up extension" value={s.wrapUpMinutes} onChange={(v) => set("wrapUpMinutes", v)} min={0} max={20} suffix="min" />
        <NumberField label="Time away allowed" value={s.resumeWindowMinutes} onChange={(v) => set("resumeWindowMinutes", v)} min={5} max={60} suffix="min" hint="In total, across every disconnection" />
        <NumberField label="Pace grace period" value={s.paceGraceMinutes} onChange={(v) => set("paceGraceMinutes", v)} min={0} max={15} suffix="min" hint="Before the pace meter judges" />
      </div>
      <Save
        error={error}
        payload={() => ({
          section: "rules",
          categories: s.categories,
          categoryIcons: s.categoryIcons,
          durations: s.durations,
          minutesPerQuestion: s.minutesPerQuestion,
          wrapUpMinutes: s.wrapUpMinutes,
          resumeWindowMinutes: s.resumeWindowMinutes,
          paceGraceMinutes: s.paceGraceMinutes,
        })}
      />
    </section>
  );
}

/** This month's voice use and what a spoken interview costs a minute, above the voice's own settings. */
function VoiceUseNote({ use, real }: { use: VoiceUse[]; real: RealCosts }) {
  const mounted = useMounted();
  if (!mounted) return null;
  const now = new Date();
  const month = use.filter((v) => {
    const d = new Date(v.at);
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  });
  const line = (list: VoiceUse[]) => {
    const paise = list.reduce((n, v) => n + v.paise, 0) * (1 + VOICE_GST_PERCENT / 100);
    return `${list.reduce((n, v) => n + v.chars, 0).toLocaleString("en-IN")} characters, ${exact(paise)}`;
  };
  const companies = [...new Set(month.map((v) => v.provider))].sort();
  return (
    <div className="mt-3 rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm">
      <p className="flex items-center gap-1 text-xs font-semibold">
        {now.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
        <InfoTip label="About voice use">With GST. Samples are the Listen buttons here and the sample candidates play before an interview. AI interview sessions → Charts and costs has any other dates.</InfoTip>
      </p>
      <dl className="mt-1.5 grid gap-x-4 gap-y-1 tabular-nums sm:grid-cols-3">
        {[
          ["Interviews", line(month.filter((v) => !v.sample))],
          ["Samples", line(month.filter((v) => v.sample))],
          ["A spoken interview costs", real.all ? `${exact(real.all.paisePerMin)} a minute, with the AI` : "Not known yet"],
          ...(companies.length > 1 ? companies.map((id) => [voiceProviderName(id), line(month.filter((v) => v.provider === id))]) : []),
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Under a price: what that interview can cost us, and what's left. */
function CostLeft({ price, cost, feePercent }: { price: number; cost: number; feePercent: number }) {
  const left = price - cost - Math.round((price * feePercent) / 100);
  return (
    <p className="mt-0.5 text-[11px] leading-tight text-muted-foreground tabular-nums">
      Cost {exact(cost)}
      <span className={cn("block", left < 0 ? "font-medium text-destructive" : "text-emerald-700")}>{left < 0 ? `Loses ${exact(-left)}` : `${exact(left)} left`}</span>
    </p>
  );
}

/* ---------------- Pricing ---------------- */

function Pricing({ s, set, basis, feePercent }: SectionProps & { basis: CostBasis; feePercent: number }) {
  const update = (d: Difficulty, patch: Partial<ModuleSettings["pricing"][Difficulty]>) => set("pricing", { ...s.pricing, [d]: { ...s.pricing[d], ...patch } });
  const errors = DIFFICULTIES.flatMap((d) => {
    const p = s.pricing[d];
    const out: string[] = [];
    if (!Number.isFinite(p.ratePerMinutePaise) || p.ratePerMinutePaise < 100 || p.ratePerMinutePaise > 100_000) out.push(`${d}: rate between ₹1 and ₹1,000 a minute`);
    if (p.discountOn && (!Number.isFinite(p.discountPercent) || p.discountPercent < 1 || p.discountPercent > 90)) out.push(`${d}: discount between 1% and 90%`);
    return out;
  });
  const TONE: Record<Difficulty, string> = { Easy: "text-emerald-700", Medium: "text-amber-700", Hard: "text-rose-700" };
  return (
    <section className={cardCls}>
      <div className="flex items-center gap-2">
        <h2 className="text-base font-semibold">Pricing</h2>
        <InfoTip label="About pricing">
          For AI interviews not included in a plan. Price = minutes × the level&apos;s rate, less its discount when on, rounded to the nearest rupee. Prices include GST. Cost is the most an interview of that length can cost us, the AI and the voice with its GST. Left is the price less that cost and the gateway fee; a discount code takes more off.
        </InfoTip>
      </div>
      <div className="mt-4 space-y-3">
        {DIFFICULTIES.map((d) => {
          const p = s.pricing[d];
          return (
            <div key={d} className="rounded-xl border bg-white/50 p-3">
              <div className="flex flex-wrap items-end gap-3">
                <p className={cn("w-full text-sm font-semibold sm:w-20 sm:pb-2.5", TONE[d])}>{d}</p>
                <Field label="Rate per minute">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm text-muted-foreground">₹</span>
                    <Input
                      type="number"
                      min={1}
                      max={1000}
                      step={0.5}
                      value={Number.isFinite(p.ratePerMinutePaise) ? p.ratePerMinutePaise / 100 : ""}
                      onChange={(e) => update(d, { ratePerMinutePaise: e.target.value === "" ? NaN : Math.round(Number(e.target.value) * 100) })}
                      className="h-11 w-24 sm:h-9"
                    />
                  </div>
                </Field>
                <div className="sm:pb-2">
                  <Toggle checked={p.discountOn} onChange={(v) => update(d, { discountOn: v })} label="Discount" />
                </div>
                <Field label="Percent off">
                  <div className="flex items-center gap-1.5">
                    <Input
                      type="number"
                      min={1}
                      max={90}
                      value={Number.isFinite(p.discountPercent) ? p.discountPercent : ""}
                      onChange={(e) => update(d, { discountPercent: e.target.value === "" ? NaN : Number(e.target.value) })}
                      disabled={!p.discountOn}
                      className="h-11 w-20 sm:h-9"
                    />
                    <span className="text-sm text-muted-foreground">%</span>
                  </div>
                </Field>
              </div>
              {/* What candidates will pay at each allowed length. */}
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {s.durations.map((m) => {
                  const q = Number.isFinite(p.ratePerMinutePaise) ? aiInterviewQuote(m, { ...p, discountPercent: p.discountPercent || 0 }) : null;
                  return (
                    <div key={m} className="rounded-lg bg-muted/50 px-2.5 py-1.5 text-center">
                      <p className="text-[11px] text-muted-foreground">{m} min</p>
                      <p className="text-sm font-semibold tabular-nums">
                        {q ? (
                          <>
                            {q.percent > 0 && <s className="mr-1 text-xs font-normal text-muted-foreground">{rupees(q.full)}</s>}
                            {rupees(q.final)}
                          </>
                        ) : (
                          "-"
                        )}
                      </p>
                      {q && <CostLeft price={q.final} cost={Math.round(m * basis[d].paisePerMin)} feePercent={feePercent} />}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <Save error={errors[0]} payload={() => ({ section: "pricing", pricing: s.pricing })} />
    </section>
  );
}

/* ---------------- Bookings ---------------- */

function Bookings({ s, set }: SectionProps) {
  const error =
    !Number.isFinite(s.bookingValidDays) || s.bookingValidDays < 1 || s.bookingValidDays > 365
      ? "Valid for: between 1 and 365 days."
      : !Number.isFinite(s.expiryReminderDays) || s.expiryReminderDays < 0 || s.expiryReminderDays >= s.bookingValidDays
        ? "The reminder must come before the booking expires."
        : "";
  return (
    <section className={cardCls}>
      <h2 className="text-base font-semibold">Bookings</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <NumberField label="A booking is valid for" value={s.bookingValidDays} onChange={(v) => set("bookingValidDays", v)} min={1} max={365} suffix="days" />
        <NumberField label="Expiry reminder" value={s.expiryReminderDays} onChange={(v) => set("expiryReminderDays", v)} min={0} max={30} suffix="days before" hint="0 sends no reminder" />
      </div>
      <Save error={error} payload={() => ({ section: "bookings", bookingValidDays: s.bookingValidDays, expiryReminderDays: s.expiryReminderDays })} />
    </section>
  );
}

/* ---------------- Scoring ---------------- */

function Scoring({ s, set }: SectionProps) {
  const total = METRICS.reduce((n, m) => n + (Number.isFinite(s.weights[m.key]) ? s.weights[m.key] : 0), 0);
  const example = { communication: 8, technical: 6, confidence: 7, problemSolving: 6, relevance: 8 };
  const error = total !== 100 ? `The weights add up to ${total}%. Make them add up to 100%.` : "";
  return (
    <section className={cardCls}>
      <div className="flex items-center gap-2">
        <h2 className="text-base font-semibold">Scoring</h2>
        <InfoTip label="About scoring">
          The overall score out of 100 is a weighted average of the five skills (each 1 to 10). The same weights apply to AI and interviewer reports.
        </InfoTip>
      </div>
      <ul className="mt-4 space-y-3">
        {METRICS.map((m) => {
          const v = s.weights[m.key];
          return (
            <li key={m.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[12rem_minmax(0,1fr)_6rem]">
              <span className="text-sm">{m.label}</span>
              <div className="flex items-center gap-1.5 sm:order-3">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={Number.isFinite(v) ? v : ""}
                  onChange={(e) => set("weights", { ...s.weights, [m.key as MetricKey]: e.target.value === "" ? NaN : Number(e.target.value) })}
                  aria-label={`${m.label} weight`}
                  className="h-11 w-20 sm:h-9"
                />
                <span className="text-sm text-muted-foreground">%</span>
              </div>
              <div className="col-span-2 h-2.5 overflow-hidden rounded-full bg-muted sm:order-2 sm:col-span-1" aria-hidden>
                <div className="h-full rounded-full bg-gradient-to-r from-primary to-violet-500" style={{ width: `${Math.min(100, Math.max(0, v || 0))}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-muted/50 px-3 py-2 text-sm">
        <span>
          Total: <span className={cn("font-semibold", total === 100 ? "text-emerald-700" : "text-destructive")}>{total}%</span>
        </span>
        {total === 100 && (
          <span className="text-muted-foreground">
            Example: scores 8, 6, 7, 6, 8 give an overall of <span className="font-semibold text-foreground">{overallScore(example, s.weights)}</span>
          </span>
        )}
      </div>
      <Save error={error} payload={() => ({ section: "scoring", weights: s.weights })} />
    </section>
  );
}

/* ---------------- Prompts ---------------- */

function Prompts({ s, set }: SectionProps) {
  const items: { key: keyof ModuleSettings["prompts"]; label: string }[] = [
    { key: "questionPlan", label: "Question plan" },
    { key: "interviewer", label: "Interviewer" },
    { key: "evaluation", label: "Evaluation" },
  ];
  const error = items.find((i) => s.prompts[i.key].trim().length < 20) ? "Each prompt needs at least 20 characters." : "";
  const [comparing, setComparing] = useState<keyof ModuleSettings["prompts"] | null>(null);
  return (
    <section className={cardCls}>
      <div className="flex items-center gap-2">
        <h2 className="text-base font-semibold">Prompts</h2>
        <InfoTip label="Placeholders you can use">{PROMPT_PLACEHOLDERS.join(", ")}</InfoTip>
      </div>
      <div className="mt-4 space-y-4">
        {items.map(({ key, label }) => (
          <Field key={key} label={label}>
            <textarea
              value={s.prompts[key]}
              maxLength={4000}
              onChange={(e) => set("prompts", { ...s.prompts, [key]: e.target.value })}
              className={textareaCls}
            />
            <span className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>{s.prompts[key].length}/4000</span>
              <span className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setComparing(key)}
                  disabled={s.prompts[key].trim().length < 20}
                  className="min-h-11 font-medium text-primary hover:underline disabled:text-muted-foreground disabled:no-underline sm:min-h-0"
                >
                  Compare
                </button>
                <button
                  type="button"
                  onClick={() => set("prompts", { ...s.prompts, [key]: DEFAULT_PROMPTS[key] })}
                  className="min-h-11 text-primary hover:underline sm:min-h-0"
                >
                  Reset to default
                </button>
              </span>
            </span>
          </Field>
        ))}
      </div>
      <Save error={error} payload={() => ({ section: "prompts", ...s.prompts })} />
      <InterviewPromptCompare key={comparing ?? "closed"} kind={comparing} prompt={comparing ? s.prompts[comparing] : ""} onClose={() => setComparing(null)} />
    </section>
  );
}

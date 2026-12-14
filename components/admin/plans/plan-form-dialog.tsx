"use client";

// Add / edit a subscription plan (admin). UI-first: onSave receives the values +
// the chosen status (draft vs active). Recommended is NOT set here — it's toggled
// from the card. Code is an auto slug of the name (locked once the plan exists).

import { ATS_LIMIT_MAX, ATS_PERIOD_LABELS, ATS_PERIODS, type AtsPeriod } from "@/lib/ats-reports/limits";
import { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/admin/ui/dialog";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Label } from "@/components/admin/ui/label";
import { RichText } from "@/components/admin/ui/rich-text";
import {
  ACCENTS,
  ACCENT_KEYS,
  type Plan,
  type PlanStatus,
  type Currency,
  type AccentKey,
} from "@/lib/admin/plans-model";
import { cn } from "@/lib/utils";
import { InfoTip } from "@/components/ui/info-tip";
import { TokenCount } from "@/components/admin/ui/token-count";
import { AI_TOKENS_MAX, DEFAULT_COST_PER_MTOK } from "@/lib/central-ai-model";

export interface PlanFormValues {
  name: string;
  code: string;
  description: string;
  accent: AccentKey;
  isFree: boolean;
  isDefault: boolean;
  freeDurationDays: number;
  monthlyPrice: number;
  yearlyPrice: number;
  currency: Currency;
  limitResumes: number | null;
  allowCustomPrompts: boolean;
  allowNotes: boolean;
  allowSalaryInsight: boolean;
  atsReportsLimit: number | null;
  atsReportsPeriod: AtsPeriod;
  aiInterviewsIncluded: number;
  aiInterviewsIncludedYearly: number;
  limitActiveLeads: number | null;
  aiTokensDaily: number | null;
  aiTokensMonthly: number | null;
  allowAiDrafts: boolean;
  allowAiEmailReading: boolean;
  prioritySupport: boolean;
  features: string[];
  showOnPricing: boolean;
  status: PlanStatus;
}

const selectCls =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

const slugify = (s: string) =>
  s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border p-4">
      <h4 className="mb-3 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{title}</h4>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function Field({
  label,
  hint,
  required,
  children,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <Label className="text-xs text-muted-foreground">
        {label}
        {required && <span className="text-destructive"> *</span>}
        {hint && <span className="font-normal"> {hint}</span>}
      </Label>
      {children}
    </label>
  );
}

export function PlanFormDialog({
  open,
  onOpenChange,
  plan,
  onSave,
  costPerMTok = DEFAULT_COST_PER_MTOK,
  interviewCostPaise = 0,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: Plan | null;
  onSave: (values: PlanFormValues) => Promise<{ ok: boolean; error?: string }>;
  /** Rupees per million tokens, from recent AI usage (lib/ai-rates.ts). */
  costPerMTok?: number;
  /** The most one AI interview can cost us, the voice included. */
  interviewCostPaise?: number;
}) {
  const editing = !!plan;
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [accent, setAccent] = useState<AccentKey>("indigo");
  const [isFree, setIsFree] = useState(false);
  const [isDefault, setIsDefault] = useState(false);
  const [freeDurationDays, setFreeDurationDays] = useState("14");
  const [monthlyPrice, setMonthlyPrice] = useState("0");
  const [yearlyPrice, setYearlyPrice] = useState("0");
  const [currency, setCurrency] = useState<Currency>("INR");
  const [resumesUnlimited, setResumesUnlimited] = useState(false);
  const [limitResumes, setLimitResumes] = useState("3");
  // AI mock interviews included (interview-prep spec D5).
  const [aiInterviewsIncluded, setAiInterviewsIncluded] = useState("0");
  const [aiInterviewsYearly, setAiInterviewsYearly] = useState("0");
  const [allowCustomPrompts, setAllowCustomPrompts] = useState(false);
  const [allowNotes, setAllowNotes] = useState(false);
  const [allowSalaryInsight, setAllowSalaryInsight] = useState(false);
  // ATS reports: a number, what it counts over, or unlimited.
  const [atsUnlimited, setAtsUnlimited] = useState(false);
  const [atsLimit, setAtsLimit] = useState("10");
  const [atsPeriod, setAtsPeriod] = useState<AtsPeriod>("day");
  const [leadsUnlimited, setLeadsUnlimited] = useState(true);
  const [limitActiveLeads, setLimitActiveLeads] = useState("50");
  // Central AI phase 1 (docs/central-ai/spec.md D11, D13): shown, not saved yet.
  const [aiDailyUnlimited, setAiDailyUnlimited] = useState(true);
  const [limitAiDaily, setLimitAiDaily] = useState("150000");
  const [aiTokensUnlimited, setAiTokensUnlimited] = useState(true);
  const [limitAiTokens, setLimitAiTokens] = useState("2200000");
  const [allowAiDrafts, setAllowAiDrafts] = useState(false);
  const [allowAiEmailReading, setAllowAiEmailReading] = useState(false);
  const [prioritySupport, setPrioritySupport] = useState(false);
  const [features, setFeatures] = useState<string[]>([""]);
  const [showOnPricing, setShowOnPricing] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Code is auto: tracks the name on add, frozen to the plan's code on edit.
  const code = editing ? (plan?.code ?? "") : slugify(name);

  useEffect(() => {
    if (!open) return;
    setName(plan?.name ?? "");
    setDescription(plan?.description ?? "");
    setAccent(plan?.accent ?? "indigo");
    setIsFree(plan?.isFree ?? false);
    setIsDefault(plan?.isDefault ?? false);
    setFreeDurationDays(String(plan?.freeDurationDays ?? 14));
    setMonthlyPrice(String(plan?.monthlyPrice ?? 0));
    setYearlyPrice(String(plan?.yearlyPrice ?? 0));
    setCurrency(plan?.currency ?? "INR");
    setResumesUnlimited(plan ? plan.limitResumes === null : false);
    setLimitResumes(String(plan?.limitResumes ?? 3));
    setAllowCustomPrompts(plan?.allowCustomPrompts ?? false);
    setAllowNotes(plan?.allowNotes ?? false);
    setAllowSalaryInsight(plan?.allowSalaryInsight ?? false);
    setAtsUnlimited(plan ? plan.atsReportsLimit === null : false);
    setAtsLimit(String(plan?.atsReportsLimit ?? 10));
    setAtsPeriod(plan?.atsReportsPeriod ?? "day");
    setAiInterviewsIncluded(String(plan?.aiInterviewsIncluded ?? 0));
    setAiInterviewsYearly(String(plan?.aiInterviewsIncludedYearly ?? 0));
    setLeadsUnlimited(plan ? plan.limitActiveLeads === null : true);
    setLimitActiveLeads(String(plan?.limitActiveLeads ?? 50));
    // A new plan starts with suggested AI limits (Free: 50,000 a day, 1 million
    // in total; paid: 150,000 a day, 2.2 million a month); blank = unlimited.
    setAiDailyUnlimited(plan ? plan.aiTokensDaily === null : false);
    setLimitAiDaily(String(plan?.aiTokensDaily ?? (plan?.isFree ? 50_000 : 150_000)));
    setAiTokensUnlimited(plan ? plan.aiTokensMonthly === null : false);
    setLimitAiTokens(String(plan?.aiTokensMonthly ?? (plan?.isFree ? 1_000_000 : 2_200_000)));
    setAllowAiDrafts(plan?.allowAiDrafts ?? false);
    setAllowAiEmailReading(plan?.allowAiEmailReading ?? false);
    setPrioritySupport(plan?.prioritySupport ?? false);
    setFeatures(plan && plan.features.length ? [...plan.features] : [""]);
    setShowOnPricing(plan?.showOnPricing ?? true);
    setError("");
  }, [open, plan]);

  function setFeature(i: number, v: string) {
    setFeatures((f) => f.map((x, idx) => (idx === i ? v : x)));
  }
  function addFeature() {
    setFeatures((f) => [...f, ""]);
  }
  function removeFeature(i: number) {
    setFeatures((f) => (f.length === 1 ? [""] : f.filter((_, idx) => idx !== i)));
  }

  async function submit(status: PlanStatus) {
    // Name (required) + a valid auto-code derived from it.
    if (!name.trim()) return setError("Name is required.");
    if (!code) return setError("Name must include at least one letter or number.");

    // Pricing — only for paid plans. 0 disables an interval; at least one required.
    const monthly = isFree ? 0 : Math.round(Number(monthlyPrice));
    const yearly = isFree ? 0 : Math.round(Number(yearlyPrice));
    if (!isFree) {
      if (!Number.isFinite(monthly) || !Number.isFinite(yearly) || monthly < 0 || yearly < 0)
        return setError("Enter valid prices (0 or more).");
      if (monthly === 0 && yearly === 0)
        return setError("Set a monthly or yearly price (0 disables an interval, but a paid plan needs at least one).");
    }

    // Free access duration — only for the free plan (0 = never expires).
    const freeDays = Math.round(Number(freeDurationDays));
    if (isFree && (!Number.isFinite(freeDays) || freeDays < 0))
      return setError("Enter a valid free access duration (0 or more days).");

    // Résumé limit — required unless Unlimited is ticked.
    let resumesLimit: number | null = null;
    if (!resumesUnlimited) {
      const n = Number(limitResumes);
      if (limitResumes.trim() === "" || !Number.isFinite(n) || n < 0)
        return setError("Enter a résumé upload limit, or check Unlimited.");
      resumesLimit = Math.round(n);
    }
    const parseLimit = (unlimited: boolean, raw: string): number | null | "bad" => {
      if (unlimited) return null;
      const n = Number(raw);
      return raw.trim() === "" || !Number.isFinite(n) || n < 0 ? "bad" : Math.round(n);
    };
    const leadsLimit = parseLimit(leadsUnlimited, limitActiveLeads);
    if (leadsLimit === "bad") return setError("Enter an active-leads limit, or check Unlimited.");
    const aiDaily = parseLimit(aiDailyUnlimited, limitAiDaily);
    if (aiDaily === "bad" || (aiDaily ?? 0) > AI_TOKENS_MAX) return setError("Enter the AI tokens per day as a whole number, or check Unlimited.");
    const aiMonthly = parseLimit(aiTokensUnlimited, limitAiTokens);
    if (aiMonthly === "bad" || (aiMonthly ?? 0) > AI_TOKENS_MAX)
      return setError(isFree ? "Enter the AI tokens in total as a whole number, or check Unlimited." : "Enter the AI tokens per month as a whole number, or check Unlimited.");
    const atsReports = atsUnlimited ? null : Number(atsLimit);
    if (atsReports !== null && (atsLimit.trim() === "" || !Number.isInteger(atsReports) || atsReports < 0 || atsReports > ATS_LIMIT_MAX))
      return setError("Enter the ATS reports from 0 to 1,000 (0 leaves them out), or check Unlimited.");
    const aiInterviews = Number(aiInterviewsIncluded);
    if (aiInterviewsIncluded.trim() === "" || !Number.isInteger(aiInterviews) || aiInterviews < 0 || aiInterviews > 100)
      return setError(isFree ? "Enter the AI mock interviews included, from 0 to 100." : "Enter the AI mock interviews a month, from 0 to 100.");
    const aiInterviewsYear = isFree ? 0 : Number(aiInterviewsYearly);
    if (!isFree && (aiInterviewsYearly.trim() === "" || !Number.isInteger(aiInterviewsYear) || aiInterviewsYear < 0 || aiInterviewsYear > 1000))
      return setError("Enter the AI mock interviews a year, from 0 to 1,000.");

    setError("");
    setBusy(true);
    const res = await onSave({
      name: name.trim(),
      code,
      description,
      accent,
      isFree,
      isDefault: isFree ? isDefault : false,
      freeDurationDays: isFree ? freeDays : 0,
      monthlyPrice: monthly,
      yearlyPrice: yearly,
      currency,
      limitResumes: resumesLimit,
      allowCustomPrompts,
      allowNotes,
      allowSalaryInsight,
      atsReportsLimit: atsReports,
      atsReportsPeriod: atsPeriod,
      aiInterviewsIncluded: aiInterviews,
      aiInterviewsIncludedYearly: aiInterviewsYear,
      limitActiveLeads: leadsLimit,
      aiTokensDaily: aiDaily,
      aiTokensMonthly: aiMonthly,
      allowAiDrafts,
      allowAiEmailReading,
      prioritySupport,
      features: features.map((f) => f.trim()).filter(Boolean),
      showOnPricing,
      status,
    });
    setBusy(false);
    if (res.ok) onOpenChange(false);
    else setError(res.error ?? "Couldn't save the plan.");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit plan" : "Add plan"}</DialogTitle>
        </DialogHeader>

        <div className="max-h-[68vh] space-y-4 overflow-y-auto pr-1">
          {/* Basics */}
          <Section title="Basics">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Name" required>
                {/* Letters, digits and spaces only. */}
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value.replace(/[^a-zA-Z0-9 ]/g, ""))}
                  placeholder="e.g. Pro"
                />
              </Field>
              <Field label="Code" hint="(auto)">
                <Input value={code} disabled placeholder="auto-generated" className="font-mono" />
              </Field>
            </div>
            <Field label="Description">
              <RichText value={description} onChange={setDescription} placeholder="Describe the plan…" />
            </Field>
          </Section>

          {/* Appearance */}
          <Section title="Header color">
            <div className="flex flex-wrap gap-2">
              {ACCENT_KEYS.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setAccent(k)}
                  aria-label={ACCENTS[k].label}
                  title={ACCENTS[k].label}
                  className={cn(
                    "size-8 rounded-full bg-gradient-to-br ring-offset-2 ring-offset-background transition",
                    ACCENTS[k].grad,
                    accent === k ? "ring-2 ring-foreground" : "hover:scale-110",
                  )}
                />
              ))}
            </div>
          </Section>

          {/* Free toggle */}
          <label className="flex items-start gap-2 rounded-xl border border-input bg-muted/30 p-3 text-sm">
            <input
              type="checkbox"
              checked={isFree}
              onChange={(e) => {
                setIsFree(e.target.checked);
                if (!e.target.checked) setIsDefault(false);
              }}
              className="mt-0.5 size-4 cursor-pointer rounded border-input accent-primary"
            />
            <span>
              This is the <span className="font-medium">Free (default)</span> plan
              <span className="block text-xs text-muted-foreground">
                Assigned on onboarding · no pricing. Multiple free plans are allowed, but exactly one stays active at a time.
              </span>
            </span>
          </label>

          {/* Pricing OR free duration */}
          {isFree ? (
            <Section title="Access">
              <Field label="Free access duration (days)" hint="(0 = never expires)">
                <Input
                  type="number"
                  min={0}
                  step={1}
                  value={freeDurationDays}
                  onChange={(e) => setFreeDurationDays(e.target.value)}
                  className="w-40"
                />
              </Field>
              <label className="flex items-start gap-2 rounded-lg border border-input bg-muted/20 p-3 text-sm">
                <input
                  type="checkbox"
                  checked={isDefault}
                  onChange={(e) => setIsDefault(e.target.checked)}
                  className="mt-0.5 size-4 cursor-pointer rounded border-input accent-primary"
                />
                <span>
                  Default plan for new sign-ups
                  <span className="block text-xs text-muted-foreground">
                    New users (self sign-up and admin-created) land on this plan. Only one plan can be
                    the default, so setting this unsets any other. Registration is disabled when no default
                    plan exists.
                  </span>
                </span>
              </label>
            </Section>
          ) : (
            <Section title="Pricing">
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Monthly price">
                  <Input type="number" min={0} step={1} value={monthlyPrice} onChange={(e) => setMonthlyPrice(e.target.value)} />
                </Field>
                <Field label="Yearly price">
                  <Input type="number" min={0} step={1} value={yearlyPrice} onChange={(e) => setYearlyPrice(e.target.value)} />
                </Field>
                <Field label="Currency">
                  <select className={selectCls} value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
                    <option value="INR">₹ INR</option>
                    <option value="USD">$ USD</option>
                  </select>
                </Field>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Set a price to <span className="font-medium">0</span> to disable that interval. A paid plan needs at least one.
              </p>
            </Section>
          )}

          {/* Limits */}
          <Section title="Limits">
            <LimitField
              label="Active leads"
              value={limitActiveLeads}
              onValue={setLimitActiveLeads}
              unlimited={leadsUnlimited}
              onUnlimited={setLeadsUnlimited}
            />
            <LimitField
              label="AI tokens per day"
              value={limitAiDaily}
              onValue={setLimitAiDaily}
              unlimited={aiDailyUnlimited}
              onUnlimited={setAiDailyUnlimited}
              wide
              hint={<AiTokensCost kind="day" tokens={aiDailyUnlimited ? null : Number(limitAiDaily)} monthlyPrice={0} isFree={isFree} costPerMTok={costPerMTok} />}
            />
            <LimitField
              label={isFree ? "AI tokens in total (whole free access)" : "AI tokens per month"}
              value={limitAiTokens}
              onValue={setLimitAiTokens}
              unlimited={aiTokensUnlimited}
              onUnlimited={setAiTokensUnlimited}
              wide
              hint={
                <AiTokensCost
                  kind="month"
                  tokens={aiTokensUnlimited ? null : Number(limitAiTokens)}
                  monthlyPrice={isFree ? 0 : Number(monthlyPrice)}
                  isFree={isFree}
                  costPerMTok={costPerMTok}
                />
              }
            />
            {!aiDailyUnlimited && !aiTokensUnlimited && Number(limitAiDaily) > Number(limitAiTokens) && (
              <p className="text-[11px] text-destructive">The daily limit is higher than the {isFree ? "total" : "monthly"} one, so it never applies.</p>
            )}
            {plan && (
              <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                Changes to AI tokens apply to new purchases
                <InfoTip label="About changing AI tokens">
                  People get this plan&apos;s AI tokens when they buy it, renew it or are given it. Anyone already on it
                  keeps the limits they bought until their current term ends.
                </InfoTip>
              </div>
            )}
            <Field label="Résumé uploads">
              <div className="flex items-center gap-3">
                <Input
                  type="number"
                  min={0}
                  step={1}
                  value={limitResumes}
                  onChange={(e) => setLimitResumes(e.target.value)}
                  disabled={resumesUnlimited}
                  className="w-28"
                />
                <label className="flex cursor-pointer items-center gap-1.5 text-sm">
                  <input
                    type="checkbox"
                    checked={resumesUnlimited}
                    onChange={(e) => setResumesUnlimited(e.target.checked)}
                    className="size-4 cursor-pointer rounded border-input accent-primary"
                  />
                  Unlimited
                </label>
              </div>
            </Field>
            <Field label="ATS reports">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <Input
                  type="number"
                  min={0}
                  max={ATS_LIMIT_MAX}
                  step={1}
                  value={atsLimit}
                  onChange={(e) => setAtsLimit(e.target.value)}
                  disabled={atsUnlimited}
                  aria-label="ATS reports"
                  className="w-24"
                />
                <select
                  value={atsPeriod}
                  onChange={(e) => setAtsPeriod(e.target.value as AtsPeriod)}
                  disabled={atsUnlimited}
                  aria-label="ATS reports counted"
                  className="h-9 min-w-0 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
                >
                  {ATS_PERIODS.map((p) => (
                    <option key={p} value={p}>
                      {ATS_PERIOD_LABELS[p]}
                    </option>
                  ))}
                </select>
                <PlanSwitch checked={atsUnlimited} onChange={setAtsUnlimited} label="Unlimited" />
                <InfoTip label="About ATS reports">
                  How many resumes someone on this plan can check, shown to buyers everywhere the plan is listed. 0 leaves
                  ATS reports out.{" "}
                  {isFree ? "In total means once ever, for the whole free access." : "In total counts within one paid term and starts again when they renew."}{" "}
                  Days and months follow Indian time. A change applies right away to everyone on the plan.
                </InfoTip>
              </div>
            </Field>
            <Field label="AI mock interviews included">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <label className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={aiInterviewsIncluded}
                    onChange={(e) => setAiInterviewsIncluded(e.target.value)}
                    aria-label={isFree ? "AI mock interviews included" : "AI mock interviews a month"}
                    className="w-24"
                  />
                  <span className="text-xs text-muted-foreground">{isFree ? "once ever" : "on monthly billing"}</span>
                </label>
                {!isFree && (
                  <label className="flex items-center gap-2">
                    <Input
                      type="number"
                      min={0}
                      max={1000}
                      step={1}
                      value={aiInterviewsYearly}
                      onChange={(e) => setAiInterviewsYearly(e.target.value)}
                      aria-label="AI mock interviews a year"
                      className="w-24"
                    />
                    <span className="text-xs text-muted-foreground">on yearly billing</span>
                  </label>
                )}
                <InfoTip label="About AI mock interviews included">
                  {isFree
                    ? "The free plan's interviews can be used once ever. Interviews beyond this are paid per minute."
                    : "A monthly subscriber gets the first number for each month they pay for; a yearly subscriber gets the second for the whole year. They can be used any time in that term, and unused ones end with it. Interviews beyond this are paid per minute."}
                </InfoTip>
              </div>
              {isFree ? (
                <InterviewsCost count={Number(aiInterviewsIncluded)} price={0} per="per user, once" eachPaise={interviewCostPaise} />
              ) : (
                <>
                  <InterviewsCost count={Number(aiInterviewsIncluded)} price={Number(monthlyPrice)} per="a month" eachPaise={interviewCostPaise} />
                  <InterviewsCost count={Number(aiInterviewsYearly)} price={Number(yearlyPrice)} per="a year" eachPaise={interviewCostPaise} />
                </>
              )}
            </Field>
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={allowCustomPrompts}
                onChange={(e) => setAllowCustomPrompts(e.target.checked)}
                className="size-4 cursor-pointer rounded border-input accent-primary"
              />
              Allow custom AI prompts on this plan
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={allowNotes}
                onChange={(e) => setAllowNotes(e.target.checked)}
                className="size-4 cursor-pointer rounded border-input accent-primary"
              />
              Notes (personal notepad)
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={allowSalaryInsight}
                onChange={(e) => setAllowSalaryInsight(e.target.checked)}
                className="size-4 cursor-pointer rounded border-input accent-primary"
              />
              AI salary insight on jobs
            </label>
            <PlanSwitch checked={allowAiDrafts} onChange={setAllowAiDrafts} label="AI outreach drafts" />
            <PlanSwitch checked={allowAiEmailReading} onChange={setAllowAiEmailReading} label="AI reads alerts from sites without a built-in reader" />
            <PlanSwitch checked={prioritySupport} onChange={setPrioritySupport} label="Priority support" />
          </Section>

          {/* Features */}
          <Section title="Features">
            <div className="space-y-2">
              {features.map((f, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Input value={f} onChange={(e) => setFeature(i, e.target.value)} placeholder={`Feature ${i + 1}`} />
                  <Button type="button" variant="outline" size="icon" aria-label="Remove feature" onClick={() => removeFeature(i)}>
                    <X />
                  </Button>
                </div>
              ))}
            </div>
            <Button type="button" variant="outline" size="sm" onClick={addFeature}>
              <Plus /> Add feature
            </Button>
          </Section>

          <Section title="Pricing page">
            <PlanSwitch checked={showOnPricing} onChange={setShowOnPricing} label="Show on the public pricing page (when active)" />
          </Section>

        </div>

        {error && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>
        )}

        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="outline" disabled={busy} onClick={() => submit("inactive")}>
            {isFree ? "Save" : "Save as draft"}
          </Button>
          {!isFree && (
            <Button disabled={busy} onClick={() => submit("active")}>Save &amp; activate</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PlanSwitch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 cursor-pointer rounded border-input accent-primary"
      />
      {label}
    </label>
  );
}

function LimitField({
  label,
  value,
  onValue,
  unlimited,
  onUnlimited,
  hint,
  wide,
}: {
  label: string;
  value: string;
  onValue: (v: string) => void;
  unlimited: boolean;
  onUnlimited: (v: boolean) => void;
  hint?: React.ReactNode;
  /** Room for large numbers (AI tokens). */
  wide?: boolean;
}) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-3">
        <Input type="number" min={0} step={1} value={value} onChange={(e) => onValue(e.target.value)} disabled={unlimited} className={wide ? "w-36" : "w-28"} />
        <PlanSwitch checked={unlimited} onChange={onUnlimited} label="Unlimited" />
      </div>
      {hint}
    </Field>
  );
}

/** The most a plan's AI interviews can cost: each one the longest, at the dearest level, the voice included. */
function InterviewsCost({ count, price, per, eachPaise }: { count: number; price: number; per: string; eachPaise: number }) {
  if (!(count > 0) || !(eachPaise > 0)) return null;
  const cost = (count * eachPaise) / 100;
  const fmt = (r: number) => `₹${r.toLocaleString("en-IN", { maximumFractionDigits: r < 10 ? 2 : 0 })}`;
  // After 18% GST and about 2.36% gateway fee, as for AI tokens below.
  const net = price / 1.18 - price * 0.0236;
  const share = net > 0 ? Math.round((cost / net) * 100) : 0;
  return (
    <p className={cn("mt-1.5 text-[11px]", share > 30 ? "text-destructive" : "text-muted-foreground")}>
      {count} {count === 1 ? "interview" : "interviews"} can cost up to {fmt(cost)} {per}
      {net > 0 ? `, ${share}% of the price after GST and fees` : ""} (the longest ones, with the voice).
    </p>
  );
}

/**
 * What a user who uses every token costs in AI, against what the plan earns
 * after GST and the payment gateway's fee (central AI D13), at the recent
 * cost per million tokens (or an estimate until there's enough usage).
 */
function AiTokensCost({
  tokens,
  monthlyPrice,
  isFree,
  kind,
  costPerMTok,
}: {
  tokens: number | null;
  monthlyPrice: number;
  isFree: boolean;
  costPerMTok: number;
  /** The per-day limit, the monthly limit, or a free plan's total. */
  kind: "day" | "month";
}) {
  if (tokens === null) {
    return (
      <p className="mt-1.5 text-[11px] text-muted-foreground">
        {kind === "day" ? "No daily limit; only the other limit applies." : "No cap. A heavy user could cost more in AI than the plan earns."}
      </p>
    );
  }
  if (!Number.isFinite(tokens) || tokens < 0) return null;
  const cost = (tokens / 1_000_000) * costPerMTok;
  const fmt = (r: number) => `₹${r.toLocaleString("en-IN", { maximumFractionDigits: r < 10 ? 2 : 0 })}`;
  if (kind === "day") {
    return <p className="mt-1.5 text-[11px] text-muted-foreground"><TokenCount value={tokens} /> tokens. At most about {fmt(cost)} of AI a day per user.</p>;
  }
  if (isFree || monthlyPrice <= 0) {
    return (
      <p className="mt-1.5 text-[11px] text-muted-foreground">
        <TokenCount value={tokens} /> tokens. At full use: about {fmt(cost)} of AI per user, once, for the whole free access.
      </p>
    );
  }
  // After 18% GST and about 2.36% gateway fee (2% + GST on it).
  const net = monthlyPrice / 1.18 - monthlyPrice * 0.0236;
  const share = net > 0 ? Math.round((cost / net) * 100) : 0;
  return (
    <p className={cn("mt-1.5 text-[11px]", share > 30 ? "text-destructive" : "text-muted-foreground")}>
      <TokenCount value={tokens} /> tokens. At full use: about {fmt(cost)} of AI a month, {share}% of the monthly price after GST and fees (at {fmt(costPerMTok)} per million tokens).
    </p>
  );
}

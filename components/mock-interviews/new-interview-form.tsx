"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bot,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  Circle,
  ClipboardPaste,
  Clock3,
  FileText,
  FileUp,
  Loader2,
  Lock,
  Rocket,
  SignalHigh,
  SignalLow,
  SignalMedium,
  Sparkles,
  Target,
  Upload,
  WandSparkles,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MarkdownEditor } from "@/components/ui/markdown-editor";
import { ChipInput } from "@/components/ui/chip-input";
import { InfoTip } from "@/components/ui/info-tip";
import { SearchSelect } from "@/components/ui/search-select";
import { toast } from "@/components/ui/toast";
import { CodeBox, useCouponCode } from "@/components/coupons/code-box";
import { useLeadDetail, useLeads, useResumes } from "@/lib/mock-store";
import { bookAiInterviewAction, suggestTopicsAction, updateAiBookingAction } from "@/actions/mock-interviews";
import { closeCheckoutAction, verifyCheckoutAction } from "@/actions/payments";
import { openRazorpay } from "@/lib/razorpay-checkout";
import type { AiCheckoutStart } from "@/lib/payments/ai-interview-orders";
import { BillingDetailsDialog } from "@/components/billing/billing-details-form";
import { getMyBillingAction, saveMyBillingAction } from "@/actions/billing-details";
import { EMPTY_BILLING, type BillingDetails } from "@/lib/invoices/billing-details";
import type { BookingSetup } from "@/lib/mock-interviews/data";
import {
  DEFAULT_TOPICS,
  DIFFICULTIES,
  DISCUSSION_CATEGORIES,
  INDUSTRIES,
  TOPIC_SUGGESTIONS,
  aiInterviewQuote,
  guessIndustry,
  longDate,
  allowanceLeft,
  plannedQuestions,
  rupees,
  type AllowanceState,
  type Difficulty,
  type PricingByDifficulty,
} from "@/lib/mock-interviews/model";
import { cn } from "@/lib/utils";
import { useMounted } from "@/lib/use-mounted";
import { mergeCreditsByType, type MyCredit } from "@/lib/mock-interviews/packages-model";
import { OTHER_FIELDS, OTHER_MAX, cleanOther, otherError } from "@/lib/other-answers-model";
import { scrollIntoMain } from "@/components/mock-interviews/scroll-into-main";
import { LeadPicker } from "@/components/mock-interviews/lead-picker";
import { CtaGlow, ctaClass } from "@/components/mock-interviews/cta";
import { categoryIcon } from "@/components/mock-interviews/category-icons";

// New AI interview (spec D10, D11). R1.2: the form validates on the client and
// "starts" a sample session; R1.5 wires the allowance, payment and the AI.

const LIMITS = { role: 100, paste: 20_000, minJd: 100, minResume: 300, topics: 10, fileMb: 5 };


type ResumeMode = "saved" | "upload" | "paste";
type JdMode = "lead" | "paste" | "general";

export interface FormOptions {
  categories: string[];
  /** Icon admin chose per kind; kinds left out get the default. */
  categoryIcons: Record<string, string>;
  durations: number[];
  minutesPerQuestion: number;
  wrapUpMinutes: number;
  pricing: PricingByDifficulty;
}

/** The credit that covers this exact level and length, soonest to expire (P3, P17). */
function soonestCredit(credits: MyCredit[], difficulty: Difficulty, durationMin: number): MyCredit | null {
  return credits.filter((c) => c.left > 0 && c.difficulty === difficulty && c.durationMin === durationMin).sort((a, b) => a.expiresAt.localeCompare(b.expiresAt))[0] ?? null;
}

export function NewInterviewForm({
  allowance,
  options,
  leadId: leadParam,
  resumeId: resumeParam,
  editing,
  credits = [],
  initialType,
}: {
  allowance: AllowanceState;
  options: FormOptions;
  leadId?: string;
  /** Unused AI interview package credits (spec P17–P18). */
  credits?: MyCredit[];
  /** Level and length to start on, e.g. from "Use a credit". */
  initialType?: { difficulty: Difficulty; durationMin: number };
  /** The resume picked on the lead it came from; preselected when it's one of theirs. */
  resumeId?: string;
  /** Editing a booking before it starts: difficulty and length stay as booked (D13c). */
  editing?: BookingSetup;
}) {
  const router = useRouter();
  const mounted = useMounted();
  const leads = useLeads();
  const resumes = useResumes();
  const leadId = leadParam ?? editing?.leadId ?? undefined;
  const fromLead = leadId ? leads.find((l) => l.id === leadId) : undefined;

  const [role, setRole] = useState(editing?.role ?? fromLead?.title ?? "");
  // Booking from a lead: guess the industry from its job description (roadmap item 9).
  const fromLeadDetail = useLeadDetail(fromLead?.id ?? "");
  const [guessedIndustry] = useState(() =>
    !editing && fromLead ? guessIndustry(`${fromLead.title}\n${fromLeadDetail?.jdText ?? ""}\n${fromLeadDetail?.aiSummary ?? ""}`) : null,
  );
  const [industry, setIndustry] = useState<string>(editing?.industry ?? guessedIndustry ?? "");
  const [industryGuessed, setIndustryGuessed] = useState(!!guessedIndustry);
  // Picking Other asks what they meant (admin Customers → Other answers).
  const [industryOther, setIndustryOther] = useState(editing?.industryOther ?? "");
  const [category, setCategory] = useState(editing?.category ?? "");
  const [difficulty, setDifficulty] = useState<Difficulty>(editing?.difficulty ?? initialType?.difficulty ?? "Medium");
  const [duration, setDuration] = useState<number>(
    editing?.durationMin ?? (initialType && options.durations.includes(initialType.durationMin) ? initialType.durationMin : options.durations.includes(30) ? 30 : options.durations[0]),
  );
  // An uploaded file isn't kept, only its text, so editing shows that text.
  // Booking from a lead: use the resume picked on it, if it's still one of theirs.
  const leadResumeId = resumeParam || fromLead?.resumeId;
  const leadResume = !editing && fromLead && leadResumeId ? resumes.find((r) => r.id === leadResumeId) : undefined;
  const [resumeMode, setResumeMode] = useState<ResumeMode>(
    editing ? (editing.resumeSource === "saved" ? "saved" : "paste") : resumes.length ? "saved" : "upload",
  );
  const [resumeId, setResumeId] = useState(
    editing?.resumeId ?? leadResume?.id ?? resumes.find((r) => r.isDefault)?.id ?? resumes[0]?.id ?? "",
  );
  const [file, setFile] = useState<File | null>(null);
  const [resumeText, setResumeText] = useState(editing?.resumeText ?? "");
  const [jdMode, setJdMode] = useState<JdMode>(
    editing ? (editing.jobDescriptionSource === "none" ? "general" : editing.jobDescriptionSource) : fromLead ? "lead" : "paste",
  );
  const [jdLeadId, setJdLeadId] = useState(editing?.jobDescriptionSource === "lead" ? (editing.leadId ?? "") : (fromLead?.id ?? ""));
  const [jdText, setJdText] = useState(editing?.jobDescription ?? "");
  const [topics, setTopics] = useState<string[]>(editing?.topics ?? []);
  // "Cover all topics" is the default: no topics sent, so the questions span the whole role.
  const [topicMode, setTopicMode] = useState<"all" | "pick">(editing?.topics?.length ? "pick" : "all");
  // "Suggest topics from this job": what was added and how it was found.
  const [suggesting, setSuggesting] = useState(false);
  const [suggestNote, setSuggestNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [starting, setStarting] = useState(false);
  // A paid booking needs billing details first (invoices spec I4): asked once, then booking carries on.
  const [askBilling, setAskBilling] = useState(false);
  const [billingInitial, setBillingInitial] = useState<BillingDetails>(EMPTY_BILLING);
  const fileRef = useRef<HTMLInputElement>(null);

  const resumeOptions = useMemo(
    () => resumes.map((r) => ({ value: r.id, label: r.isDefault ? `${r.label} (default)` : r.label })),
    [resumes],
  );
  const jdLead = useLeadDetail(jdLeadId);
  const jdLeadHasText = !!jdLead?.jdText?.trim();
  // Interview-stage leads first; every open lead is still pickable.
  const leadOptions = useMemo(
    () =>
      [...leads]
        .filter((l) => !["closed", "discarded"].includes(l.status))
        .sort((a, b) => Number(b.status === "interview") - Number(a.status === "interview")),
    [leads],
  );

  const questions = plannedQuestions(duration, options.minutesPerQuestion);
  const left = allowanceLeft(allowance);
  const pricing = options.pricing;
  const quote = aiInterviewQuote(duration, pricing[difficulty]);
  const price = quote.final;
  const included = left > 0;
  // Order of use (P17): plan allowance, then a package credit for this exact
  // level and length (soonest to expire), then pay.
  const credit = !included && !editing ? soonestCredit(credits, difficulty, duration) : null;
  // Each level and length once, even when it comes from several purchases.
  const otherCredits = !included && !editing && !credit ? mergeCreditsByType(credits) : [];
  // Every credit of the chosen type, across purchases (the summary counts them all).
  const typeLeft = credit ? credits.filter((c) => c.difficulty === credit.difficulty && c.durationMin === credit.durationMin).reduce((n, c) => n + c.left, 0) : 0;
  // Prices only matter for a new booking that isn't included or covered by a credit.
  const showPrices = !included && !credit && !editing;
  // "Have a code?" (coupons spec C16, C19): only used when the booking would be paid.
  const coupon = useCouponCode(editing ? null : { target: "ai_interviews", difficulty, durationMin: duration });
  const codeOk = showPrices ? coupon.ok : null;
  const finalPrice = codeOk ? codeOk.finalPaise : price;
  const codeNote = !showPrices && coupon.code ? `${included ? "Your plan covers" : "A credit covers"} this one, so ${coupon.code} stays unused.` : null;

  function validate(): Record<string, string> {
    const e: Record<string, string> = {};
    if (!role.trim()) e.role = "Enter the role you're interviewing for.";
    else if (role.length > LIMITS.role) e.role = `Keep it under ${LIMITS.role} characters.`;
    if (!industry) e.industry = "Pick an industry.";
    else if (industry === "Other") {
      const problem = otherError(industryOther, "interview_industry");
      if (problem) e.industry = problem;
    }
    if (!category) e.category = "Pick the kind of interview.";
    if (resumeMode === "saved" && !resumeId) e.resume = "Pick a saved resume, or upload or paste one.";
    if (resumeMode === "upload") {
      if (!file) e.resume = "Choose a PDF or Word (.docx) file.";
      else if (file.size > LIMITS.fileMb * 1024 * 1024) e.resume = `The file is over ${LIMITS.fileMb} MB.`;
    }
    if (resumeMode === "paste" && resumeText.trim().length < LIMITS.minResume)
      e.resume = `Paste your full resume (at least ${LIMITS.minResume} characters).`;
    if (jdMode === "lead") {
      if (!jdLeadId) e.jd = "Pick a lead.";
      else if (!jdLeadHasText) e.jd = "This lead has no job description saved. Paste one instead, or open the lead and add it.";
    }
    if (jdMode === "paste" && jdText.trim().length < LIMITS.minJd)
      e.jd = `Paste the job description (at least ${LIMITS.minJd} characters), or choose General preparation.`;
    return e;
  }

  // The lead whose job description the topics come from.
  const topicLeadId = jdMode === "lead" && jdLeadId ? jdLeadId : (fromLead?.id ?? "");

  async function suggestTopics() {
    if (!topicLeadId) return;
    setSuggesting(true);
    try {
      const r = await suggestTopicsAction(topicLeadId, category);
      if (!r.ok) {
        toast.error("No suggestions", r.error);
        return;
      }
      const next = [...topics];
      for (const t of r.topics) if (next.length < LIMITS.topics && !next.some((x) => x.toLowerCase() === t.toLowerCase())) next.push(t);
      const added = next.length - topics.length;
      setTopics(next);
      setTopicMode("pick");
      const how = r.source === "ai" ? "with AI" : "by matching its keywords";
      setSuggestNote(
        added
          ? `Added ${added} ${added === 1 ? "topic" : "topics"} from the job description, ${how}. Remove any you don't want.`
          : "Those topics are already in your list.",
      );
    } catch {
      toast.error("No suggestions", "Something went wrong. Try again in a moment.");
    } finally {
      setSuggesting(false);
    }
  }

  function start() {
    const e = validate();
    setErrors(e);
    const first = Object.keys(e)[0];
    if (first) {
      scrollIntoMain(document.getElementById(`field-${first}`));
      return;
    }
    // The server decides what covers it (plan, then a package credit, then paying, P17).
    void submit();
  }

  // Books (spending the allowance) or saves the edit, then lands on the
  // bookings list with the booking highlighted (D13a). Paying for one outside
  // the allowance arrives with R1.5.
  async function submit() {
    setStarting(true);
    const form = new FormData();
    form.set(
      "setup",
      JSON.stringify({
        role: role.trim(),
        industry,
        industryOther: industry === "Other" ? cleanOther(industryOther) : "",
        category,
        difficulty,
        durationMin: duration,
        topics: topicMode === "pick" ? topics : [],
        leadId: leadId && fromLead ? leadId : null,
        resumeMode,
        resumeId: resumeMode === "saved" ? resumeId || null : null,
        resumeText: resumeMode === "paste" ? resumeText : "",
        jdMode,
        jdLeadId: jdMode === "lead" ? jdLeadId || null : null,
        jdText: jdMode === "paste" ? jdText : "",
        // Only a code that applies, and only when the booking would be paid (C19).
        ...(!editing && codeOk && coupon.code ? { couponCode: coupon.code } : {}),
      }),
    );
    if (resumeMode === "upload" && file) form.set("file", file);
    try {
      const r = editing ? await updateAiBookingAction(editing.id, form) : await bookAiInterviewAction(form);
      if (!r.ok) {
        if ("needsBilling" in r && r.needsBilling) {
          setBillingInitial((await getMyBillingAction().catch(() => null)) ?? EMPTY_BILLING);
          setAskBilling(true);
          setStarting(false);
          return;
        }
        if (r.field === "coupon") {
          coupon.fail(r.error);
          toast.error("Code not applied", r.error);
        } else if (r.field) {
          setErrors({ [r.field]: r.error });
          scrollIntoMain(document.getElementById(`field-${r.field}`));
        } else toast.error(editing ? "Not saved" : "Not booked", r.error);
        setStarting(false);
        return;
      }
      if (editing) {
        toast.success("Changes saved", "Your booking keeps its difficulty and length.");
        router.push("/mock-interviews/ai");
      } else if (r.checkout) {
        await pay(r.id, r.checkout);
      } else router.push(`/mock-interviews/ai?booked=${r.id}`);
    } catch {
      toast.error("Something went wrong", "Check your connection and try again.");
      setStarting(false);
    }
  }

  // Outside the allowance: Razorpay checkout, then the server checks the payment
  // with Razorpay before the booking counts (the browser only passes the ids).
  async function pay(id: string, c: AiCheckoutStart) {
    const outcome = await openRazorpay({
      key: c.keyId,
      orderId: c.gatewayOrderId,
      amount: c.amount,
      currency: c.currency,
      name: c.merchantName,
      description: c.description,
      prefill: c.prefill,
      onFailedAttempt: (reason) => void closeCheckoutAction({ orderId: c.orderId, outcome: "failed", reason }),
    });
    if (outcome.kind !== "success") {
      void closeCheckoutAction({ orderId: c.orderId, outcome: outcome.kind === "load-error" ? "failed" : "cancelled", ...(outcome.kind === "load-error" ? { reason: "The payment window didn't load" } : {}) });
      toast.info(outcome.kind === "load-error" ? "The payment window didn't open" : "Payment not made", "Nothing was booked. You can try again whenever you like.");
      setStarting(false);
      return;
    }
    const res = await verifyCheckoutAction({
      orderId: c.orderId,
      razorpayOrderId: outcome.orderId,
      razorpayPaymentId: outcome.paymentId,
      razorpaySignature: outcome.signature,
    });
    if (!res.ok) {
      toast.error("Payment not confirmed yet", res.error);
      setStarting(false);
      return;
    }
    toast.success("Paid and booked", "Your invoice is on its way by email.");
    router.push(`/mock-interviews/ai?booked=${id}`);
  }

  // After the first Start, errors update as fields are fixed.
  const shownErrors = Object.keys(errors).length > 0;
  useEffect(() => {
    if (shownErrors) setErrors(validate());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, industry, industryOther, category, resumeMode, resumeId, file, resumeText, jdMode, jdLeadId, jdText, jdLeadHasText]);

  const err = (k: string) =>
    errors[k] ? (
      <p className="text-xs text-destructive" role="alert">
        {errors[k]}
      </p>
    ) : null;

  // What's still missing, without showing errors before the first Start.
  const problems = validate();
  const checklist = [
    { key: "role", label: "Role" },
    { key: "industry", label: "Industry" },
    { key: "category", label: "Kind of interview" },
    { key: "resume", label: "Resume" },
    { key: "jd", label: "Job description" },
  ].map((c) => ({ ...c, done: !problems[c.key] }));
  const readyCount = checklist.filter((c) => c.done).length;
  const stepDone = {
    interview: !problems.role && !problems.industry && !problems.category,
    job: !problems.resume && !problems.jd,
    topics: topicMode === "all" || topics.length > 0,
  };
  const startLabel = editing ? "Save changes" : included ? "Book interview" : credit ? "Book with a credit" : codeOk?.free ? "Book free with a code" : `Pay ${rupees(finalPrice)} and book`;

  return (
    <div className="mx-auto max-w-6xl space-y-4 pb-20 lg:pb-0">
      <Link
        href="/mock-interviews/ai" title="Back to AI mock interviews" aria-label="Back to AI mock interviews"
        className="inline-flex min-h-11 items-center gap-1 text-xs text-muted-foreground hover:text-foreground sm:min-h-0"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        Back
      </Link>

      {/* Hero */}
      <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="flex flex-col gap-4 bg-gradient-to-r from-primary/12 via-violet-500/8 to-transparent p-4 sm:flex-row sm:items-center md:p-5">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-violet-600 text-white shadow-sm">
            <Bot className="size-6" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold tracking-tight">{editing ? "Edit your booking" : "Set up your interview"}</h1>
          </div>
          <div className="w-full shrink-0 sm:w-44">
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-medium">Ready</span>
              <span className="tabular-nums text-muted-foreground">
                {readyCount} of {checklist.length}
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div
                className={cn(
                  "h-full rounded-full transition-[width] duration-300",
                  readyCount === checklist.length ? "bg-emerald-500" : "bg-gradient-to-r from-primary to-violet-500",
                )}
                style={{ width: `${(readyCount / checklist.length) * 100}%` }}
              />
            </div>
          </div>
        </div>
        {fromLead && (
          <p className="flex items-start gap-2 border-t bg-primary/5 px-4 py-2.5 text-sm md:px-5">
            <Briefcase className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <span>
              Filled in from your lead <span className="font-medium">{fromLead.title}</span> at {fromLead.company}
              {leadResume ? (
                <>
                  , with the resume you picked for it (<span className="font-medium">{leadResume.label}</span>)
                </>
              ) : null}
              . Change anything you like.
            </span>
          </p>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
        <div className="min-w-0 space-y-4">
          {/* ---- Step 1: the interview ---- */}
          <Step n={1} title="The interview" done={stepDone.interview}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div id="field-role" className="space-y-1.5">
                <label htmlFor="mi-role" className="block text-sm font-medium">
                  Role you&apos;re interviewing for
                </label>
                <div className="relative">
                  <Briefcase className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                  <Input
                    id="mi-role"
                    value={role}
                    maxLength={LIMITS.role}
                    onChange={(e) => setRole(e.target.value)}
                    placeholder="e.g. Technical Project Manager"
                    aria-invalid={!!errors.role}
                    className="h-11 pl-9 sm:h-10"
                  />
                </div>
                {err("role")}
              </div>
              <div id="field-industry" className="space-y-1.5">
                <label htmlFor="mi-industry" className="block text-sm font-medium">
                  Industry
                </label>
                <SearchSelect
                  id="mi-industry"
                  value={industry}
                  onChange={(v) => {
                    setIndustry(v);
                    setIndustryGuessed(false);
                    // Straight to the box that asks which one.
                    if (v === "Other") setTimeout(() => document.getElementById("mi-industry-other")?.focus(), 0);
                  }}
                  options={INDUSTRIES}
                  placeholder="Pick or search"
                  icon={Building2}
                  invalid={!!errors.industry}
                  emptyText="No industry matches that. Pick Other and type yours in."
                />
                {industry === "Other" && (
                  <>
                    <label htmlFor="mi-industry-other" className="sr-only">
                      {OTHER_FIELDS.interview_industry.ask}
                    </label>
                    <Input
                      id="mi-industry-other"
                      value={industryOther}
                      maxLength={OTHER_MAX}
                      onChange={(e) => setIndustryOther(e.target.value)}
                      placeholder={OTHER_FIELDS.interview_industry.ask}
                      aria-invalid={!!errors.industry}
                      aria-required
                      className="h-11 sm:h-10"
                    />
                  </>
                )}
                {industryGuessed && industry === guessedIndustry && (
                  <p className="text-xs text-muted-foreground">Guessed from the job description. Change it if that&apos;s not right.</p>
                )}
                {err("industry")}
              </div>
            </div>

            <fieldset id="field-category" className="space-y-2">
              <legend className="mb-2 flex items-center gap-1 text-sm font-medium">
                Kind of interview
                <InfoTip label="About Coding and System design">
                  Coding and System design are discussion interviews: you explain your approach in words. There&apos;s no code
                  editor.
                </InfoTip>
              </legend>
              <div
                className={cn(
                  "grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4",
                  errors.category && "rounded-xl ring-2 ring-destructive/40 ring-offset-2",
                )}
              >
                {options.categories.map((c) => {
                  const Icon = categoryIcon(c, options.categoryIcons);
                  const on = category === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setCategory(c)}
                      className={cn(
                        "flex min-h-14 min-w-0 items-center gap-1.5 rounded-xl border px-2.5 py-2 text-left text-[13px] sm:gap-2.5 sm:px-3 sm:text-sm transition-all focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                        on
                          ? "border-primary bg-primary/5 shadow-sm ring-1 ring-primary/30"
                          : "bg-white/60 hover:-translate-y-px hover:border-primary/40 hover:shadow-sm motion-reduce:hover:translate-y-0",
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-7 shrink-0 items-center justify-center rounded-lg transition-colors sm:size-8",
                          on ? "bg-gradient-to-br from-primary to-violet-600 text-white" : "bg-muted text-muted-foreground",
                        )}
                      >
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0">
                        <span className={cn("block leading-tight break-words", on && "font-semibold text-primary")}>{c}</span>
                        {(DISCUSSION_CATEGORIES as readonly string[]).includes(c) && <span className="text-[10px] text-muted-foreground">Discussion</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
              {err("category")}
            </fieldset>

            <fieldset className="space-y-2">
              <legend className="mb-2 flex items-center gap-2 text-sm font-medium">
                Difficulty
                {editing && <LockedNote />}
              </legend>
              <div className="grid grid-cols-3 gap-2">
                {DIFFICULTIES.map((d) => {
                  const p = pricing[d];
                  const t = DIFFICULTY_TONE[d];
                  const on = difficulty === d;
                  const Icon = t.icon;
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setDifficulty(d)}
                      disabled={!!editing && !on}
                      className={cn(
                        "flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-xl border px-2 py-2 text-sm transition-all disabled:cursor-not-allowed disabled:opacity-45 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                        on ? cn(t.on, "shadow-sm") : "bg-white/60 hover:border-slate-300",
                      )}
                    >
                      <Icon className={cn("size-5", on ? t.icon_on : "text-muted-foreground")} aria-hidden />
                      <span className={cn("font-semibold", on && t.text)}>{d}</span>
                      {/* Price per minute only matters when the interview isn't included. */}
                      {showPrices && (
                        <span className="flex flex-wrap items-center justify-center gap-1 text-[11px] text-muted-foreground">
                          {rupees(p.ratePerMinutePaise)}/min
                          {p.discountOn && p.discountPercent > 0 && (
                            <span className="rounded-full bg-emerald-100 px-1.5 text-[10px] font-semibold text-emerald-800">
                              {p.discountPercent}% off
                            </span>
                          )}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className="space-y-2">
              <legend className="mb-2 flex items-center gap-1 text-sm font-medium">
                Length
                {editing && <LockedNote />}
                <InfoTip label="About the length">
                  The interviewer plans its questions to fit the time you pick. If time runs out mid-answer, it takes up to{" "}
                  {options.wrapUpMinutes} more minutes to wrap up.
                </InfoTip>
              </legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {options.durations.map((m) => {
                  const on = duration === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setDuration(m)}
                      disabled={!!editing && !on}
                      className={cn(
                        "flex min-h-16 flex-col items-center justify-center rounded-xl border px-2 py-2 transition-all disabled:cursor-not-allowed disabled:opacity-45 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                        on ? "border-primary bg-primary/5 shadow-sm ring-1 ring-primary/30" : "bg-white/60 hover:border-primary/40",
                      )}
                    >
                      <span className={cn("flex items-center gap-1 text-base font-semibold", on && "text-primary")}>
                        <Clock3 className="size-4" aria-hidden />
                        {m} min
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        up to {plannedQuestions(m, options.minutesPerQuestion)} questions
                      </span>
                      {showPrices && (
                        <span className="text-[11px] font-semibold">{rupees(aiInterviewQuote(m, pricing[difficulty]).final)}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </Step>

          {/* ---- Step 2: you and the job ---- */}
          <Step n={2} title="You and the job" done={stepDone.job}>
            <fieldset id="field-resume" className="space-y-2">
              <legend className="mb-2 flex items-center gap-2 text-sm font-medium">
                <FileText className="size-4 text-primary" aria-hidden />
                Your resume
              </legend>
              <Segmented
                value={resumeMode}
                onChange={(v) => setResumeMode(v as ResumeMode)}
                options={[
                  { value: "saved", label: "Saved", icon: FileText },
                  { value: "upload", label: "Upload", icon: FileUp },
                  { value: "paste", label: "Paste text", icon: ClipboardPaste },
                ]}
              />
              {resumeMode === "saved" &&
                (resumes.length ? (
                  <SearchSelect
                    value={resumeId}
                    onChange={setResumeId}
                    options={resumeOptions}
                    placeholder="Pick or search your resumes"
                    icon={FileText}
                    ariaLabel="Saved resume"
                    invalid={!!errors.resume}
                    emptyText="No saved resume matches that."
                  />
                ) : (
                  <p className="text-xs text-muted-foreground">
                    You haven&apos;t saved a resume yet. Upload one here, or add it in{" "}
                    <Link href="/settings?tab=resumes" className="text-primary hover:underline">
                      Settings → Resumes
                    </Link>
                    .
                  </p>
                ))}
              {resumeMode === "upload" && (
                <div>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="sr-only"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  />
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className={cn(
                      "flex w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-5 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                      file ? "border-emerald-300 bg-emerald-50/60" : "border-primary/25 bg-primary/5 hover:border-primary/50",
                    )}
                  >
                    {file ? (
                      <>
                        <CheckCircle2 className="size-6 text-emerald-600" aria-hidden />
                        <span className="font-medium">{file.name}</span>
                        <span className="text-xs text-muted-foreground">Tap to choose another file</span>
                      </>
                    ) : (
                      <>
                        <Upload className="size-6 text-primary" aria-hidden />
                        <span className="font-medium">Choose your resume</span>
                        <span className="text-xs text-muted-foreground">
                          PDF or Word, up to {LIMITS.fileMb} MB. Used for this interview only.
                        </span>
                      </>
                    )}
                  </button>
                </div>
              )}
              {resumeMode === "paste" && (
                <MarkdownEditor
                  value={resumeText}
                  onChange={(v) => setResumeText(v.slice(0, LIMITS.paste))}
                  placeholder="Paste the text of your resume"
                  className="min-h-36"
                  ariaLabel="Resume text"
                />
              )}
              {err("resume")}
            </fieldset>

            <fieldset id="field-jd" className="space-y-2">
              <legend className="mb-2 flex items-center gap-2 text-sm font-medium">
                <Target className="size-4 text-primary" aria-hidden />
                Job description
              </legend>
              <Segmented
                value={jdMode}
                onChange={(v) => setJdMode(v as JdMode)}
                options={[
                  { value: "lead", label: "From a lead", icon: Briefcase },
                  { value: "paste", label: "Paste it", icon: ClipboardPaste },
                  { value: "general", label: "General preparation", icon: Sparkles },
                ]}
              />
              {jdMode === "lead" &&
                (leadOptions.length ? (
                  <>
                    <LeadPicker leads={leadOptions} value={jdLeadId} onChange={setJdLeadId} invalid={!!errors.jd} />
                    {jdLeadId && (
                      <p className={cn("text-xs", jdLeadHasText ? "text-muted-foreground" : "text-amber-700")}>
                        {jdLeadHasText ? (
                          <span className="inline-flex items-center gap-1">
                            <CheckCircle2 className="size-3.5 text-emerald-600" aria-hidden />
                            The job description saved on this lead will be used.
                          </span>
                        ) : (
                          "No job description is saved on this lead."
                        )}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground">You don&apos;t have any open leads. Paste the job description instead.</p>
                ))}
              {jdMode === "paste" && (
                <MarkdownEditor
                  value={jdText}
                  onChange={(v) => setJdText(v.slice(0, LIMITS.paste))}
                  placeholder="Paste the job description"
                  className="min-h-36"
                  ariaLabel="Job description"
                />
              )}
              {jdMode === "general" && (
                <p className="text-xs text-muted-foreground">Questions will cover the role in general. Paste the job description for questions about that exact job.</p>
              )}
              {err("jd")}
            </fieldset>
          </Step>

          {/* ---- Step 3: topics ---- */}
          <Step n={3} title="Topics to cover" done={stepDone.topics}>
            <div id="field-topics" className="space-y-2">
              <Segmented
                value={topicMode}
                onChange={(v) => setTopicMode(v as "all" | "pick")}
                options={[
                  { value: "all", label: "Cover all topics", icon: Sparkles },
                  { value: "pick", label: "Choose topics", icon: Target },
                ]}
              />
              {topicLeadId && (
                <div className="flex flex-col gap-1.5 rounded-lg border border-dashed border-primary/30 bg-primary/5 p-2.5 sm:flex-row sm:items-center">
                  {/* The button says what it does; the note only reports a result. */}
                  <p className="min-w-0 flex-1 text-xs text-muted-foreground">{suggestNote}</p>
                  <Button type="button" variant="outline" size="lg" disabled={suggesting} onClick={suggestTopics} className="shrink-0 bg-background">
                    {suggesting ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <WandSparkles className="size-4" aria-hidden />}
                    {suggesting ? "Suggesting…" : "Suggest topics from this job"}
                  </Button>
                </div>
              )}
              {topicMode === "pick" && (
                <>
                  <ChipInput
                    value={topics}
                    onChange={setTopics}
                    max={LIMITS.topics}
                    suggestions={TOPIC_SUGGESTIONS[category] ?? DEFAULT_TOPICS}
                    placeholder="Type a topic and press Enter"
                    ariaLabel="Topics to cover"
                  />
                  <p className="text-xs text-muted-foreground">Each one will come up.</p>
                </>
              )}
            </div>
          </Step>
        </div>

        {/* ---- Summary ---- */}
        <aside className="lg:sticky lg:top-0" aria-label="Your interview">
          <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
            <div className="bg-gradient-to-br from-primary to-violet-600 p-4 text-white">
              <p className="text-[11px] font-semibold tracking-wide text-white/75 uppercase">Your interview</p>
              <p className="mt-1 line-clamp-2 text-base font-semibold">{role.trim() || "Role not set yet"}</p>
              <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                {[category || "Kind not set", difficulty, `${duration} min`].map((t) => (
                  <span key={t} className="rounded-md bg-white/15 px-1.5 py-0.5">
                    {t}
                  </span>
                ))}
              </div>
            </div>

            <dl className="grid grid-cols-2 divide-x border-b text-center">
              <div className="p-3">
                <dt className="text-[11px] text-muted-foreground">Questions</dt>
                <dd className="text-lg font-semibold tabular-nums">~{questions}</dd>
              </div>
              <div className="p-3">
                <dt className="text-[11px] text-muted-foreground">Cost</dt>
                <dd className="text-lg font-semibold">
                  {editing ? (
                    <span className="text-emerald-700">Booked</span>
                  ) : included ? (
                    <span className="text-emerald-700">Included</span>
                  ) : credit ? (
                    <span className="text-emerald-700">1 credit</span>
                  ) : (
                    codeOk?.free ? (
                      <span className="text-emerald-700">Free with a code</span>
                    ) : (
                    <span className="inline-flex flex-wrap items-baseline justify-center gap-1.5">
                      {(quote.percent > 0 || codeOk) && <s className="text-xs font-normal text-muted-foreground">{rupees(codeOk ? price : quote.full)}</s>}
                      {rupees(finalPrice)}
                    </span>
                    )
                  )}
                </dd>
              </div>
            </dl>

            <div className="space-y-3 p-4">
              {/* Included on a plan: Cost already says "Included", so no line. */}
              {(editing || !included || allowance.kind === "free") && (
              <p className="text-xs text-muted-foreground">
                {editing ? (
                  "Already booked. Saving changes costs nothing."
                ) : included ? (
                  allowance.kind === "free" ? (
                    "Uses your one free AI interview."
                  ) : null
                ) : credit ? (
                  <>
                    Uses 1 of your {typeLeft} {typeLeft === 1 ? "credit" : "credits"} for {credit.difficulty} · {credit.durationMin} min, from {credit.packageName}
                    {mounted ? `, valid until ${longDate(credit.expiresAt)}` : ""}.
                  </>
                ) : (
                  <>
                    {duration} minutes at {rupees(pricing[difficulty].ratePerMinutePaise)} a minute
                    {quote.percent > 0 && (
                      <span className="ml-1 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                        {quote.percent}% off
                      </span>
                    )}
                  </>
                )}
              </p>
              )}

              {!editing && (
                <CodeBox coupon={coupon} offLabel={codeOk && !codeOk.free ? `−${rupees(codeOk.discountPaise)}` : undefined} note={codeNote} />
              )}

              <ul className="space-y-1.5" aria-label="What's ready">
                {checklist.map((c) => (
                  <li key={c.key} className="flex items-center gap-2 text-sm">
                    {c.done ? (
                      <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden />
                    ) : (
                      <Circle className="size-4 shrink-0 text-muted-foreground/40" aria-hidden />
                    )}
                    <span className={cn(!c.done && "text-muted-foreground")}>{c.label}</span>
                    <span className="sr-only">{c.done ? "ready" : "not ready yet"}</span>
                  </li>
                ))}
              </ul>

              <CtaGlow pulse={!starting} className="hidden w-full lg:inline-flex">
                <button type="button" className={ctaClass({ full: true })} onClick={start} disabled={starting}>
                  {starting ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> : <Rocket aria-hidden />}
                  {startLabel}
                </button>
              </CtaGlow>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Your answers are processed by an AI service to produce your feedback.
              </p>
              {otherCredits.length > 0 && (
                <div className="rounded-lg border border-primary/25 bg-primary/5 p-2.5 text-xs">
                  <p className="font-medium">Use a credit instead:</p>
                  <ul className="mt-1.5 flex flex-wrap gap-1.5">
                    {otherCredits.map((c) => (
                      <li key={`${c.difficulty}-${c.durationMin}`}>
                        <button
                          type="button"
                          onClick={() => {
                            setDifficulty(c.difficulty);
                            setDuration(c.durationMin);
                          }}
                          className="inline-flex min-h-9 items-center rounded-md border bg-card px-2 font-medium hover:border-primary/50 hover:text-primary"
                        >
                          {c.difficulty} · {c.durationMin} min ({c.left})
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {!editing && !included && !credit && !codeOk?.free && (
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  A paid interview can&apos;t be refunded, even if you don&apos;t use it before it expires.{" "}
                  <a href="/refunds" target="_blank" rel="noopener" className="underline underline-offset-2 hover:text-foreground">
                    Refund policy
                  </a>
                </p>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Phones and tablets: the start button stays in reach (right padding keeps it clear of the help bubble). */}
      <div className="sticky bottom-0 z-10 -mx-1 flex items-center gap-3 rounded-2xl border bg-card/95 p-3 pr-[4.75rem] shadow-md backdrop-blur sm:pr-[5.25rem] lg:hidden">
        {/* Phones: the button takes the bar (the price is in its label, the count at the top of the form). */}
        <div className="hidden min-w-0 flex-1 sm:block">
          <p className="text-[11px] text-muted-foreground">
            {readyCount} of {checklist.length} ready · ~{questions} questions
          </p>
          <p className="truncate text-sm font-semibold">{editing ? "Already booked" : included ? "Included in your plan" : credit ? "Uses 1 credit" : codeOk?.free ? "Free with a code" : rupees(finalPrice)}</p>
        </div>
        <CtaGlow pulse={!starting} className="flex-1 sm:flex-none sm:shrink-0">
          <button type="button" className={cn(ctaClass({ size: "md" }), "w-full sm:w-auto")} onClick={start} disabled={starting}>
            {starting ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> : <Rocket aria-hidden />}
            {startLabel}
          </button>
        </CtaGlow>
      </div>
      <BillingDetailsDialog
        open={askBilling}
        onOpenChange={setAskBilling}
        initial={billingInitial}
        reason="checkout"
        submitLabel="Save and continue to pay"
        onSave={async (d) => {
          const r = await saveMyBillingAction(d);
          if (!r.ok) return r.error;
          setAskBilling(false);
          void submit();
          return null;
        }}
      />
    </div>
  );
}

/** Difficulty colors: green, amber, red, always with the word and a signal icon. */
const DIFFICULTY_TONE: Record<Difficulty, { on: string; text: string; icon: LucideIcon; icon_on: string }> = {
  Easy: { on: "border-emerald-400 bg-emerald-50 ring-1 ring-emerald-300", text: "text-emerald-800", icon: SignalLow, icon_on: "text-emerald-600" },
  Medium: { on: "border-amber-400 bg-amber-50 ring-1 ring-amber-300", text: "text-amber-800", icon: SignalMedium, icon_on: "text-amber-600" },
  Hard: { on: "border-rose-400 bg-rose-50 ring-1 ring-rose-300", text: "text-rose-800", icon: SignalHigh, icon_on: "text-rose-600" },
};

function LockedNote() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
      <Lock className="size-3" aria-hidden />
      Set when you booked
    </span>
  );
}

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-2xl border bg-card p-4 shadow-sm md:p-5">
      <h2 className="flex items-center gap-2.5 text-base font-semibold">
        <span
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white transition-colors",
            done ? "bg-emerald-500" : "bg-gradient-to-br from-primary to-violet-600",
          )}
          aria-hidden
        >
          {done ? <Check className="size-4" /> : n}
        </span>
        {title}
        {done && <span className="text-xs font-medium text-emerald-700">Done</span>}
      </h2>
      {children}
    </section>
  );
}

function Segmented({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string; icon: LucideIcon }[];
}) {
  return (
    <div
      role="radiogroup"
      className="grid gap-1 rounded-xl bg-muted/60 p-1 sm:inline-grid"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map(({ value: v, label, icon: Icon }) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn(
            "flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-colors sm:min-h-9 sm:px-3",
            value === v ? "bg-card text-primary shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon className="size-3.5 shrink-0" aria-hidden />
          <span className="text-center leading-tight">{label}</span>
        </button>
      ))}
    </div>
  );
}

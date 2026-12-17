"use client";

// The resume check on the public page (docs/ats-reports/spec.md, P1–P5). What it
// says it found is real: the checks that need no AI run on the server as soon as
// the form is sent, and the same points are in the full report. The AI part runs
// after the visitor has an account.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, CheckCircle2, CircleCheck, ClipboardPaste, FileText, FileUp, ListChecks, Loader2, ScanSearch, Target, Upload, type LucideIcon } from "lucide-react";
import { ACTION_BUTTON_BG, Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MarkdownEditor } from "@/components/ui/markdown-editor";
import { useRecaptcha } from "@/components/auth/use-recaptcha";
import { readPublicJobFileAction, submitPublicAtsCheckAction } from "@/actions/ats-public";
import { ATS_FORM_LIMITS as L } from "@/lib/ats-reports/model";
import { cn } from "@/lib/utils";

type Errors = { resume?: string; job?: string };

// What the server really does with the upload, in order. It's quick, so each
// line stays long enough to read.
const STEPS = ["Reading your resume", "Checking your contact details", "Looking for the sections employers expect", "Counting achievements with numbers"];
const STEP_MS = 450;

export function PublicAtsCheck({ captchaSiteKey, keptFor }: { captchaSiteKey: string | null; keptFor: string }) {
  const getCaptcha = useRecaptcha(captchaSiteKey);
  const [mode, setMode] = useState<"upload" | "paste">("upload");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [kind, setKind] = useState<"jd" | "role">("jd");
  const [role, setRole] = useState("");
  const [jd, setJd] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState("");
  const [reading, setReading] = useState(false);
  const [step, setStep] = useState<number | null>(null);
  const [found, setFound] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const jobFileRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  function problems(): Errors {
    const e: Errors = {};
    if (mode === "upload") {
      if (!file) e.resume = "Choose a PDF or Word (.docx) file.";
      else if (/\.doc$/i.test(file.name)) e.resume = "This is an old Word file (.doc). Open it in Word, save it as .docx or PDF, and upload that.";
      else if (!/\.(pdf|docx)$/i.test(file.name)) e.resume = "Only PDF and Word (.docx) files work.";
      else if (file.size > L.fileMb * 1024 * 1024) e.resume = `The file is over ${L.fileMb} MB.`;
    } else if (text.trim().length < L.minText) e.resume = `Paste your full resume (at least ${L.minText} characters).`;
    if (!role.trim()) e.job = "Enter the job title.";
    else if (kind === "jd" && jd.trim().length < L.minJd) e.job = `Paste the job description (at least ${L.minJd} characters).`;
    return e;
  }

  useEffect(() => {
    setErrors((prev) => {
      if (!prev.resume && !prev.job) return prev;
      const now = problems();
      return { resume: prev.resume && now.resume, job: prev.job && now.job };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, file, text, kind, role, jd]);

  async function readJobFile(f: File | undefined) {
    if (!f) return;
    setReading(true);
    const data = new FormData();
    data.set("file", f);
    const r = await readPublicJobFileAction(data).catch(() => null);
    if (r?.ok) setJd(r.text);
    else setErrors((e) => ({ ...e, job: r?.error ?? "That file couldn't be read. Try another one, or paste the text." }));
    setReading(false);
    if (jobFileRef.current) jobFileRef.current.value = "";
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setFailure("");
    const e = problems();
    setErrors(e);
    if (e.resume || e.job) return;
    setStep(0);
    boxRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    const data = new FormData();
    data.set("resumeMode", mode);
    if (mode === "upload" && file) data.set("file", file);
    else data.set("resumeText", text);
    data.set("kind", kind);
    data.set("role", role.trim());
    if (kind === "jd") data.set("jobText", jd);
    data.set("captchaToken", await getCaptcha("ats_check"));
    const timer = setInterval(() => setStep((s) => (s === null ? s : Math.min(s + 1, STEPS.length - 1))), STEP_MS);
    const [r] = await Promise.all([submitPublicAtsCheckAction(data).catch(() => null), new Promise((res) => setTimeout(res, STEP_MS * STEPS.length))]);
    clearInterval(timer);
    setStep(null);
    if (r?.ok) return setFound(r.findings);
    if (r?.field) return setErrors({ [r.field]: r.error });
    setFailure(r?.error ?? "Something went wrong. Check your connection and try again.");
  }

  return (
    <div ref={boxRef} className="glass scroll-mt-28 rounded-3xl p-4 sm:p-6">
      {found !== null ? (
        <Found n={found} job={kind === "jd"} keptFor={keptFor} onAgain={() => setFound(null)} />
      ) : step !== null ? (
        <div className="flex min-h-72 items-center justify-center" role="status" aria-live="polite">
          <ol className="space-y-3.5">
            {STEPS.map((s, i) => (
              <li key={s} className={cn("flex items-center gap-3 text-sm", i > step ? "text-muted-foreground" : "font-medium")}>
                <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full", i < step ? "bg-emerald-100 text-emerald-700" : i === step ? "bg-primary/10 text-primary" : "bg-white/60")}>
                  {i < step ? <Check className="size-4" aria-hidden /> : i === step ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
                </span>
                {s}
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-5" noValidate>
          <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
            <fieldset className="min-w-0 space-y-2.5">
              <legend className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <FileText className="size-4 text-primary" aria-hidden /> Your resume
              </legend>
              <Choice
                label="How to add your resume"
                value={mode}
                onChange={(v) => setMode(v as "upload" | "paste")}
                options={[
                  { value: "upload", label: "Upload a file", icon: FileUp },
                  { value: "paste", label: "Paste text", icon: ClipboardPaste },
                ]}
              />
              {mode === "upload" ? (
                <>
                  <input ref={fileRef} type="file" accept=".pdf,.docx,.doc" className="sr-only" aria-label="Resume file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      setFile(e.dataTransfer.files?.[0] ?? null);
                    }}
                    className={cn(
                      "flex min-h-44 w-full flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed px-4 py-6 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                      file ? "border-emerald-300 bg-emerald-50/70" : "border-primary/30 bg-white/50 hover:border-primary/60",
                    )}
                  >
                    {file ? <CheckCircle2 className="size-7 text-emerald-600" aria-hidden /> : <Upload className="size-7 text-primary" aria-hidden />}
                    <span className="mt-1 max-w-full font-medium break-words">{file ? file.name : "Choose your resume, or drop it here"}</span>
                    <span className="text-xs text-muted-foreground">{file ? "Tap to choose another file" : `PDF or Word (.docx), up to ${L.fileMb} MB`}</span>
                  </button>
                </>
              ) : (
                <MarkdownEditor rich value={text} onChange={(v) => setText(v.slice(0, L.paste))} maxLength={L.paste} placeholder="Paste the text of your resume" ariaLabel="Resume text" invalid={!!errors.resume} className="max-h-80 min-h-40 bg-white/50" />
              )}
              <Problem text={errors.resume} />
            </fieldset>

            <fieldset className="min-w-0 space-y-2.5">
              <legend className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <Target className="size-4 text-primary" aria-hidden /> The job you want
              </legend>
              <Choice
                label="What to check it against"
                value={kind}
                onChange={(v) => setKind(v as "jd" | "role")}
                options={[
                  { value: "jd", label: "Job description", icon: ClipboardPaste },
                  { value: "role", label: "Just a job title", icon: Target },
                ]}
              />
              <Input value={role} onChange={(e) => setRole(e.target.value)} maxLength={L.role} placeholder="Job title" aria-label="Job title" aria-invalid={!!errors.job && !role.trim()} className="h-11 bg-white/60" />
              {kind === "jd" ? (
                <>
                  <MarkdownEditor rich value={jd} onChange={(v) => setJd(v.slice(0, L.paste))} maxLength={L.paste} placeholder="Paste the job description" ariaLabel="Job description" invalid={!!errors.job && !!role.trim()} className="max-h-72 min-h-28 bg-white/50" />
                  <input ref={jobFileRef} type="file" accept=".pdf,.docx,.doc" className="sr-only" aria-label="Job description file" onChange={(e) => void readJobFile(e.target.files?.[0])} />
                  <Button type="button" variant="outline" size="sm" disabled={reading} onClick={() => jobFileRef.current?.click()} className="min-h-11">
                    {reading ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <FileUp className="size-3.5" aria-hidden />}
                    {reading ? "Reading the file…" : "Upload a PDF or Word file instead"}
                  </Button>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">We&apos;ll compare it with what employers usually ask for in this role. A job description gives a sharper report.</p>
              )}
              <Problem text={errors.job} />
            </fieldset>
          </div>

          <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              If you don&apos;t create an account, we delete your resume and the job after {keptFor}.{" "}
              <Link href="/privacy" className="-my-3 inline-flex min-h-11 items-center underline underline-offset-2 hover:text-foreground">
                Privacy policy
              </Link>
            </p>
            <Button type="submit" variant="action" size="lg" className="h-12 shrink-0 px-6 sm:h-11">
              <ScanSearch className="size-4" aria-hidden /> Check ATS score
            </Button>
          </div>
          {failure && (
            <p role="alert" className="text-sm text-destructive">
              {failure}
            </p>
          )}
        </form>
      )}
    </div>
  );
}

/** What the free checks found, and where the rest of it is. */
function Found({ n, job, keptFor, onAgain }: { n: number; job: boolean; keptFor: string; onAgain: () => void }) {
  return (
    <div className="flex min-h-72 flex-col items-center justify-center gap-3 py-4 text-center" role="status">
      <span className={cn("flex size-14 items-center justify-center rounded-2xl", n ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700")}>
        {n ? <ListChecks className="size-7" aria-hidden /> : <CircleCheck className="size-7" aria-hidden />}
      </span>
      <h2 className="max-w-lg text-2xl font-semibold tracking-tight text-balance">{n ? `We found ${n} ${n === 1 ? "thing" : "things"} to fix in your resume` : "Your resume passed our basic checks"}</h2>
      <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
        Create your free account to {n ? (n === 1 ? "see it" : "see them") : "get your full report"}, with your ATS score and how well you match {job ? "this job" : "this role"}. We write the full report once you&apos;ve confirmed your email.
      </p>
      <div className="mt-2 flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row">
        <Link href="/signup" className={cn("inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 text-sm font-medium", ACTION_BUTTON_BG)}>
          Get my report <ArrowRight className="size-4" aria-hidden />
        </Link>
        <Link href="/login?next=/ats-reports" className="glass-subtle inline-flex min-h-12 items-center justify-center rounded-xl px-5 text-sm font-medium hover:bg-white/80">
          I already have an account
        </Link>
      </div>
      <p className="text-xs text-muted-foreground">We keep your resume for {keptFor} while you sign up.</p>
      <button type="button" onClick={onAgain} className="min-h-11 text-xs font-medium text-primary hover:underline">
        Check a different resume
      </button>
    </div>
  );
}

function Problem({ text }: { text?: string }) {
  return text ? (
    <p role="alert" className="text-xs text-destructive">
      {text}
    </p>
  ) : null;
}

function Choice({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string; icon: LucideIcon }[] }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-1 rounded-xl bg-white/50 p-1">
      {options.map(({ value: v, label: text, icon: Icon }) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn(
            "flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
            value === v ? "bg-white text-primary shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon className="size-3.5 shrink-0" aria-hidden /> {text}
        </button>
      ))}
    </div>
  );
}

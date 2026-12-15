"use client";

// "Check a resume" (docs/ats-reports/spec.md A2): a resume on one side, the job
// on the other. The check runs on the server in the background, so leaving the
// page doesn't stop it; the report then waits in the menu.

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Briefcase, Check, CheckCircle2, ClipboardPaste, FileText, FileUp, Loader2, ScanSearch, Target, Upload, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MarkdownEditor } from "@/components/ui/markdown-editor";
import { SearchSelect } from "@/components/ui/search-select";
import { LeadPicker } from "@/components/mock-interviews/lead-picker";
import { useLeads, useResumes } from "@/lib/mock-store";
import { ATS_FORM_LIMITS as L, ATS_REPORTS_PATH, type AtsTargetKind } from "@/lib/ats-reports/model";
import { atsLeftText, atsUsedUpText, type AtsUsage } from "@/lib/ats-reports/limits";
import { readJobFileAction, startAtsReportAction } from "@/actions/ats-reports";
import { atsChanged, fetchAtsStatus } from "@/components/ats/use-ats-menu";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type ResumeMode = "saved" | "upload" | "paste";
type Errors = { resume?: string; job?: string };

/** What the form starts with: a job from a past report, or a resume from Settings. */
export interface AtsFormStart {
  resumeId?: string;
  kind?: AtsTargetKind;
  role?: string;
  company?: string;
  jobText?: string;
  leadId?: string;
}

export function AtsCheckForm({ usage, start = {} }: { usage: AtsUsage; start?: AtsFormStart }) {
  const router = useRouter();
  const resumes = useResumes();
  const leads = useLeads();
  const [mode, setMode] = useState<ResumeMode>(resumes.length ? "saved" : "upload");
  const [resumeId, setResumeId] = useState((resumes.find((r) => r.id === start.resumeId) ?? resumes.find((r) => r.isDefault) ?? resumes[0])?.id ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [kind, setKind] = useState<AtsTargetKind>(start.kind ?? "jd");
  const [role, setRole] = useState(start.kind === "lead" ? "" : (start.role ?? ""));
  const [jd, setJd] = useState(start.kind === "lead" ? "" : (start.jobText ?? ""));
  const [leadId, setLeadId] = useState(leads.some((l) => l.id === start.leadId) ? start.leadId! : "");
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState("");
  const [sending, setSending] = useState(false);
  const [reading, setReading] = useState(false);
  /** The check under way. */
  const [running, setRunning] = useState<{ id: string; findings: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const jobFileRef = useRef<HTMLInputElement>(null);
  const usedUp = usage.left === 0;

  const resumeOptions = useMemo(() => resumes.map((r) => ({ value: r.id, label: r.isDefault ? `${r.label} (default)` : r.label })), [resumes]);

  function problems(): Errors {
    const e: Errors = {};
    if (mode === "saved" && !resumeId) e.resume = "Pick a saved resume, or upload or paste one.";
    if (mode === "upload") {
      if (!file) e.resume = "Choose a PDF or Word (.docx) file.";
      else if (!/\.(pdf|docx)$/i.test(file.name)) e.resume = "Only PDF and Word (.docx) files work.";
      else if (file.size > L.fileMb * 1024 * 1024) e.resume = `The file is over ${L.fileMb} MB.`;
    }
    if (mode === "paste" && text.trim().length < L.minText) e.resume = `Paste your full resume (at least ${L.minText} characters).`;
    if (kind === "lead" && !leadId) e.job = "Pick a lead.";
    if (kind !== "lead" && !role.trim()) e.job = "Enter the job title.";
    else if (kind === "jd" && jd.trim().length < L.minJd) e.job = `Paste the job description (at least ${L.minJd} characters).`;
    return e;
  }

  // Once shown, an error clears as soon as it's put right.
  useEffect(() => {
    setErrors((prev) => {
      if (!prev.resume && !prev.job) return prev;
      const now = problems();
      return { resume: prev.resume && now.resume, job: prev.job && now.job };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, resumeId, file, text, kind, role, jd, leadId]);

  // Ask how the check is doing until it's ready, then open the report.
  useEffect(() => {
    if (!running) return;
    let live = true;
    const t = setInterval(async () => {
      const s = await fetchAtsStatus(running.id);
      if (!live || !s) return;
      if (s.status === "ready") {
        clearInterval(t);
        router.push(`${ATS_REPORTS_PATH}/${running.id}`);
      } else if (s.status !== "running") {
        clearInterval(t);
        setRunning(null);
        setFailure("The check couldn't finish, and it didn't count toward your plan. Try again in a few minutes.");
        router.refresh();
      }
    }, 1500);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [running, router]);

  /** Puts an uploaded job description's text in the box, to read before checking. */
  async function readJobFile(f: File | undefined) {
    if (!f) return;
    setReading(true);
    const data = new FormData();
    data.set("file", f);
    try {
      const r = await readJobFileAction(data);
      if (r.ok) setJd(r.text);
      else toast.error("Couldn't use that file", r.error);
    } catch {
      toast.error("Couldn't use that file", "Try another one, or paste the text.");
    } finally {
      setReading(false);
      if (jobFileRef.current) jobFileRef.current.value = "";
    }
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setFailure("");
    const e = problems();
    setErrors(e);
    if (e.resume || e.job) {
      document.getElementById(e.resume ? "ats-resume" : "ats-job")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const data = new FormData();
    data.set("resumeMode", mode);
    if (mode === "saved") data.set("resumeId", resumeId);
    if (mode === "upload" && file) data.set("file", file);
    if (mode === "paste") data.set("resumeText", text);
    data.set("kind", kind);
    if (kind === "lead") data.set("leadId", leadId);
    else {
      data.set("role", role.trim());
      // A job taken from a past report keeps its company.
      if (start.company && role.trim() === start.role) data.set("company", start.company);
      if (kind === "jd") data.set("jobText", jd);
    }
    setSending(true);
    try {
      const r = await startAtsReportAction(data);
      if (r.ok) {
        setRunning({ id: r.id, findings: r.findings });
        atsChanged();
      } else if (r.field) setErrors({ [r.field]: r.error });
      else setFailure(r.error);
    } catch {
      setFailure("Something went wrong. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  }

  if (sending || running) return <Working findings={running?.findings ?? null} />;

  return (
    <form onSubmit={submit} className="space-y-5 p-4 md:p-5">
      <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
        <fieldset id="ats-resume" className="min-w-0 space-y-2.5">
          <legend className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <FileText className="size-4 text-primary" aria-hidden /> Your resume
          </legend>
          <Segmented
            label="Where your resume comes from"
            value={mode}
            onChange={(v) => setMode(v as ResumeMode)}
            options={[
              { value: "saved", label: "Saved", icon: FileText },
              { value: "upload", label: "Upload", icon: FileUp },
              { value: "paste", label: "Paste text", icon: ClipboardPaste },
            ]}
          />
          {mode === "saved" &&
            (resumes.length ? (
              <SearchSelect value={resumeId} onChange={setResumeId} options={resumeOptions} placeholder="Pick or search your resumes" icon={FileText} ariaLabel="Saved resume" invalid={!!errors.resume} emptyText="No saved resume matches that." />
            ) : (
              <p className="text-xs text-muted-foreground">You haven&apos;t saved a resume yet. Upload one or paste its text.</p>
            ))}
          {mode === "upload" && (
            <>
              <input ref={fileRef} type="file" accept=".pdf,.docx" className="sr-only" aria-label="Resume file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  setFile(e.dataTransfer.files?.[0] ?? null);
                }}
                className={cn(
                  "flex min-h-36 w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-5 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  file ? "border-emerald-300 bg-emerald-50/60" : "border-primary/25 bg-primary/5 hover:border-primary/50",
                )}
              >
                {file ? <CheckCircle2 className="size-6 text-emerald-600" aria-hidden /> : <Upload className="size-6 text-primary" aria-hidden />}
                <span className="max-w-full font-medium break-words">{file ? file.name : "Choose your resume, or drop it here"}</span>
                <span className="text-xs text-muted-foreground">{file ? "Tap to choose another file" : `PDF or Word (.docx), up to ${L.fileMb} MB`}</span>
              </button>
            </>
          )}
          {mode === "paste" && <MarkdownEditor rich value={text} onChange={(v) => setText(v.slice(0, L.paste))} maxLength={L.paste} placeholder="Paste the text of your resume" ariaLabel="Resume text" invalid={!!errors.resume} className="max-h-80 min-h-40" />}
          <Problem text={errors.resume} />
        </fieldset>

        <fieldset id="ats-job" className="min-w-0 space-y-2.5">
          <legend className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <Target className="size-4 text-primary" aria-hidden /> The job
          </legend>
          <Segmented
            label="What to check it against"
            value={kind}
            onChange={(v) => setKind(v as AtsTargetKind)}
            options={[
              { value: "jd", label: "Job description", icon: ClipboardPaste },
              { value: "lead", label: "My leads", icon: Briefcase },
              { value: "role", label: "Just a role", icon: Target },
            ]}
          />
          {kind === "lead" ? (
            leads.length ? (
              <LeadPicker leads={leads} value={leadId} onChange={setLeadId} invalid={!!errors.job} />
            ) : (
              <p className="text-xs text-muted-foreground">You don&apos;t have any leads yet. Paste a job description, or enter a role.</p>
            )
          ) : (
            <Input value={role} onChange={(e) => setRole(e.target.value)} maxLength={L.role} placeholder="Job title" aria-label="Job title" aria-invalid={!!errors.job && !role.trim()} className="h-11 bg-white/50 sm:h-9" />
          )}
          {kind === "jd" && <MarkdownEditor rich value={jd} onChange={(v) => setJd(v.slice(0, L.paste))} maxLength={L.paste} placeholder="Paste the job description" ariaLabel="Job description" invalid={!!errors.job && !!role.trim()} className="max-h-80 min-h-40" />}
          {kind === "jd" && (
            <>
              <input ref={jobFileRef} type="file" accept=".pdf,.docx" className="sr-only" aria-label="Job description file" onChange={(e) => void readJobFile(e.target.files?.[0])} />
              <Button type="button" variant="outline" size="sm" disabled={reading} onClick={() => jobFileRef.current?.click()} className="min-h-11 sm:min-h-8">
                {reading ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <FileUp className="size-3.5" aria-hidden />}
                {reading ? "Reading the file…" : "Upload a PDF or Word file instead"}
              </Button>
            </>
          )}
          {kind === "role" && <p className="text-xs text-muted-foreground">We&apos;ll use what employers usually ask for in this role. A job description gives a sharper report.</p>}
          <Problem text={errors.job} />
        </fieldset>
      </div>

      <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-end">
        {failure && (
          <p role="alert" className="text-sm text-destructive sm:mr-auto">
            {failure}
          </p>
        )}
        {usedUp ? (
          <p className="text-sm text-muted-foreground">
            {atsUsedUpText(usage)}{" "}
            <Link href="/upgrade" className="font-medium text-primary hover:underline">
              See plans
            </Link>
          </p>
        ) : (
          atsLeftText(usage) && <p className="text-center text-xs text-muted-foreground">{atsLeftText(usage)}</p>
        )}
        <Button type="submit" variant="action" size="lg" disabled={usedUp} className="w-full sm:w-auto">
          <ScanSearch className="size-4" aria-hidden /> Check my resume
        </Button>
      </div>
    </form>
  );
}

function Problem({ text }: { text?: string }) {
  return text ? (
    <p role="alert" className="text-xs text-destructive">
      {text}
    </p>
  ) : null;
}

/** The first two steps are done when the server answers (no AI needed); the last one is the AI's. */
function Working({ findings }: { findings: number | null }) {
  const read = findings !== null;
  const steps = [
    { text: "Reading your resume", done: read, now: !read },
    { text: read && findings > 0 ? `Basic checks done: ${findings} ${findings === 1 ? "thing" : "things"} to fix so far` : "Checking sections and contact details", done: read, now: false },
    { text: "Matching it with the job and writing your report", done: false, now: read },
  ];
  return (
    <div className="flex min-h-64 flex-col items-center justify-center gap-5 p-5" role="status" aria-live="polite">
      <ol className="space-y-3">
        {steps.map((s) => (
          <li key={s.text} className={cn("flex items-center gap-3 text-sm", s.done || s.now ? "font-medium" : "text-muted-foreground")}>
            <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full", s.done ? "bg-emerald-100 text-emerald-700" : s.now ? "bg-primary/10 text-primary" : "bg-muted")}>
              {s.done ? <Check className="size-4" aria-hidden /> : s.now ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
            </span>
            {s.text}
          </li>
        ))}
      </ol>
      {read && <p className="max-w-sm text-center text-xs text-muted-foreground">You can leave this page. The report will be waiting in the menu.</p>}
    </div>
  );
}

function Segmented({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string; icon: LucideIcon }[] }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-3 gap-1 rounded-xl bg-muted/60 p-1">
      {options.map(({ value: v, label: text, icon: Icon }) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn(
            "flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:min-h-9",
            value === v ? "bg-card text-primary shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon className="size-3.5 shrink-0 max-[400px]:hidden" aria-hidden />
          <span className="text-center leading-tight">{text}</span>
        </button>
      ))}
    </div>
  );
}

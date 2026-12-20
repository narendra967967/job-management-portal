"use client";

// Admin → Engagement → Popups, one popup (docs/popups/plan.md): the settings on
// the left, a live computer or phone preview on the right. On small screens the
// two take turns.

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, ExternalLink, Monitor, Play, Smartphone, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/admin/ui/badge";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { ConfirmDialog } from "@/components/admin/ui/confirm-dialog";
import { Input } from "@/components/admin/ui/input";
import { toast } from "@/components/admin/ui/toast";
import { ContentTab } from "@/components/admin/popups/content-tab";
import { DesignTab } from "@/components/admin/popups/design-tab";
import { PopupStage, type Device } from "@/components/admin/popups/popup-stage";
import { STATUS_BADGE } from "@/components/admin/popups/popups-list";
import { ResultsTab } from "@/components/admin/popups/results-tab";
import { RulesTab } from "@/components/admin/popups/rules-tab";
import { savePopupAction } from "@/actions/admin-popups";
import { cleanBody, cleanCss, cleanOwn } from "@/lib/popups/clean";
import { hardToRead, NAME_MAX, POPUP_STATUS, type Popup, type PopupContent, type PopupDesign } from "@/lib/popups/model";
import { pagesFor } from "@/lib/popups/pages";
import type { PieceData } from "@/lib/popups/pieces";
import { blankPopup, type Preset } from "@/lib/popups/presets";
import { problems, type RuleNames } from "@/lib/popups/rules";
import { cn } from "@/lib/utils";

const TABS = ["Design", "Content", "Rules", "Results"] as const;
type Tab = (typeof TABS)[number];

/** `popup` is null when there's no such popup, and left out for a new one. */
export function PopupEditor({ popup, names, preview = "" }: { popup?: Popup | null; names: RuleNames; preview?: string }) {
  if (popup === null) {
    return (
      <div className="mx-auto max-w-md rounded-xl border bg-card p-8 text-center text-sm">
        <p>This popup isn&apos;t here any more.</p>
        <Link href="/jmp-admin/popups" className="mt-3 inline-block font-medium text-primary hover:underline">
          All popups
        </Link>
      </div>
    );
  }
  return <Editor key={popup?.id ?? "new"} start={popup} names={names} preview={preview} />;
}

/** The text as it will really be kept, a moment after typing stops: a frame that reloads on every key flickers. */
function useCleaned(c: PopupContent): PopupContent {
  const [late, setLate] = useState(c);
  useEffect(() => {
    const t = setTimeout(() => setLate(c), 300);
    return () => clearTimeout(t);
  }, [c]);
  return useMemo(() => ({ ...late, body: cleanBody(late.body), html: cleanOwn(late.html), css: cleanCss(late.css) }), [late]);
}

/** Somewhere on the site it's meant for. */
function previewPage(p: Popup): string {
  const pages = pagesFor(p.area).map((x) => x.path);
  return p.rules.pages.list.find((x) => p.rules.pages.mode === "some" && pages.includes(x)) ?? (p.area === "dashboard" ? "/leads" : "/");
}

/** Back and Next through the tabs. */
function Steps({ tab, onGo, className }: { tab: Tab; onGo: (t: Tab) => void; className?: string }) {
  const at = TABS.indexOf(tab);
  const [back, next] = [TABS[at - 1], TABS[at + 1]] as (Tab | undefined)[];
  return (
    <nav aria-label="Steps" className={cn("flex items-center justify-between gap-2", className)}>
      {back ? (
        <Button variant="outline" size="lg" className="h-11 sm:h-9" onClick={() => onGo(back)}>
          <ArrowLeft className="size-4" aria-hidden /> Back<span className="sr-only"> to {back}</span>
        </Button>
      ) : (
        <span />
      )}
      {next && (
        <Button size="lg" className="h-11 sm:h-9" onClick={() => onGo(next)}>
          Next: {next} <ArrowRight className="size-4" aria-hidden />
        </Button>
      )}
    </nav>
  );
}

function Editor({ start, names, preview }: { start?: Popup; names: RuleNames; preview: string }) {
  const router = useRouter();
  const isNew = !start;
  const [popup, setPopup] = useState(() => start ?? blankPopup());
  // Chosen here and not saved yet; `made` is the address the preview shows it from.
  const [picture, setPicture] = useState<File | null>(null);
  const made = useRef<string[]>([]);
  useEffect(() => {
    const list = made.current;
    return () => list.forEach((u) => URL.revokeObjectURL(u));
  }, []);
  const [saving, setSaving] = useState(false);
  // What's on the screen right now, so typing during a save isn't taken for saved.
  const latest = useRef(popup);
  latest.current = popup;
  const [dirty, setDirty] = useState(false);
  const [nameError, setNameError] = useState("");
  const [tab, setTab] = useState<Tab>("Design");
  const [device, setDevice] = useState<Device>("computer");
  // Small screens only: which of the two is showing.
  const [pane, setPane] = useState<"settings" | "preview">("settings");
  const [play, setPlay] = useState(0);
  const [open, setOpen] = useState(true);
  const [swap, setSwap] = useState<Preset | null>(null);

  // Easy to lose to a stray tab close.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function replay() {
    setOpen(true);
    setPlay((n) => n + 1);
  }

  function change(patch: Partial<Popup>) {
    setPopup((p) => ({ ...p, ...patch }));
    setDirty(true);
    setOpen(true);
  }

  function choosePicture(f: File | null) {
    setPicture(f);
    const url = f ? URL.createObjectURL(f) : "";
    if (url) made.current.push(url);
    change({ design: { ...popup.design, image: { ...popup.design.image, url } } });
  }

  function changeDesign(design: PopupDesign) {
    // Changing how it moves or where it sits is judged by seeing it open.
    const moved = design.motion !== popup.design.motion || design.type !== popup.design.type || design.position !== popup.design.position;
    change({ design });
    if (moved) replay();
  }

  function apply(p: Preset) {
    // The picture is theirs, not the design's.
    const image = { ...p.design.image, url: popup.design.image.url, alt: popup.design.image.alt };
    change({ design: { ...structuredClone(p.design), image }, ...(isNew && !dirty ? { content: p.content } : {}) });
    setSwap(null);
    replay();
  }

  const issues = useMemo(() => problems(popup, names), [popup, names]);
  const content = useCleaned(popup.content);
  const codeEnds = names.codes[popup.code]?.endsAt ?? null;
  // Whichever comes first: the popup's own end or its code's.
  const endsAt = popup.endsAt && codeEnds ? (popup.endsAt < codeEnds ? popup.endsAt : codeEnds) : (popup.endsAt ?? codeEnds);
  const data = useMemo<PieceData>(() => ({ firstName: "Priya", planName: "Pro", code: popup.code, endsAt }), [popup.code, endsAt]);

  async function save(as: "keep" | "live" | "paused" = "keep") {
    if (saving) return;
    const name = popup.name.trim();
    if (!name) {
      setNameError("Give it a name, so you can find it later.");
      document.getElementById("popup-name")?.focus();
      return;
    }
    // One that's over can be saved as it is: it isn't running.
    if ((as === "live" || (as === "keep" && live)) && issues.length) {
      setTab(issues[0].tab);
      setPane("settings");
      toast.error(live ? "It can't stay live like this" : "It can't go live yet", issues[0].text);
      return;
    }
    const sent = popup;
    const { area, startsAt, endsAt, code, design, content: words, rules } = sent;
    const form = new FormData();
    form.set("popup", JSON.stringify({ name, area, startsAt, endsAt, code, design, content: words, rules }));
    if (picture && design.image.url) form.set("picture", picture);
    setSaving(true);
    const r = await savePopupAction(sent.id || null, as, form).catch(() => ({ ok: false as const, error: "Couldn't reach the server. Try again.", issue: false }));
    setSaving(false);
    if (!r.ok) return void toast.error(r.issue ? "It can't go live yet" : "Not saved", r.error);

    const { status, held, final, priority } = r.popup;
    const untouched = latest.current === sent;
    setPopup((p) => ({
      ...p,
      id: r.popup.id,
      ...(untouched ? { name } : {}),
      status,
      held,
      final,
      priority,
      // The picture's lasting address, unless another was chosen meanwhile.
      design: p.design.image.url === design.image.url ? { ...p.design, image: { ...p.design.image, url: r.popup.design.image.url } } : p.design,
    }));
    if (latest.current.design.image.url === design.image.url) setPicture(null);
    setDirty(!untouched);
    toast.success(status !== sent.status && as !== "keep" ? (status === "active" ? "The popup is live" : POPUP_STATUS[status]) : "Popup saved", held || undefined);
    if (isNew) router.replace(`/jmp-admin/popups/${r.popup.id}`);
  }

  function go(t: Tab) {
    setTab(t);
    setPane("settings");
    // The next step starts at its top, however far down the last one was.
    document.getElementById("popup-name")?.closest("main")?.scrollTo({ top: 0 });
  }

  const unreadable = hardToRead(popup.design);
  const live = popup.status === "active" || popup.status === "scheduled";
  const count = (t: Tab) => issues.filter((x) => x.tab === t).length;

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <Link href="/jmp-admin/popups" title="Back to Popups" aria-label="Back to Popups" className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground sm:min-h-9">
          <ArrowLeft className="size-4" aria-hidden />
          Back
        </Link>
        <div className="order-last w-full sm:order-none sm:w-auto sm:max-w-sm sm:flex-1">
          <Input
            id="popup-name"
            value={popup.name}
            maxLength={NAME_MAX}
            placeholder="Name, such as New Year offer"
            aria-label="Popup name"
            aria-invalid={!!nameError}
            aria-describedby={nameError ? "popup-name-error" : undefined}
            onChange={(e) => {
              setPopup((p) => ({ ...p, name: e.target.value }));
              setNameError("");
              setDirty(true);
            }}
            className="h-11 sm:h-9"
          />
          {nameError && (
            <p id="popup-name-error" role="alert" className="mt-1 text-xs text-destructive">
              {nameError}
            </p>
          )}
        </div>
        <span className="flex min-h-11 items-center gap-2 text-xs text-muted-foreground sm:min-h-9">
          <Badge variant={STATUS_BADGE[popup.status]}>{POPUP_STATUS[popup.status]}</Badge>
          {popup.held}
        </span>
        <div className="ml-auto flex gap-2">
          {live ? (
            <Button variant="outline" size="lg" disabled={saving} onClick={() => save("paused")}>
              Pause
            </Button>
          ) : !popup.final ? (
            <Button variant="outline" size="lg" disabled={saving} onClick={() => save("live")}>
              Make it live
            </Button>
          ) : null}
          <Button size="lg" onClick={() => save()} disabled={saving || (!dirty && !isNew)}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>

      <div role="tablist" aria-label="Popup settings" className="flex gap-1 overflow-x-auto border-b">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            id={`popup-tab-${t}`}
            aria-selected={tab === t}
            aria-controls="popup-panel"
            onClick={() => {
              setTab(t);
              if (t === "Results") setPane("settings");
            }}
            className={cn("flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset", tab === t ? "border-primary font-medium text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}
          >
            {t}
            {count(t) > 0 && (
              <span className="flex size-5 items-center justify-center rounded-full bg-amber-100 text-[11px] font-semibold text-amber-900" aria-label={`${count(t)} to fix`}>
                {count(t)}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === "Results" ? (
        <div role="tabpanel" id="popup-panel" aria-labelledby="popup-tab-Results">
          <ResultsTab id={popup.id} code={popup.code} />
          <Steps tab={tab} onGo={go} className="mt-4" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-1 rounded-lg border bg-card p-1 lg:hidden">
            {(["settings", "preview"] as const).map((p) => (
              <button key={p} type="button" aria-pressed={pane === p} onClick={() => setPane(p)} className={cn("min-h-11 rounded-md text-sm font-medium capitalize", pane === p ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>
                {p}
              </button>
            ))}
          </div>

          <div className={cn("grid items-start gap-4", tab === "Design" ? "lg:grid-cols-[22rem_minmax(0,1fr)] xl:grid-cols-[24rem_minmax(0,1fr)]" : "lg:grid-cols-2 xl:grid-cols-[31rem_minmax(0,1fr)]")}>
            <div role="tabpanel" id="popup-panel" aria-labelledby={`popup-tab-${tab}`} className={cn("min-w-0", pane !== "settings" && "hidden lg:block")}>
              {tab === "Design" && <DesignTab design={popup.design} picture={picture} onPicture={choosePicture} onChange={changeDesign} onPreset={(p) => (dirty ? setSwap(p) : apply(p))} presetOpen={isNew} />}
              {tab === "Content" && (
                <div className="space-y-4">
                  {count("Content") > 0 && (
                    <ul className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                      {issues
                        .filter((x) => x.tab === "Content")
                        .map((x) => (
                          <li key={x.text} className="flex items-start gap-1.5">
                            <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
                            {x.text}
                          </li>
                        ))}
                    </ul>
                  )}
                  <ContentTab popup={popup} names={names} onChange={change} />
                </div>
              )}
              {tab === "Rules" && <RulesTab popup={popup} names={names} issues={issues} onChange={change} />}
            </div>

            <section aria-label="Preview" className={cn("min-w-0 rounded-xl border bg-card p-3 sm:p-4 lg:sticky lg:top-0", pane !== "preview" && "hidden lg:block")}>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <div className="flex gap-1 rounded-lg border bg-background p-1">
                  {(
                    [
                      ["computer", "Computer", Monitor],
                      ["phone", "Phone", Smartphone],
                    ] as const
                  ).map(([k, label, Icon]) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={device === k}
                      onClick={() => {
                        setDevice(k);
                        replay();
                      }}
                      className={cn("flex min-h-11 items-center gap-1.5 rounded-md px-3 text-xs font-medium sm:min-h-8", device === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
                    >
                      <Icon className="size-4" aria-hidden />
                      {label}
                    </button>
                  ))}
                </div>
                <div className="ml-auto flex flex-wrap gap-2">
                  <Button variant="outline" size="lg" onClick={replay}>
                    <Play className="size-4" aria-hidden /> {open ? "Play again" : "Open it"}
                  </Button>
                  {preview && !dirty ? (
                    <a href={`${previewPage(popup)}?popup-preview=${preview}`} target="_blank" rel="noopener" className={buttonVariants({ variant: "outline", size: "lg" })}>
                      <ExternalLink className="size-4" aria-hidden /> On the site
                    </a>
                  ) : (
                    <Button variant="outline" size="lg" disabled title="Save it first">
                      <ExternalLink className="size-4" aria-hidden /> On the site
                    </Button>
                  )}
                </div>
              </div>
              {/* The closing rules run here only while they're being set, so a popup that closes itself doesn't vanish during design work. */}
              <PopupStage design={popup.design} content={content} data={data} closing={tab === "Rules" ? popup.rules.close : undefined} device={device} maxHeight={620} play={play} open={open} onClose={() => setOpen(false)} />
              {unreadable.length > 0 && popup.content.mode === "editor" && (
                <p role="status" className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
                  The {unreadable.length > 1 ? `${unreadable.slice(0, -1).join(", ")} and ${unreadable[unreadable.length - 1]} are` : `${unreadable[0]} is`} hard to read: the color is too close to what&apos;s behind it.
                </p>
              )}
              <Steps tab={tab} onGo={go} className="mt-3 hidden border-t pt-3 lg:flex" />
            </section>
          </div>
          {/* On small screens the preview takes turns with the settings, so the buttons sit under both. */}
          <Steps tab={tab} onGo={go} className="lg:hidden" />
        </>
      )}

      <ConfirmDialog
        open={swap !== null}
        onOpenChange={(o) => !o && setSwap(null)}
        title={`Switch to ${swap?.name ?? ""}?`}
        description="It replaces the changes you've made to this design. Your words and your picture stay."
        confirmLabel="Switch"
        onConfirm={() => swap && apply(swap)}
      />
    </div>
  );
}

"use client";

// Admin → Engagement → Popups, one popup (docs/popups/plan.md): the settings on
// the left, a live computer or phone preview on the right. On small screens the
// two take turns. Steps 1 and 2: on sample data.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Monitor, Play, Smartphone, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { ConfirmDialog } from "@/components/admin/ui/confirm-dialog";
import { Input } from "@/components/admin/ui/input";
import { toast } from "@/components/admin/ui/toast";
import { ContentTab } from "@/components/admin/popups/content-tab";
import { DesignTab } from "@/components/admin/popups/design-tab";
import { PopupStage, type Device } from "@/components/admin/popups/popup-stage";
import { STATUS_BADGE } from "@/components/admin/popups/popups-list";
import { ResultsTab } from "@/components/admin/popups/results-tab";
import { RulesTab } from "@/components/admin/popups/rules-tab";
import { cleanBody, cleanCss, cleanOwn } from "@/lib/popups/clean";
import { hardToRead, POPUP_STATUS, type Popup, type PopupContent, type PopupDesign, type PopupStatus } from "@/lib/popups/model";
import type { PieceData } from "@/lib/popups/pieces";
import type { Preset } from "@/lib/popups/presets";
import { problems } from "@/lib/popups/rules";
import { blankPopup, SAMPLE_NAMES, saveSample, usePopupSamples } from "@/lib/popups/sample";
import { cn } from "@/lib/utils";

const NAME_MAX = 80;
const TABS = ["Design", "Content", "Rules", "Results"] as const;
type Tab = (typeof TABS)[number];

export function PopupEditor({ id }: { id: string | null }) {
  const { popups } = usePopupSamples();
  const existing = id ? popups.find((p) => p.id === id) : undefined;
  if (id && !existing) {
    return (
      <div className="mx-auto max-w-md rounded-xl border bg-card p-8 text-center text-sm">
        <p>This popup isn&apos;t here any more.</p>
        <Link href="/jmp-admin/popups" className="mt-3 inline-block font-medium text-primary hover:underline">
          All popups
        </Link>
      </div>
    );
  }
  return <Editor key={id ?? "new"} start={existing ?? blankPopup()} isNew={!id} />;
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

function Editor({ start, isNew }: { start: Popup; isNew: boolean }) {
  const router = useRouter();
  const [popup, setPopup] = useState(start);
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

  const issues = useMemo(() => problems(popup, SAMPLE_NAMES), [popup]);
  const content = useCleaned(popup.content);
  const codeEnds = popup.code ? (SAMPLE_NAMES.codes[popup.code] ?? null) : null;
  // Whichever comes first: the popup's own end or its code's.
  const endsAt = popup.endsAt && codeEnds ? (popup.endsAt < codeEnds ? popup.endsAt : codeEnds) : (popup.endsAt ?? codeEnds);
  const data = useMemo<PieceData>(() => ({ firstName: "Priya", planName: "Pro", code: popup.code, endsAt }), [popup.code, endsAt]);

  function save(status: PopupStatus = popup.status) {
    const name = popup.name.trim();
    if (!name) {
      setNameError("Give it a name, so you can find it later.");
      document.getElementById("popup-name")?.focus();
      return;
    }
    const running = status === "active" || status === "scheduled";
    if (running && issues.length) {
      setTab(issues[0].tab);
      setPane("settings");
      toast.error(popup.status === "draft" ? "It can't go live yet" : "It can't stay live like this", issues[0].text);
      return;
    }
    // Live now, or waiting for its start date.
    const next: PopupStatus = running ? (popup.startsAt && Date.parse(popup.startsAt) > Date.now() ? "scheduled" : "active") : status;
    const id = saveSample({ ...popup, name, status: next });
    setPopup((p) => ({ ...p, name, status: next }));
    setDirty(false);
    toast.success(next !== popup.status ? (next === "active" ? "The popup is live" : next === "scheduled" ? "Scheduled" : "Paused") : "Popup saved", "This is sample data, so a reload clears it.");
    if (isNew) router.replace(`/jmp-admin/popups/${id}`);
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
        <span className="flex min-h-11 items-center sm:min-h-9">
          <Badge variant={STATUS_BADGE[popup.status]}>{POPUP_STATUS[popup.status]}</Badge>
        </span>
        <div className="ml-auto flex gap-2">
          {live ? (
            <Button variant="outline" size="lg" onClick={() => save("paused")}>
              Pause
            </Button>
          ) : popup.status !== "ended" ? (
            <Button variant="outline" size="lg" onClick={() => save("active")}>
              Make it live
            </Button>
          ) : null}
          <Button size="lg" onClick={() => save()} disabled={!dirty && !isNew}>
            Save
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
          <ResultsTab popup={popup} />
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
              {tab === "Design" && <DesignTab design={popup.design} onChange={changeDesign} onPreset={(p) => (dirty ? setSwap(p) : apply(p))} presetOpen={isNew} />}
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
                  <ContentTab popup={popup} onChange={change} />
                </div>
              )}
              {tab === "Rules" && <RulesTab popup={popup} names={SAMPLE_NAMES} issues={issues} onChange={change} />}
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
                <Button variant="outline" size="lg" className="ml-auto" onClick={replay}>
                  <Play className="size-4" aria-hidden /> {open ? "Play again" : "Open it"}
                </Button>
              </div>
              {/* The closing rules run here only while they're being set, so a popup that closes itself doesn't vanish during design work. */}
              <PopupStage design={popup.design} content={content} data={data} closing={tab === "Rules" ? popup.rules.close : undefined} device={device} maxHeight={device === "phone" ? 620 : undefined} play={play} open={open} onClose={() => setOpen(false)} />
              {unreadable.length > 0 && popup.content.mode === "editor" && (
                <p role="status" className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
                  The {unreadable.length > 1 ? `${unreadable.slice(0, -1).join(", ")} and ${unreadable[unreadable.length - 1]} are` : `${unreadable[0]} is`} hard to read: the color is too close to what&apos;s behind it.
                </p>
              )}
            </section>
          </div>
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

"use client";

// Admin → Engagement → Popups, one popup (docs/popups/plan.md): settings on the
// left, a live computer or phone preview on the right. On small screens the two
// take turns. Step 1: the Design tab, on sample data.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Monitor, Play, Smartphone, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { ConfirmDialog } from "@/components/admin/ui/confirm-dialog";
import { Input } from "@/components/admin/ui/input";
import { toast } from "@/components/admin/ui/toast";
import { DesignTab } from "@/components/admin/popups/design-tab";
import { PopupStage, type Device } from "@/components/admin/popups/popup-stage";
import { STATUS_BADGE } from "@/components/admin/popups/popups-list";
import { hardToRead, POPUP_STATUS, type Popup, type PopupDesign } from "@/lib/popups/model";
import type { Preset } from "@/lib/popups/presets";
import { blankPopup, saveSample, usePopupSamples } from "@/lib/popups/sample";
import { cn } from "@/lib/utils";

const NAME_MAX = 80;
const TABS = ["Design", "Content", "Rules", "Results"] as const;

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

function Editor({ start, isNew }: { start: Popup; isNew: boolean }) {
  const router = useRouter();
  const [popup, setPopup] = useState(start);
  const [dirty, setDirty] = useState(false);
  const [nameError, setNameError] = useState("");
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

  function change(design: PopupDesign) {
    // Changing how it moves or where it sits is judged by seeing it open.
    const moved = design.motion !== popup.design.motion || design.type !== popup.design.type || design.position !== popup.design.position;
    setPopup((p) => ({ ...p, design }));
    setDirty(true);
    if (moved) replay();
    else setOpen(true);
  }

  function apply(p: Preset) {
    // The picture is theirs, not the design's.
    const image = { ...p.design.image, url: popup.design.image.url, alt: popup.design.image.alt };
    setPopup((cur) => ({ ...cur, design: { ...structuredClone(p.design), image }, ...(isNew ? { content: p.content } : {}) }));
    setDirty(true);
    setSwap(null);
    replay();
  }

  function save() {
    const name = popup.name.trim();
    if (!name) {
      setNameError("Give it a name, so you can find it later.");
      document.getElementById("popup-name")?.focus();
      return;
    }
    const id = saveSample({ ...popup, name });
    setDirty(false);
    toast.success("Popup saved", "This is sample data, so a reload clears it.");
    if (isNew) router.replace(`/jmp-admin/popups/${id}`);
  }

  const unreadable = hardToRead(popup.design);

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
        <Button size="lg" className="ml-auto" onClick={save} disabled={!dirty && !isNew}>
          Save
        </Button>
      </div>

      <div role="tablist" aria-label="Popup settings" className="flex gap-1 overflow-x-auto border-b">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={t === "Design"}
            disabled={t !== "Design"}
            className={cn("flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-sm", t === "Design" ? "border-primary font-medium text-primary" : "border-transparent text-muted-foreground/70")}
          >
            {t}
            {t !== "Design" && <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px]">soon</span>}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-lg border bg-card p-1 lg:hidden">
        {(["settings", "preview"] as const).map((p) => (
          <button key={p} type="button" aria-pressed={pane === p} onClick={() => setPane(p)} className={cn("min-h-11 rounded-md text-sm font-medium capitalize", pane === p ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>
            {p}
          </button>
        ))}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[22rem_minmax(0,1fr)] xl:grid-cols-[24rem_minmax(0,1fr)]">
        <div className={cn("min-w-0", pane !== "settings" && "hidden lg:block")}>
          <DesignTab design={popup.design} onChange={change} onPreset={(p) => (dirty && !isNew ? setSwap(p) : apply(p))} presetOpen={isNew} />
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
          <PopupStage design={popup.design} content={popup.content} device={device} maxHeight={device === "phone" ? 620 : undefined} play={play} open={open} onClose={() => setOpen(false)} />
          {unreadable.length > 0 && (
            <p role="status" className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
              The {unreadable.length > 1 ? `${unreadable.slice(0, -1).join(", ")} and ${unreadable[unreadable.length - 1]} are` : `${unreadable[0]} is`} hard to read: the color is too close to what&apos;s behind it.
            </p>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={swap !== null}
        onOpenChange={(o) => !o && setSwap(null)}
        title={`Switch to ${swap?.name ?? ""}?`}
        description="It replaces the changes you've made to this design. Your picture stays."
        confirmLabel="Switch"
        onConfirm={() => swap && apply(swap)}
      />
    </div>
  );
}

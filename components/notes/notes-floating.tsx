"use client";

// The floating notepad on desktop: a "Notes" tab on the right edge (drag it up
// or down) opens a window you can drag, resize, minimize, make see-through or
// dock to the side. Alt + N opens and closes it. The page behind stays usable
// (dialogs included, see components/ui/dialog.tsx). Position and size are
// remembered in this browser. Phones and tablets use notes-button.tsx instead.

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Eye, EyeOff, Lock, Maximize2, Minus, NotebookPen, PanelRightClose, PanelRightOpen, X } from "lucide-react";
import { useFeatures } from "@/lib/mock-store";
import { setNotesWindowOpen, useNotesDesktop } from "@/lib/notes-floating";
import { PremiumLockedDialog } from "@/components/premium/premium-locked-dialog";
import { RichText } from "@/components/ui/rich-text";
import { NOTES_MAX, useNotesDoc } from "@/components/notes/use-notes-doc";
import { cn } from "@/lib/utils";

const MIN_W = 320;
const MIN_H = 300;
const DOCK_MAX_W = 640;
const MARGIN = 8;
const STORE = "jobtiva.notes.window.v1";

interface Layout {
  x: number;
  y: number;
  w: number;
  h: number;
  docked: boolean;
  dockW: number;
  seeThrough: boolean;
  /** The edge tab's top, as a share of the window height. */
  tabAt: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

function defaultLayout(): Layout {
  const w = 380;
  return { x: window.innerWidth - w - 56, y: 96, w, h: 440, docked: false, dockW: 380, seeThrough: false, tabAt: 0.42 };
}

/** Keep the window on screen and within its sizes. */
function fit(l: Layout): Layout {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = clamp(l.w, MIN_W, vw - MARGIN * 2);
  const h = clamp(l.h, MIN_H, vh - MARGIN * 2);
  return {
    ...l,
    w,
    h,
    x: clamp(l.x, 0, vw - w),
    y: clamp(l.y, 0, vh - h),
    dockW: clamp(l.dockW, MIN_W, Math.min(DOCK_MAX_W, vw / 2)),
    tabAt: clamp(l.tabAt, 0.08, 0.82),
  };
}

function readLayout(): Layout {
  const base = defaultLayout();
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? "{}") as Partial<Layout>;
    for (const k of Object.keys(base) as (keyof Layout)[]) {
      const v = saved[k];
      if (typeof v === typeof base[k] && (typeof v !== "number" || Number.isFinite(v))) Object.assign(base, { [k]: v });
    }
  } catch {
    // Private window or blocked storage: start from the defaults.
  }
  return fit(base);
}

/** Follow the pointer from a press until release. */
function track(e: React.PointerEvent, onMove: (dx: number, dy: number) => void, onEnd?: () => void) {
  const el = e.currentTarget as HTMLElement;
  const { clientX: sx, clientY: sy, pointerId } = e;
  e.preventDefault();
  el.setPointerCapture(pointerId);
  const move = (ev: PointerEvent) => onMove(ev.clientX - sx, ev.clientY - sy);
  const up = () => {
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", up);
    onEnd?.();
  };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
}

export function NotesFloating() {
  const desktop = useNotesDesktop();
  // Mounted only where it floats, so nothing reads the window size on the server.
  return desktop ? <Floating /> : null;
}

function Floating() {
  const { notes: hasNotes } = useFeatures();
  const [layout, setLayout] = useState<Layout>(readLayout);
  const [phase, setPhase] = useState<"closed" | "open" | "closing">("closed");
  const [mini, setMini] = useState(false);
  const [locked, setLocked] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const update = useCallback((patch: Partial<Layout>) => setLayout((l) => fit({ ...l, ...patch })), []);

  useEffect(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify(layout));
    } catch {
      // Not remembered this time; nothing else depends on it.
    }
  }, [layout]);

  useEffect(() => {
    const onResize = () => setLayout((l) => fit(l));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const openNotes = useCallback(() => {
    if (!hasNotes) return setLocked(true);
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setPhase("open");
  }, [hasNotes]);

  const closeNotes = useCallback(() => {
    setPhase("closing");
    closeTimer.current = setTimeout(() => {
      setPhase("closed");
      setMini(false);
    }, 160);
  }, []);

  // Alt + N opens and closes (by key position, so it works on any layout).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.code !== "KeyN") return;
      e.preventDefault();
      if (phaseRef.current === "open") closeNotes();
      else openNotes();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openNotes, closeNotes]);

  // While it's on screen, dialogs leave it usable.
  useEffect(() => {
    setNotesWindowOpen(phase === "open");
    return () => setNotesWindowOpen(false);
  }, [phase]);

  // Docked: the page makes room instead of being covered.
  const dockSpace = phase === "open" && layout.docked ? layout.dockW : 0;
  useEffect(() => {
    const root = document.documentElement.style;
    if (dockSpace) root.setProperty("--notes-dock", `${dockSpace}px`);
    else root.removeProperty("--notes-dock");
    return () => {
      root.removeProperty("--notes-dock");
    };
  }, [dockSpace]);

  return createPortal(
    <>
      {phase === "closed" && (
        <EdgeTab at={layout.tabAt} locked={!hasNotes} onMove={(tabAt) => update({ tabAt })} onOpen={openNotes} />
      )}
      {phase !== "closed" && (
        <NotesWindow
          layout={layout}
          update={update}
          mini={mini && !layout.docked}
          setMini={setMini}
          closing={phase === "closing"}
          onClose={closeNotes}
        />
      )}
      {locked && (
        <PremiumLockedDialog
          feature="Notes"
          description="Keep a private notepad right inside Jobtiva: interview prep, questions to ask and follow-up ideas, always one click away."
          onClose={() => setLocked(false)}
        />
      )}
    </>,
    document.body,
  );
}

/* ---------------- the tab on the right edge ---------------- */

function EdgeTab({ at, locked, onMove, onOpen }: { at: number; locked: boolean; onMove: (at: number) => void; onOpen: () => void }) {
  const dragged = useRef(false);
  return (
    <button
      type="button"
      data-tour="notes"
      aria-label={locked ? "My notes (not on your plan)" : "Open my notes (Alt + N)"}
      title={locked ? "Notes are on higher plans" : "Notes (Alt + N). Drag to move this tab."}
      style={{ top: `${at * 100}%` }}
      onPointerDown={(e) => {
        dragged.current = false;
        const start = at * window.innerHeight;
        track(e, (_dx, dy) => {
          if (Math.abs(dy) > 4) dragged.current = true;
          if (dragged.current) onMove((start + dy) / window.innerHeight);
        });
      }}
      // A click that ended a drag doesn't open it; keyboard clicks always do.
      onClick={(e) => {
        if (e.detail === 0 || !dragged.current) onOpen();
      }}
      className="group fixed right-0 z-[60] flex w-9 touch-none flex-col items-center gap-2 rounded-l-xl border border-r-0 border-primary/30 bg-card/95 py-3 text-primary shadow-lg backdrop-blur transition-[width,background-color] duration-200 select-none hover:w-11 hover:bg-primary hover:text-primary-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none motion-reduce:transition-none"
    >
      <NotebookPen className="size-5 transition-transform duration-200 group-hover:-rotate-12 motion-reduce:transition-none" aria-hidden />
      <span className="text-xs font-medium tracking-wide [writing-mode:vertical-rl]">Notes</span>
      {locked && <Lock className="size-3" aria-hidden />}
    </button>
  );
}

/* ---------------- the window ---------------- */

const HANDLES: { dir: string; cls: string }[] = [
  { dir: "n", cls: "-top-1 right-3 left-3 h-2 cursor-ns-resize" },
  { dir: "s", cls: "right-3 -bottom-1 left-3 h-2 cursor-ns-resize" },
  { dir: "e", cls: "top-3 -right-1 bottom-3 w-2 cursor-ew-resize" },
  { dir: "w", cls: "top-3 bottom-3 -left-1 w-2 cursor-ew-resize" },
  { dir: "ne", cls: "-top-1.5 -right-1.5 size-4 cursor-nesw-resize" },
  { dir: "nw", cls: "-top-1.5 -left-1.5 size-4 cursor-nwse-resize" },
  { dir: "se", cls: "-right-1.5 -bottom-1.5 size-4 cursor-nwse-resize" },
  { dir: "sw", cls: "-bottom-1.5 -left-1.5 size-4 cursor-nesw-resize" },
];

const iconBtn =
  "inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&_svg]:size-4";

function NotesWindow({
  layout,
  update,
  mini,
  setMini,
  closing,
  onClose,
}: {
  layout: Layout;
  update: (patch: Partial<Layout>) => void;
  mini: boolean;
  setMini: (v: boolean) => void;
  closing: boolean;
  onClose: () => void;
}) {
  const doc = useNotesDoc();
  const { docked, seeThrough } = layout;
  const box = useRef<HTMLDivElement>(null);
  const [moving, setMoving] = useState(false);

  // Start typing straight away once the note has loaded, at the end of it.
  useEffect(() => {
    if (!doc.loaded || doc.loadError) return;
    const editor = box.current?.querySelector<HTMLElement>("[contenteditable]");
    if (!editor) return;
    editor.focus();
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    editor.scrollTop = editor.scrollHeight;
  }, [doc.loaded, doc.loadError]);

  function dragWindow(e: React.PointerEvent) {
    if (docked || e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    const { x, y } = layout;
    setMoving(true);
    track(e, (dx, dy) => update({ x: x + dx, y: y + dy }), () => setMoving(false));
  }

  function resize(dir: string) {
    return (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      const s = { ...layout };
      track(e, (dx, dy) => {
        if (docked) return update({ dockW: s.dockW - dx });
        const patch: Partial<Layout> = {};
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        if (dir.includes("e")) patch.w = clamp(s.w + dx, MIN_W, vw - s.x);
        if (dir.includes("s")) patch.h = clamp(s.h + dy, MIN_H, vh - s.y);
        if (dir.includes("w")) {
          patch.w = clamp(s.w - dx, MIN_W, s.x + s.w);
          patch.x = s.x + s.w - patch.w;
        }
        if (dir.includes("n")) {
          patch.h = clamp(s.h - dy, MIN_H, s.y + s.h);
          patch.y = s.y + s.h - patch.h;
        }
        update(patch);
      });
    };
  }

  // Arrow keys on the title bar move it; with Shift they resize.
  function onBarKey(e: React.KeyboardEvent) {
    const step = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[e.key];
    if (!step || docked || e.target !== e.currentTarget) return;
    e.preventDefault();
    const [dx, dy] = step;
    update(e.shiftKey ? { w: layout.w + dx, h: layout.h + dy } : { x: layout.x + dx, y: layout.y + dy });
  }

  const style: React.CSSProperties = docked
    ? { top: 0, right: 0, bottom: 0, width: layout.dockW }
    : { left: layout.x, top: layout.y, width: layout.w, height: mini ? undefined : layout.h, transformOrigin: "right center" };

  return (
    <div
      ref={box}
      role="dialog"
      aria-label="My notes"
      style={style}
      // Keys typed here stay here: Esc closes the notepad, not a dialog behind it.
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
          e.preventDefault();
          void doc.save();
        }
      }}
      className={cn(
        "pointer-events-auto fixed z-[60] flex flex-col border border-primary/25 text-popover-foreground shadow-2xl",
        docked ? "rounded-l-2xl border-r-0" : "rounded-2xl",
        seeThrough ? "bg-popover/60" : "bg-popover",
        moving && "shadow-[0_24px_60px_-12px_rgb(0_0_0/0.35)]",
        closing
          ? "animate-out fill-mode-forwards fade-out-0 zoom-out-50 slide-out-to-right-24 duration-150"
          : "animate-in fade-in-0 zoom-in-50 slide-in-from-right-24 duration-200",
        "motion-reduce:animate-none",
      )}
    >
      <div
        tabIndex={0}
        aria-label="Notes title bar. Drag to move, double-click to minimize, arrow keys move, Shift and arrows resize."
        onPointerDown={dragWindow}
        onDoubleClick={(e) => {
          if (!docked && !(e.target as HTMLElement).closest("button")) setMini(!mini);
        }}
        onKeyDown={onBarKey}
        className={cn(
          "flex shrink-0 touch-none items-center gap-1 py-1.5 pr-1.5 pl-3 select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
          docked ? "rounded-tl-2xl" : cn("rounded-t-2xl", moving ? "cursor-grabbing" : "cursor-grab"),
          !mini && "border-b",
          !seeThrough && "bg-primary/5",
          mini && "rounded-b-2xl",
        )}
      >
        <NotebookPen className="size-4 shrink-0 text-primary" aria-hidden />
        <span className="min-w-0 flex-1 truncate pl-1 text-sm font-medium">My notes</span>
        <button type="button" className={cn(iconBtn, seeThrough && "text-primary")} onClick={() => update({ seeThrough: !seeThrough })} aria-pressed={seeThrough} aria-label="See-through" title="See-through">
          {seeThrough ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
        </button>
        <button type="button" className={iconBtn} onClick={() => { setMini(false); update({ docked: !docked }); }} aria-label={docked ? "Float again" : "Dock to the side"} title={docked ? "Float again" : "Dock to the side"}>
          {docked ? <PanelRightClose aria-hidden /> : <PanelRightOpen aria-hidden />}
        </button>
        {!docked && (
          <button type="button" className={iconBtn} onClick={() => setMini(!mini)} aria-label={mini ? "Expand" : "Minimize"} title={mini ? "Expand" : "Minimize"}>
            {mini ? <Maximize2 aria-hidden /> : <Minus aria-hidden />}
          </button>
        )}
        <button type="button" className={iconBtn} onClick={onClose} aria-label="Close notes" title="Close (Esc)">
          <X aria-hidden />
        </button>
      </div>

      {/* Hidden, not removed, when minimized: the text and cursor stay put. */}
      <div className={cn("flex min-h-0 flex-1 flex-col gap-1.5 p-2", mini && "hidden")}>
        {!doc.loaded ? (
          <div className="flex-1 animate-pulse rounded-lg bg-muted" />
        ) : doc.loadError ? (
          <p className="p-2 text-sm text-destructive">{doc.loadError}</p>
        ) : (
          <RichText
            value={doc.html}
            onChange={doc.change}
            placeholder="Write anything: prep notes, questions to ask, salary thoughts…"
            ariaLabel="My notes"
            className="flex min-h-0 flex-1 flex-col"
            editorClassName="min-h-0 flex-1 overflow-y-auto"
          />
        )}
        <div className="flex shrink-0 justify-between gap-2 px-1 text-[11px]">
          <span role="status" className={cn("min-w-0 truncate", doc.state === "error" ? "text-destructive" : "text-muted-foreground")}>
            {doc.status}
          </span>
          <span className={cn("shrink-0 tabular-nums", doc.over ? "font-medium text-destructive" : "text-muted-foreground")}>
            {doc.chars.toLocaleString("en-IN")} / {NOTES_MAX.toLocaleString("en-IN")}
          </span>
        </div>
      </div>

      {!mini &&
        (docked ? (
          <div aria-hidden onPointerDown={resize("w")} className="absolute top-3 bottom-3 -left-1 w-2 cursor-ew-resize touch-none" />
        ) : (
          HANDLES.map((h) => <div key={h.dir} aria-hidden onPointerDown={resize(h.dir)} className={cn("absolute touch-none", h.cls)} />)
        ))}
    </div>
  );
}

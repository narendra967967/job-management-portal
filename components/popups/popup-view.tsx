"use client";

// A popup, drawn from its design (docs/popups/plan.md). The admin preview uses
// this same component as the site will, on purpose: it's the one exception to
// admin and user screens sharing nothing, because a preview that could differ
// from the real thing would be worthless.
//
// It fills its parent, which decides what "the screen" is: the preview's frame
// here, the window on the site. Styles are inline, so the page around it and
// the design can't affect each other.

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ImageIcon, X } from "lucide-react";
import { PopupFrame } from "@/components/popups/popup-frame";
import { isBar, layoutOf, SHADOWS, widthOf, type PopupContent, type PopupDesign } from "@/lib/popups/model";
import { fillPieces, fillText, startPieces, type PieceData, type PieceHandlers } from "@/lib/popups/pieces";
import type { PopupRules } from "@/lib/popups/rules";

type Css = React.CSSProperties;

const BUTTON_PAD = { sm: "8px 14px", md: "11px 20px", lg: "14px 28px" } as const;
const BUTTON_TEXT = { sm: 14, md: 15, lg: 17 } as const;

/** How far in from the edge the cross reaches, at its largest. */
const CROSS = 48;

const ROW = { t: "flex-start", m: "center", b: "flex-end" } as const;
const COL = { l: "flex-start", c: "center", r: "flex-end" } as const;

function placement(d: PopupDesign): Css {
  if (d.type === "top-bar") return { alignItems: "flex-start", justifyContent: "center" };
  if (d.type === "bottom-bar" || d.type === "sheet") return { alignItems: "flex-end", justifyContent: "center" };
  const [row, col] = d.position as unknown as [keyof typeof ROW, keyof typeof COL];
  return { alignItems: ROW[row], justifyContent: COL[col], padding: d.offset };
}

/** Where it comes from, and goes back to. */
function hidden(d: PopupDesign): Keyframe {
  if (d.motion.kind === "zoom") return { opacity: 0, transform: "scale(0.9)" };
  if (d.motion.kind !== "slide") return { opacity: 0, transform: "none" };
  if (d.type === "top-bar") return { opacity: 1, transform: "translateY(-105%)" };
  if (d.type === "bottom-bar" || d.type === "sheet") return { opacity: 1, transform: "translateY(105%)" };
  if (d.position[1] === "l") return { opacity: 0, transform: "translateX(-80px)" };
  if (d.position[1] === "r") return { opacity: 0, transform: "translateX(80px)" };
  return { opacity: 0, transform: `translateY(${d.position[0] === "t" ? -80 : 80}px)` };
}
const SHOWN: Keyframe = { opacity: 1, transform: "none" };

const still = (d: PopupDesign) => d.motion.kind === "none" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// useLayoutEffect starts the movement before the first paint; the server has no layout.
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function PopupView({
  design: d,
  content: c,
  data,
  closing,
  onClose,
  onMain,
  onLink,
  play = 0,
  preview = false,
  live = false,
  touch = false,
}: {
  design: PopupDesign;
  /** Its HTML must already be cleaned (lib/popups/clean.ts). */
  content: PopupContent;
  /** What the pieces in the text turn into. Keep the same object between renders. */
  data: PieceData;
  /** Leave out to have only the close button. */
  closing?: PopupRules["close"];
  /** Called once it has finished leaving the screen. */
  onClose?: () => void;
  /** The main button. It closes the popup after this when the rules say so. */
  onMain?: () => void;
  /** Any other link in it. */
  onLink?: PieceHandlers["onLink"];
  /** Change it to run the opening movement again. */
  play?: number;
  /** In the editor: a missing picture shows where it would be. */
  preview?: boolean;
  /** On the site: Esc closes it, and one that covers the page takes the focus. */
  live?: boolean;
  /** On a phone: every button is big enough for a finger. */
  touch?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const behind = useRef<HTMLDivElement>(null);
  const headingId = useId();
  const bar = isBar(d);
  const layout = layoutOf(d);
  // The latest design, so changing a color doesn't run the movement again.
  const now = useRef(d);
  now.current = d;

  useBeforePaint(() => {
    const cur = now.current;
    if (play < 0 || still(cur)) return;
    const timing = { duration: cur.motion.ms, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };
    const running = [box.current?.animate([hidden(cur), SHOWN], timing), behind.current?.animate([{ opacity: 0 }, { opacity: 1 }], timing)];
    return () => running.forEach((a) => a?.cancel());
  }, [play]);

  // The cross can wait a few seconds, counted from each opening.
  const delay = closing?.delay ?? 0;
  const [canClose, setCanClose] = useState(delay === 0);
  useEffect(() => {
    setCanClose(delay === 0);
    if (!delay) return;
    const t = setTimeout(() => setCanClose(true), delay * 1000);
    return () => clearTimeout(t);
  }, [delay, play]);
  const auto = closing?.auto ?? null;
  useEffect(() => {
    if (auto === null) return;
    const t = setTimeout(() => latest.current.onClose(), auto * 1000);
    return () => clearTimeout(t);
  }, [auto, play]);

  function main() {
    onMain?.();
    if (closing?.onButton) close();
  }

  const left = useRef(false);
  useEffect(() => {
    left.current = false;
  }, [play]);
  function close() {
    // Two ways out at once, such as a click just as its time runs out, count once.
    if (!onClose || left.current) return;
    left.current = true;
    if (still(d) || !box.current) return onClose();
    const timing = { duration: Math.min(d.motion.ms, 300), easing: "ease-in", fill: "forwards" as const };
    behind.current?.animate([{ opacity: 1 }, { opacity: 0 }], timing);
    box.current.animate([SHOWN, hidden(d)], timing).finished.then(onClose, () => {});
  }

  // What the text's own links and pieces call, always the newest.
  const latest = useRef<PieceHandlers>({ onMain: main, onClose: close, onLink: () => {} });
  latest.current = { onMain: main, onClose: close, onLink: (e, href) => onLink?.(e, href) };
  const covers = d.backdrop.kind !== "none";
  useEffect(() => {
    if (!live) return;
    if (covers) box.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      // A menu or window of the page's own gets Esc first.
      if (e.key === "Escape" && !document.querySelector("[data-base-ui-inert]")) latest.current.onClose();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [live, covers]);

  const own = c.mode === "html";
  const bodyRef = useRef<HTMLDivElement>(null);
  const body = useMemo(() => (own ? "" : fillPieces(c.body, data)), [own, c.body, data]);
  useEffect(() => {
    if (!bodyRef.current) return;
    return startPieces(bodyRef.current, data, { onMain: () => latest.current.onMain(), onClose: () => latest.current.onClose(), onLink: (e, href) => latest.current.onLink(e, href) });
  }, [body, data]);

  const picture = (style: Css) =>
    d.image.url ? (
      // eslint-disable-next-line @next/next/no-img-element -- any address the admin chose, at any size
      <img src={d.image.url} alt={d.image.alt} style={{ display: "block", objectFit: "cover", ...style }} />
    ) : preview ? (
      <span aria-hidden style={{ display: "flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(135deg, #c7d2fe, #fbcfe8)", color: "#4338ca", ...style }}>
        <ImageIcon size={36} />
      </span>
    ) : null;

  const fill = d.box.fill === "gradient" ? `linear-gradient(${d.box.angle}deg, ${d.box.color}, ${d.box.color2})` : d.box.color;
  const radius = d.type === "sheet" ? `${d.box.radius}px ${d.box.radius}px 0 0` : d.box.radius;
  const sideways = layout === "image-left" || layout === "image-right";

  const closeButton = canClose && (
    <button
      type="button"
      aria-label="Close"
      onClick={close}
      style={{
        position: "absolute",
        zIndex: 2,
        // A 44px target around a smaller cross.
        width: 44,
        height: 44,
        ...(d.close.place === "outside" && !bar ? { top: -44 } : bar ? { top: "50%", marginTop: -22 } : { top: 4 }),
        [d.close.side]: d.close.place === "outside" && !bar ? -6 : 4,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        border: 0,
        padding: 0,
        background: "transparent",
        color: d.close.color,
        cursor: "pointer",
      }}
    >
      <span
        style={{
          display: "flex",
          padding: 5,
          borderRadius: 999,
          ...(d.close.style === "circle" ? { background: "rgb(255 255 255 / 0.92)", color: "#0f172a", boxShadow: "0 1px 4px rgb(0 0 0 / 0.25)" } : {}),
        }}
      >
        <X size={d.close.size} aria-hidden />
      </span>
    </button>
  );

  // Room beside the heading for the cross, so a long one never runs under it.
  // Not needed when the cross is above the box or over the picture.
  const overPicture = layout === "image-top" || (sideways && (layout === "image-left") === (d.close.side === "left"));
  const room = bar || d.close.place === "outside" || overPicture ? 0 : Math.max(0, CROSS - d.box.padding);
  const beside: Css = room ? (d.align === "center" ? { paddingLeft: room, paddingRight: room } : { [d.close.side === "right" ? "paddingRight" : "paddingLeft"]: room }) : {};

  const words = (
    <div style={bar ? { flex: "1 1 220px", minWidth: 0 } : undefined}>
      {c.heading && (
        <p id={headingId} role="heading" aria-level={2} style={{ marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: bar ? 8 : 0, fontSize: d.heading.size, lineHeight: 1.25, fontWeight: 700, color: d.heading.color, overflowWrap: "anywhere", ...beside, ...(bar ? { display: "inline" } : {}) }}>
          {fillText(c.heading, data)}
        </p>
      )}
      {body && (
        <div
          ref={bodyRef}
          className={bar ? "popup-body popup-body-bar" : "popup-body"}
          style={{ margin: bar || !c.heading ? 0 : "10px 0 0", fontSize: d.text.size, lineHeight: 1.55, color: d.text.color, overflowWrap: "anywhere", ...(bar ? { display: "inline" } : {}) }}
          dangerouslySetInnerHTML={{ __html: body }}
        />
      )}
    </div>
  );

  const pad = BUTTON_PAD[d.button.size];
  const fontSize = BUTTON_TEXT[d.button.size];
  const common: Css = { minHeight: !touch && (bar || d.button.size === "sm") ? 36 : 44, padding: pad, fontSize, fontWeight: 600, lineHeight: 1.2, borderRadius: d.button.radius, cursor: "pointer", fontFamily: "inherit" };
  const buttons = (c.button.label || c.second.label) && (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 10,
        ...(bar ? { flex: "0 0 auto" } : { marginTop: 20, justifyContent: d.align === "center" ? "center" : "flex-start", ...(d.button.full ? { flexDirection: "column" } : {}) }),
      }}
    >
      {c.button.label && (
        <button type="button" onClick={main} style={{ ...common, border: 0, background: d.button.color, color: d.button.textColor }}>
          {fillText(c.button.label, data)}
        </button>
      )}
      {c.second.label && (
        <button type="button" onClick={(e) => (c.second.action === "open" ? onLink?.(e.nativeEvent, c.second.href) : close())} style={{ ...common, background: "transparent", color: d.second.color, border: d.second.style === "outline" ? `1px solid ${d.second.color}` : "1px solid transparent" }}>
          {fillText(c.second.label, data)}
        </button>
      )}
    </div>
  );

  // Each side on its own: mixed with a plain "padding", one could stay behind when the design changes.
  const pads: Css = { paddingTop: d.box.padding, paddingBottom: d.box.padding, paddingLeft: d.box.padding, paddingRight: d.box.padding };
  const inner: Css = bar
    ? { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 16px", ...pads, [d.close.side === "right" ? "paddingRight" : "paddingLeft"]: d.box.padding + 40, maxWidth: 1200, margin: "0 auto" }
    : { position: "relative", flex: "1 1 0", minWidth: 0, alignSelf: "center", ...pads, textAlign: d.align };

  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", overflow: "hidden", boxSizing: "border-box", pointerEvents: "none", ...placement(d) }}>
      {d.backdrop.kind !== "none" && (
        <div
          ref={behind}
          aria-hidden
          onClick={closing?.outside ? close : undefined}
          style={{
            position: "absolute",
            inset: 0,
            pointerEvents: "auto",
            background: `rgb(${d.backdrop.kind === "light" ? "255 255 255" : "15 23 42"} / ${d.backdrop.strength / 100})`,
            ...(d.backdrop.kind === "blur" ? { backdropFilter: "blur(6px)" } : {}),
          }}
        />
      )}
      <div
        ref={box}
        role="dialog"
        tabIndex={-1}
        aria-modal={covers || undefined}
        {...(own || !c.heading ? { "aria-label": fillText(c.heading, data) || "Message" } : { "aria-labelledby": headingId })}
        style={{ position: "relative", pointerEvents: "auto", outline: "none", width: "100%", maxWidth: bar ? "none" : d.type === "sheet" ? Math.max(widthOf(d), 560) : widthOf(d), maxHeight: "100%", display: "flex" }}
      >
        {closeButton}
        <div
          style={{
            position: "relative",
            width: "100%",
            maxHeight: "100%",
            overflowY: "auto",
            overscrollBehavior: "contain",
            boxSizing: "border-box",
            background: fill,
            borderRadius: radius,
            border: d.box.borderWidth ? `${d.box.borderWidth}px solid ${d.box.borderColor}` : 0,
            boxShadow: SHADOWS[d.box.shadow],
            ...(sideways && !own ? { display: "flex", flexDirection: layout === "image-right" ? "row-reverse" : "row" } : {}),
          }}
        >
          {own ? (
            <PopupFrame html={c.html} css={c.css} data={data} title={fillText(c.heading, data) || "Message"} on={{ onMain: main, onClose: close, onLink: (e, href) => onLink?.(e, href) }} />
          ) : (
            <>
              {layout === "image-top" && picture({ width: "100%", height: d.image.height })}
              {sideways && picture({ width: "42%", minHeight: d.image.height, flex: "0 0 42%" })}
              {layout === "image-bg" && (
                <>
                  {picture({ position: "absolute", inset: 0, width: "100%", height: "100%" })}
                  <span aria-hidden style={{ position: "absolute", inset: 0, background: `rgb(15 23 42 / ${d.image.shade / 100})` }} />
                </>
              )}
              <div style={inner}>
                {words}
                {buttons}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

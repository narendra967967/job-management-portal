"use client";

// A popup, drawn from its design (docs/popups/plan.md). The admin preview uses
// this same component as the site will, on purpose: it's the one exception to
// admin and user screens sharing nothing, because a preview that could differ
// from the real thing would be worthless.
//
// It fills its parent, which decides what "the screen" is: the preview's frame
// here, the window on the site. Styles are inline, so the page around it and
// the design can't affect each other.

import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { ImageIcon, X } from "lucide-react";
import { isBar, layoutOf, SHADOWS, widthOf, type PopupContent, type PopupDesign } from "@/lib/popups/model";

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
  onClose,
  onButton,
  play = 0,
  preview = false,
}: {
  design: PopupDesign;
  content: PopupContent;
  /** Called once it has finished leaving the screen. */
  onClose?: () => void;
  onButton?: () => void;
  /** Change it to run the opening movement again. */
  play?: number;
  /** In the editor: a missing picture shows where it would be. */
  preview?: boolean;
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

  function close() {
    if (!onClose) return;
    if (still(d) || !box.current) return onClose();
    const timing = { duration: Math.min(d.motion.ms, 300), easing: "ease-in", fill: "forwards" as const };
    behind.current?.animate([{ opacity: 1 }, { opacity: 0 }], timing);
    box.current.animate([SHOWN, hidden(d)], timing).finished.then(onClose, () => {});
  }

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

  const closeButton = (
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
        <p id={headingId} role="heading" aria-level={2} style={{ margin: 0, fontSize: d.heading.size, lineHeight: 1.25, fontWeight: 700, color: d.heading.color, overflowWrap: "anywhere", ...beside, ...(bar ? { display: "inline", marginRight: 8 } : {}) }}>
          {c.heading}
        </p>
      )}
      {c.text && <p style={{ margin: bar ? 0 : "10px 0 0", fontSize: d.text.size, lineHeight: 1.55, color: d.text.color, overflowWrap: "anywhere", ...(bar ? { display: "inline" } : {}) }}>{c.text}</p>}
    </div>
  );

  const pad = BUTTON_PAD[d.button.size];
  const fontSize = BUTTON_TEXT[d.button.size];
  const common: Css = { minHeight: bar || d.button.size === "sm" ? 36 : 44, padding: pad, fontSize, fontWeight: 600, lineHeight: 1.2, borderRadius: d.button.radius, cursor: "pointer", fontFamily: "inherit" };
  const buttons = (c.button || c.second) && (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 10,
        ...(bar ? { flex: "0 0 auto" } : { marginTop: 20, justifyContent: d.align === "center" ? "center" : "flex-start", ...(d.button.full ? { flexDirection: "column" } : {}) }),
      }}
    >
      {c.button && (
        <button type="button" onClick={onButton} style={{ ...common, border: 0, background: d.button.color, color: d.button.textColor }}>
          {c.button}
        </button>
      )}
      {c.second && (
        <button type="button" onClick={close} style={{ ...common, background: "transparent", color: d.second.color, border: d.second.style === "outline" ? `1px solid ${d.second.color}` : "1px solid transparent" }}>
          {c.second}
        </button>
      )}
    </div>
  );

  const body: Css = bar
    ? { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 16px", padding: d.box.padding, [d.close.side === "right" ? "paddingRight" : "paddingLeft"]: d.box.padding + 40, maxWidth: 1200, margin: "0 auto" }
    : { position: "relative", flex: "1 1 0", minWidth: 0, alignSelf: "center", padding: d.box.padding, textAlign: d.align };

  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", overflow: "hidden", boxSizing: "border-box", pointerEvents: "none", ...placement(d) }}>
      {d.backdrop.kind !== "none" && (
        <div
          ref={behind}
          aria-hidden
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
        aria-modal={d.backdrop.kind !== "none" || undefined}
        aria-labelledby={c.heading ? headingId : undefined}
        style={{ position: "relative", pointerEvents: "auto", width: "100%", maxWidth: bar ? "none" : d.type === "sheet" ? Math.max(widthOf(d), 560) : widthOf(d), maxHeight: "100%", display: "flex" }}
      >
        {closeButton}
        <div
          style={{
            position: "relative",
            width: "100%",
            maxHeight: "100%",
            overflowY: "auto",
            boxSizing: "border-box",
            background: fill,
            borderRadius: radius,
            border: d.box.borderWidth ? `${d.box.borderWidth}px solid ${d.box.borderColor}` : 0,
            boxShadow: SHADOWS[d.box.shadow],
            ...(sideways ? { display: "flex", flexDirection: layout === "image-right" ? "row-reverse" : "row" } : {}),
          }}
        >
          {layout === "image-top" && picture({ width: "100%", height: d.image.height })}
          {sideways && picture({ width: "42%", minHeight: d.image.height, flex: "0 0 42%" })}
          {layout === "image-bg" && (
            <>
              {picture({ position: "absolute", inset: 0, width: "100%", height: "100%" })}
              <span aria-hidden style={{ position: "absolute", inset: 0, background: `rgb(15 23 42 / ${d.image.shade / 100})` }} />
            </>
          )}
          <div style={body}>
            {words}
            {buttons}
          </div>
        </div>
      </div>
    </div>
  );
}

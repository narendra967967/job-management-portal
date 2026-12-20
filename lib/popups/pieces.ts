// Ready-made pieces inside a popup (docs/popups/plan.md, Content tab): the first
// name, the plan, the discount code with its Copy button, and the countdown.
// They work the same in a popup's own text and in someone's HTML in a frame.

export const TOKENS = { firstName: "{{first_name}}", plan: "{{plan_name}}", code: "{{code}}", countdown: "{{countdown}}" } as const;

export interface PieceData {
  /** Null for someone who isn't logged in. */
  firstName: string | null;
  planName: string | null;
  code: string;
  /** What the countdown runs to (ISO). */
  endsAt: string | null;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** "2d 03h 12m 09s", and "0m 00s" once it's over. */
export function countdownText(endsAt: string, now = Date.now()): string {
  const s = Math.max(0, Math.floor((Date.parse(endsAt) - now) / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  const [d, h, m] = [Math.floor(s / 86_400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60];
  return `${d ? `${d}d ` : ""}${d || h ? `${two(h)}h ` : ""}${d || h ? two(m) : m}m ${two(s % 60)}s`;
}

const names = (text: string, d: PieceData) => text.replaceAll(TOKENS.firstName, d.firstName || "there").replaceAll(TOKENS.plan, d.planName || "your plan");

/** A heading or a button: words only. */
export const fillText = (text: string, d: PieceData) => names(text, d).replaceAll(TOKENS.code, d.code).replaceAll(TOKENS.countdown, d.endsAt ? countdownText(d.endsAt) : "");

const BOX = "display:inline-flex;align-items:center;gap:10px;border:1.5px dashed currentColor;border-radius:8px;padding:6px 8px 6px 14px;font-weight:700;letter-spacing:0.05em";
const COPY = "border:0;border-radius:6px;padding:6px 12px;min-height:32px;background:rgb(127 127 127 / 0.22);color:inherit;font:inherit;font-size:0.85em;font-weight:600;letter-spacing:0;cursor:pointer";

/** Put the pieces into cleaned HTML. Inside a tag, such as a link's address, they go in as plain words. */
export function fillPieces(html: string, d: PieceData): string {
  const safe: PieceData = { ...d, firstName: d.firstName && esc(d.firstName), planName: d.planName && esc(d.planName), code: esc(d.code) };
  return html
    .split(/(<[^>]*>)/)
    .map((part) => {
      if (part.startsWith("<")) return fillText(part, safe);
      return names(part, safe)
        .replaceAll(TOKENS.code, d.code ? `<span style="${BOX}"><span>${safe.code}</span><button type="button" data-popup-copy style="${COPY}">Copy</button></span>` : "")
        .replaceAll(TOKENS.countdown, d.endsAt ? `<span data-popup-countdown role="timer" style="font-variant-numeric:tabular-nums;font-weight:700">${countdownText(d.endsAt)}</span>` : "");
    })
    .join("");
}

export interface PieceHandlers {
  /** A link to #main, the popup's main button. */
  onMain: () => void;
  /** A link to #close. */
  onClose: () => void;
  onLink: (e: Event, href: string) => void;
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Make the pieces in `root` work. Returns how to stop them. */
export function startPieces(root: HTMLElement, d: PieceData, on: PieceHandlers): () => void {
  const click = (e: Event) => {
    const at = e.target as Element | null;
    const button = at?.closest?.<HTMLElement>("[data-popup-copy]");
    if (button) {
      void copy(d.code).then((ok) => {
        button.textContent = ok ? "Copied" : "Press Ctrl+C";
        setTimeout(() => (button.textContent = "Copy"), 2000);
      });
      return;
    }
    const href = at?.closest?.("a")?.getAttribute("href");
    if (href === null || href === undefined) return;
    if (href === "#close" || href === "#main") {
      e.preventDefault();
      return href === "#close" ? on.onClose() : on.onMain();
    }
    on.onLink(e, href);
  };
  root.addEventListener("click", click);
  const clocks = root.querySelectorAll<HTMLElement>("[data-popup-countdown]");
  const tick = () => clocks.forEach((el) => (el.textContent = countdownText(d.endsAt!)));
  const timer = clocks.length && d.endsAt ? setInterval(tick, 1000) : null;
  return () => {
    root.removeEventListener("click", click);
    if (timer) clearInterval(timer);
  };
}

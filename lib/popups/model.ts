// Popups (docs/popups/plan.md): how one looks, and the limits on each setting.
// Client-safe: the editor, the preview and the popup itself all read this.

import type { CouponStatus } from "@/lib/coupons/model";
import type { PieceData } from "./pieces";
import type { PopupRules } from "./rules";

export const NAME_MAX = 80;

export const POPUP_TYPES = {
  center: "Center box",
  slide: "Corner slide-in",
  "top-bar": "Top bar",
  "bottom-bar": "Bottom bar",
  sheet: "Bottom sheet",
} as const;
export type PopupType = keyof typeof POPUP_TYPES;

export const LAYOUTS = {
  text: "Text only",
  "image-top": "Picture on top",
  "image-left": "Picture on the left",
  "image-right": "Picture on the right",
  "image-bg": "Picture behind the text",
} as const;
export type Layout = keyof typeof LAYOUTS;

/** What each type can hold. A layout it can't show falls back to text, without losing the choice. */
export const LAYOUTS_FOR: Record<PopupType, Layout[]> = {
  center: ["text", "image-top", "image-left", "image-right", "image-bg"],
  slide: ["text", "image-top", "image-left", "image-right", "image-bg"],
  sheet: ["text", "image-top", "image-bg"],
  "top-bar": ["text"],
  "bottom-bar": ["text"],
};

export const POSITIONS = {
  tl: "Top left",
  tc: "Top center",
  tr: "Top right",
  ml: "Middle left",
  mc: "Center",
  mr: "Middle right",
  bl: "Bottom left",
  bc: "Bottom center",
  br: "Bottom right",
} as const;
export type Position = keyof typeof POSITIONS;
export const CORNERS: Position[] = ["tl", "tr", "bl", "br"];

export const SIZES = { sm: 380, md: 480, lg: 660 } as const;
export type Size = keyof typeof SIZES | "custom";

export const SHADOWS = {
  none: "none",
  soft: "0 10px 30px -8px rgb(15 23 42 / 0.25)",
  strong: "0 30px 70px -12px rgb(15 23 42 / 0.5)",
} as const;

export interface PopupDesign {
  type: PopupType;
  layout: Layout;
  position: Position;
  /** Space from the edge of the screen, in px. */
  offset: number;
  size: Size;
  /** Used when size is "custom". */
  width: number;
  box: {
    fill: "color" | "gradient";
    color: string;
    color2: string;
    angle: number;
    borderWidth: number;
    borderColor: string;
    radius: number;
    shadow: keyof typeof SHADOWS;
    padding: number;
  };
  /** `shade` darkens a picture behind the text, so the text stays readable. */
  image: { url: string; alt: string; height: number; shade: number };
  align: "left" | "center";
  heading: { size: number; color: string };
  text: { size: number; color: string };
  button: { color: string; textColor: string; radius: number; size: "sm" | "md" | "lg"; full: boolean };
  second: { style: "outline" | "text"; color: string };
  close: { side: "left" | "right"; place: "inside" | "outside"; style: "plain" | "circle"; size: number; color: string };
  backdrop: { kind: "dark" | "light" | "blur" | "none"; strength: number };
  motion: { kind: "fade" | "slide" | "zoom" | "none"; ms: number };
  phone: { type: Exclude<PopupType, "slide">; image: boolean; headingSize: number };
}

/** [lowest, highest] for every number the editor lets someone change. */
export const LIMITS = {
  offset: [0, 120],
  width: [260, 960],
  angle: [0, 360],
  borderWidth: [0, 12],
  radius: [0, 48],
  padding: [8, 64],
  imageHeight: [80, 420],
  shade: [0, 90],
  headingSize: [14, 48],
  textSize: [12, 24],
  buttonRadius: [0, 32],
  closeSize: [16, 32],
  strength: [10, 95],
  ms: [100, 1000],
} as const satisfies Record<string, readonly [number, number]>;

export interface PopupContent {
  /** Written in the editor, or someone's own HTML and CSS in a closed frame. */
  mode: "editor" | "html";
  /** Also what screen readers call the popup. */
  heading: string;
  /** HTML from the editor. */
  body: string;
  /** "apply" opens the page with the popup's discount code filled in. */
  button: { label: string; action: "open" | "apply"; href: string };
  second: { label: string; action: "close" | "open"; href: string };
  html: string;
  css: string;
}

/** The longest each may be. */
export const CONTENT_MAX = { heading: 120, body: 10_000, label: 40, href: 500, html: 60_000, css: 30_000 } as const;

export const POPUP_STATUS = { draft: "Draft", scheduled: "Scheduled", active: "Active", paused: "Paused", ended: "Ended" } as const;
export type PopupStatus = keyof typeof POPUP_STATUS;

/** What an admin chose, as it's stored. The status follows from this, the dates and the code. */
export type PopupState = "draft" | "live" | "paused" | "ended";

/** A discount code, as far as popups care. */
export interface CodeInfo {
  status: CouponStatus;
  startsAt: string | null; // ISO
  endsAt: string | null;
  /** "20% off on Plans" */
  about: string;
}

/** `held` says why, when it's the code and not the admin that stopped it. */
export function statusOf(state: PopupState, dates: { startsAt: string | null; endsAt: string | null }, code: { name: string; info: CodeInfo | undefined } | null, now = Date.now()): { status: PopupStatus; held: string } {
  const as = (status: PopupStatus, held = "") => ({ status, held });
  if (state === "draft" || state === "ended") return as(state);
  if (dates.endsAt && Date.parse(dates.endsAt) <= now) return as("ended");
  const c = code?.info;
  if (code && (!c || c.status === "ended" || (c.endsAt && Date.parse(c.endsAt) <= now))) return as("ended", `The code ${code.name} has ended.`);
  if (code && c?.status === "used_up") return as("ended", `The code ${code.name} is used up.`);
  if (state === "paused") return as("paused");
  if (code && c?.status === "paused") return as("paused", `The code ${code.name} is paused.`);
  if (dates.startsAt && Date.parse(dates.startsAt) > now) return as("scheduled");
  if (code && c?.startsAt && Date.parse(c.startsAt) > now) return as("scheduled", `The code ${code.name} hasn't started.`);
  return as("active");
}

export const POPUP_AREAS = { public: "Public site", dashboard: "Dashboard", both: "Both" } as const;
export type PopupArea = keyof typeof POPUP_AREAS;

export interface Popup {
  id: string;
  name: string;
  status: PopupStatus;
  /** Why it isn't showing, when that's because of its code. */
  held: string;
  /** Ended by an admin: it can't run again. */
  final: boolean;
  area: PopupArea;
  /** 1 goes first when more than one could open. */
  priority: number;
  startsAt: string | null; // ISO
  endsAt: string | null;
  /** The discount code it's about, or "". The popup ends when the code does. */
  code: string;
  shown: number;
  clicked: number;
  design: PopupDesign;
  content: PopupContent;
  rules: PopupRules;
}

/** One line of the list. */
export type PopupRow = Omit<Popup, "design" | "content" | "rules"> & { type: PopupType };

export interface PopupResults {
  days: { day: string; shown: number; closed: number; clicked: number }[];
  pages: { page: string; shown: number; clicked: number }[];
  /** Paid orders that used its code, before GST. Null without a code. */
  sales: { orders: number; paise: number } | null;
}

/** What the site needs to show one, and nothing about why this person got it. */
export interface SitePopup {
  id: string;
  design: PopupDesign;
  content: PopupContent;
  open: PopupRules["open"];
  often: PopupRules["often"];
  close: PopupRules["close"];
  data: PieceData;
}

/** [fewest, most] different popups that may open by themselves in one visit. */
export const PER_VISIT = [1, 5] as const;

export const isBar = (d: Pick<PopupDesign, "type">) => d.type === "top-bar" || d.type === "bottom-bar";
export const layoutOf = (d: Pick<PopupDesign, "type" | "layout">): Layout => (LAYOUTS_FOR[d.type].includes(d.layout) ? d.layout : "text");
export const widthOf = (d: Pick<PopupDesign, "size" | "width">) => (d.size === "custom" ? d.width : SIZES[d.size]);

/** The same popup as a phone shows it. */
export function forPhone(d: PopupDesign): PopupDesign {
  const sideways = d.layout === "image-left" || d.layout === "image-right";
  return {
    ...d,
    type: d.phone.type,
    layout: !d.phone.image ? "text" : sideways ? "image-top" : d.layout,
    position: "mc",
    offset: 16,
    heading: { ...d.heading, size: d.phone.headingSize },
    close: { ...d.close, place: "inside" },
    box: { ...d.box, padding: Math.min(d.box.padding, 24) },
    image: { ...d.image, height: Math.min(d.image.height, 180) },
  };
}

/* ---------------- can the text be read? ---------------- */

const channel = (hex: string, at: number) => {
  const c = parseInt(hex.slice(at, at + 2), 16) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) => 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);

/** WCAG contrast between two #rrggbb colors, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Parts whose color is too close to what's behind them (WCAG AA: 4.5, or 3 for large text). */
export function hardToRead(d: PopupDesign): string[] {
  const behind = d.box.fill === "gradient" ? [d.box.color, d.box.color2] : [d.box.color];
  const worst = (color: string) => Math.min(...behind.map((b) => contrast(color, b)));
  const out: string[] = [];
  // Over a picture there's no one color to compare with; the shade setting is there for that.
  if (layoutOf(d) !== "image-bg") {
    if (worst(d.heading.color) < (d.heading.size >= 24 ? 3 : 4.5)) out.push("heading");
    if (worst(d.text.color) < 4.5) out.push("text");
  }
  if (contrast(d.button.textColor, d.button.color) < 4.5) out.push("button");
  return out;
}

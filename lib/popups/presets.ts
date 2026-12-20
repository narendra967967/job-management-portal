// Ready-made popup designs to start from (docs/popups/plan.md, Design tab).
// Picking one replaces the look; every setting can be changed after that.

import type { Popup, PopupContent, PopupDesign } from "./model";
import { DEFAULT_RULES } from "./rules";

const BRAND = "#4f39f6";

const BASE: PopupDesign = {
  type: "center",
  layout: "text",
  position: "mc",
  offset: 24,
  size: "md",
  width: 480,
  box: { fill: "color", color: "#ffffff", color2: "#eef2ff", angle: 135, borderWidth: 0, borderColor: "#e2e8f0", radius: 20, shadow: "strong", padding: 32 },
  image: { url: "", alt: "", height: 200, shade: 50 },
  align: "center",
  heading: { size: 26, color: "#0f172a" },
  text: { size: 16, color: "#475569" },
  button: { color: BRAND, textColor: "#ffffff", radius: 10, size: "md", full: false },
  second: { style: "text", color: "#475569" },
  close: { side: "right", place: "inside", style: "plain", size: 20, color: "#64748b" },
  backdrop: { kind: "dark", strength: 55 },
  motion: { kind: "zoom", ms: 250 },
  phone: { type: "sheet", image: true, headingSize: 21 },
};

type Parts = { [K in keyof PopupDesign]?: PopupDesign[K] extends object ? Partial<PopupDesign[K]> : PopupDesign[K] };
const design = (p: Parts): PopupDesign => {
  const out = structuredClone(BASE) as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(p)) out[k] = v !== null && typeof v === "object" ? { ...(out[k] as object), ...v } : v;
  return out as unknown as PopupDesign;
};

export interface Preset {
  id: string;
  name: string;
  design: PopupDesign;
  content: PopupContent;
}

/** Words to start with: a heading, a line of text, a main button and a way out. */
export const content = (heading: string, text: string, button: string, href: string, second = ""): PopupContent => ({
  mode: "editor",
  heading,
  body: `<p>${text}</p>`,
  button: { label: button, action: "open", href },
  second: { label: second, action: "close", href: "" },
  html: "",
  css: "",
});

const OFFER = content("20% off Pro until December 31", "Use the code {{code}} when you pay, monthly or yearly.", "See the plans", "/pricing", "Not now");

export const PRESETS: Preset[] = [
  { id: "clean", name: "Clean white", design: design({}), content: OFFER },
  {
    id: "brand",
    name: "Brand gradient",
    design: design({
      box: { fill: "gradient", color: BRAND, color2: "#7e22ce", angle: 135 },
      heading: { size: 28, color: "#ffffff" },
      text: { color: "#f5f3ff" },
      button: { color: "#ffffff", textColor: "#3b21c4", size: "lg" },
      second: { color: "#ffffff" },
      close: { color: "#ffffff" },
    }),
    content: OFFER,
  },
  {
    id: "split",
    name: "Picture beside the text",
    design: design({ layout: "image-left", size: "lg", align: "left", motion: { kind: "fade" }, close: { style: "circle" } }),
    content: content("Practice before the real interview", "Answer questions for the job you want, out loud, and read your report a minute later.", "Try a mock interview", "/ai-mock-interviews"),
  },
  {
    id: "cover",
    name: "Picture behind the text",
    design: design({
      layout: "image-bg",
      heading: { size: 30, color: "#ffffff" },
      text: { color: "#ffffff" },
      button: { color: "#ffffff", textColor: "#0f172a" },
      second: { color: "#ffffff" },
      close: { color: "#ffffff" },
      box: { color: "#1e293b", padding: 44 },
    }),
    content: OFFER,
  },
  {
    id: "corner",
    name: "Corner note",
    design: design({
      type: "slide",
      position: "br",
      size: "sm",
      align: "left",
      heading: { size: 18 },
      text: { size: 14 },
      box: { radius: 16, padding: 20, borderWidth: 1 },
      button: { size: "sm" },
      backdrop: { kind: "none" },
      motion: { kind: "slide", ms: 350 },
      phone: { headingSize: 18 },
    }),
    content: content("Is your resume ready?", "Check it against a job you want. It takes about a minute.", "Check my resume", "/ats-reports", "Later"),
  },
  {
    id: "top-bar",
    name: "Top bar",
    design: design({
      type: "top-bar",
      align: "left",
      heading: { size: 16, color: "#ffffff" },
      text: { size: 14, color: "#e0e7ff" },
      box: { color: "#312e81", radius: 0, padding: 12, shadow: "soft" },
      button: { color: "#ffffff", textColor: "#312e81", size: "sm" },
      second: { color: "#ffffff" },
      close: { color: "#ffffff" },
      backdrop: { kind: "none" },
      motion: { kind: "slide", ms: 300 },
      phone: { type: "top-bar", headingSize: 15 },
    }),
    content: content("20% off Pro until December 31.", "Use the code {{code}}.", "See the plans", "/pricing"),
  },
  {
    id: "bottom-bar",
    name: "Bottom bar",
    design: design({
      type: "bottom-bar",
      align: "left",
      heading: { size: 16 },
      text: { size: 14 },
      box: { radius: 0, padding: 14, shadow: "soft", borderWidth: 1 },
      button: { size: "sm" },
      backdrop: { kind: "none" },
      motion: { kind: "slide", ms: 300 },
      phone: { type: "bottom-bar", headingSize: 15 },
    }),
    content: content("New: interviews you can talk to.", "Answer out loud and get a report.", "Try one", "/mock-interviews/ai"),
  },
  {
    id: "night",
    name: "Dark",
    design: design({
      box: { color: "#0f172a", borderWidth: 1, borderColor: "#334155" },
      heading: { color: "#f8fafc" },
      text: { color: "#cbd5e1" },
      button: { color: "#facc15", textColor: "#1c1917", full: true },
      second: { color: "#cbd5e1" },
      close: { color: "#94a3b8" },
      backdrop: { kind: "blur", strength: 40 },
    }),
    content: OFFER,
  },
];

export function blankPopup(): Popup {
  const p = structuredClone(PRESETS[0]);
  return { id: "", name: "", status: "draft", held: "", final: false, area: "public", priority: 0, startsAt: null, endsAt: null, code: "", shown: 0, clicked: 0, design: p.design, content: p.content, rules: structuredClone(DEFAULT_RULES) };
}

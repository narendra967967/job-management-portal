// What the server accepts when a popup is saved (docs/popups/plan.md). Colors and
// numbers go straight into the popup's style, so each has to be exactly that.

import { z } from "zod";
import { CONTENT_MAX, LAYOUTS, LIMITS, NAME_MAX, POPUP_AREAS, POPUP_TYPES, POSITIONS, SHADOWS, SIZES, type PopupContent, type PopupDesign } from "./model";
import { POPUP_PAGES } from "./pages";
import { CONDITIONS, MAX_CONDITIONS, MAX_CONTAINS, MAX_GROUPS, OFTEN, OPENS, RULE_LIMITS, type PopupRules } from "./rules";

const keys = <T extends object>(o: T) => z.enum(Object.keys(o) as [keyof T & string, ...(keyof T & string)[]]);
const within = ([lo, hi]: readonly [number, number]) => z.number().int().min(lo).max(hi);
const color = z.string().regex(/^#[0-9a-f]{6}$/i);

const design: z.ZodType<PopupDesign> = z.object({
  type: keys(POPUP_TYPES),
  layout: keys(LAYOUTS),
  position: keys(POSITIONS),
  offset: within(LIMITS.offset),
  size: z.enum([...(Object.keys(SIZES) as (keyof typeof SIZES)[]), "custom"]),
  width: within(LIMITS.width),
  box: z.object({
    fill: z.enum(["color", "gradient"]),
    color,
    color2: color,
    angle: within(LIMITS.angle),
    borderWidth: within(LIMITS.borderWidth),
    borderColor: color,
    radius: within(LIMITS.radius),
    shadow: keys(SHADOWS),
    padding: within(LIMITS.padding),
  }),
  // The address is the server's to set (lib/popups/data.ts); this only says whether there is one.
  image: z.object({ url: z.string().max(500), alt: z.string().max(150), height: within(LIMITS.imageHeight), shade: within(LIMITS.shade) }),
  align: z.enum(["left", "center"]),
  heading: z.object({ size: within(LIMITS.headingSize), color }),
  text: z.object({ size: within(LIMITS.textSize), color }),
  button: z.object({ color, textColor: color, radius: within(LIMITS.buttonRadius), size: z.enum(["sm", "md", "lg"]), full: z.boolean() }),
  second: z.object({ style: z.enum(["outline", "text"]), color }),
  close: z.object({ side: z.enum(["left", "right"]), place: z.enum(["inside", "outside"]), style: z.enum(["plain", "circle"]), size: within(LIMITS.closeSize), color }),
  backdrop: z.object({ kind: z.enum(["dark", "light", "blur", "none"]), strength: within(LIMITS.strength) }),
  motion: z.object({ kind: z.enum(["fade", "slide", "zoom", "none"]), ms: within(LIMITS.ms) }),
  phone: z.object({ type: z.enum(["center", "top-bar", "bottom-bar", "sheet"]), image: z.boolean(), headingSize: within(LIMITS.headingSize) }),
});

const label = z.string().trim().max(CONTENT_MAX.label);
const href = z.string().trim().max(CONTENT_MAX.href);
const content: z.ZodType<PopupContent> = z.object({
  mode: z.enum(["editor", "html"]),
  heading: z.string().trim().max(CONTENT_MAX.heading),
  body: z.string().max(CONTENT_MAX.body, "The text is too long."),
  button: z.object({ label, action: z.enum(["open", "apply"]), href }),
  second: z.object({ label, action: z.enum(["close", "open"]), href }),
  html: z.string().max(CONTENT_MAX.html, "The HTML is too long."),
  css: z.string().max(CONTENT_MAX.css, "The CSS is too long."),
});

const pages = z.array(z.enum(POPUP_PAGES.map((p) => p.path) as [string, ...string[]])).max(POPUP_PAGES.length);
const time = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d)?$/);
const rules: z.ZodType<PopupRules> = z.object({
  pages: z.object({ mode: z.enum(["all", "some"]), list: pages, contains: z.array(z.string().trim().min(1).max(300)).max(MAX_CONTAINS), except: pages }),
  groups: z.array(z.array(z.object({ id: z.string().max(100), key: keys(CONDITIONS), not: z.boolean(), value: z.string().trim().max(100), n: within(RULE_LIMITS.conditionDays) })).max(MAX_CONDITIONS)).max(MAX_GROUPS),
  open: z.object({ kind: keys(OPENS), seconds: within(RULE_LIMITS.seconds), percent: within(RULE_LIMITS.percent), pages: within(RULE_LIMITS.pages), selector: z.string().trim().max(300) }),
  often: z.object({ kind: keys(OFTEN), days: within(RULE_LIMITS.days), max: within(RULE_LIMITS.max).nullable(), stopAfterClick: z.boolean() }),
  close: z.object({ delay: within(RULE_LIMITS.closeDelay), outside: z.boolean(), auto: within(RULE_LIMITS.auto).nullable(), onButton: z.boolean() }),
  hours: z.object({ days: z.array(z.number().int().min(0).max(6)).max(7), from: time, to: time }),
});

const moment = z.string().datetime().nullable();
export const popupInputSchema = z.object({
  name: z.string().trim().min(1, "Give it a name, so you can find it later.").max(NAME_MAX, "That name is too long."),
  area: keys(POPUP_AREAS),
  startsAt: moment,
  endsAt: moment,
  code: z.string().trim().max(40),
  design,
  content,
  rules,
});
export type PopupInput = z.infer<typeof popupInputSchema>;

"use client";

// Sample popups for the admin screens (docs/popups/plan.md, steps 1 and 2).
// Kept in the browser's memory, so moving between the list and the editor works
// and a reload starts over. Removed in step 3, when they come from the database.

import { useSyncExternalStore } from "react";
import type { Popup, PopupStatus } from "./model";
import { PRESETS } from "./presets";
import { DEFAULT_RULES, type Condition, type ConditionKey, type PopupRules, type RuleNames } from "./rules";

const preset = (id: string) => structuredClone(PRESETS.find((p) => p.id === id) ?? PRESETS[0]);
const rules = (r: { [K in keyof PopupRules]?: Partial<PopupRules[K]> }): PopupRules => ({
  ...structuredClone(DEFAULT_RULES),
  pages: { ...DEFAULT_RULES.pages, ...r.pages },
  groups: (r.groups as Condition[][]) ?? [],
  open: { ...DEFAULT_RULES.open, ...r.open },
  often: { ...DEFAULT_RULES.often, ...r.often },
  close: { ...DEFAULT_RULES.close, ...r.close },
  hours: { ...DEFAULT_RULES.hours, ...r.hours },
});
const when = (key: ConditionKey, not = false, value = "", n = 30): Condition => ({ id: `${key}-${not}-${value}-${n}`, key, not, value, n });

const row = (id: string, name: string, presetId: string, rest: Omit<Popup, "id" | "name" | "design" | "content" | "code" | "rules"> & { code?: string; rules?: PopupRules; content?: Partial<Popup["content"]> }): Popup => {
  const p = preset(presetId);
  return { id, name, code: "", ...rest, rules: rest.rules ?? rules({}), design: p.design, content: { ...p.content, ...rest.content } };
};

/** Discount codes and plans, until the real ones are read (step 3). */
export const SAMPLE_CODES: { code: string; endsAt: string | null; about: string }[] = [
  { code: "NEWYEAR20", endsAt: "2026-12-31T18:29:00.000Z", about: "20% off plans" },
  { code: "PRACTICE15", endsAt: null, about: "15% off AI interview packages" },
];
export const SAMPLE_PLANS: Record<string, string> = { pro: "Pro", premium: "Premium" };
export const SAMPLE_NAMES: RuleNames = { plans: SAMPLE_PLANS, codes: Object.fromEntries(SAMPLE_CODES.map((c) => [c.code, c.endsAt])) };

interface Store {
  popups: Popup[];
  /** The switch that stops every popup at once. */
  allOff: boolean;
}

const INITIAL: Store = {
  allOff: false,
  popups: [
    row("s1", "New Year offer", "brand", { code: "NEWYEAR20", content: { body: "<p>Hi {{first_name}}, copy your code:</p><p>{{code}}</p><p>Ends in {{countdown}}</p>", button: { label: "Use it now", action: "apply", href: "/pricing" } }, rules: rules({ pages: { mode: "some", list: ["/", "/pricing"] }, groups: [[when("login", true)], [when("plan", false, "free")]], open: { kind: "delay", seconds: 10 } }), status: "active", area: "public", priority: 1, startsAt: "2026-12-15T18:30:00.000Z", endsAt: "2026-12-31T18:29:00.000Z", shown: 4820, clicked: 391 }),
    row("s2", "Resume check reminder", "corner", { rules: rules({ pages: { mode: "some", list: ["/leads", "/ready"] }, groups: [[when("age", false, "", 14)]], open: { kind: "scroll", percent: 40 }, often: { kind: "days", days: 14, max: 3 } }), status: "active", area: "dashboard", priority: 2, startsAt: null, endsAt: null, shown: 1265, clicked: 208 }),
    row("s3", "Interview practice", "split", { status: "scheduled", area: "both", priority: 3, startsAt: "2027-01-04T03:30:00.000Z", endsAt: "2027-01-31T18:29:00.000Z", shown: 0, clicked: 0 }),
    row("s4", "Yearly plans", "top-bar", { rules: rules({ open: { kind: "now" }, often: { kind: "visit" }, hours: { days: [1, 2, 3, 4, 5], from: "09:00", to: "18:00" } }), status: "paused", area: "public", priority: 4, startsAt: null, endsAt: null, shown: 9034, clicked: 172 }),
    row("s5", "Diwali offer", "night", { status: "ended", area: "both", priority: 5, startsAt: "2026-11-01T18:30:00.000Z", endsAt: "2026-11-12T18:29:00.000Z", shown: 15210, clicked: 1498 }),
    row("s6", "Spoken interviews", "bottom-bar", { status: "draft", area: "dashboard", priority: 6, startsAt: null, endsAt: null, shown: 0, clicked: 0 }),
  ],
};

let store = INITIAL;
const listeners = new Set<() => void>();
const set = (next: Store) => {
  store = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const usePopupSamples = () => useSyncExternalStore(subscribe, () => store, () => INITIAL);

const newId = () => `new-${Date.now().toString(36)}-${store.popups.length}`;

/** After every other popup, so a new one never jumps ahead or ties. */
const lastPriority = () => Math.max(0, ...store.popups.map((p) => p.priority)) + 1;

export function saveSample(p: Popup): string {
  const id = p.id || newId();
  const known = store.popups.some((x) => x.id === id);
  const next = { ...p, id };
  set({ ...store, popups: known ? store.popups.map((x) => (x.id === id ? next : x)) : [next, ...store.popups] });
  return id;
}

export function duplicateSample(id: string): string {
  const p = store.popups.find((x) => x.id === id)!;
  return saveSample({ ...structuredClone(p), id: "", name: `${p.name} (copy)`, status: "draft", priority: lastPriority(), shown: 0, clicked: 0, startsAt: null, endsAt: null });
}

export function setSampleStatus(ids: string[], status: PopupStatus) {
  set({ ...store, popups: store.popups.map((p) => (ids.includes(p.id) ? { ...p, status } : p)) });
}

export const setAllOff = (allOff: boolean) => set({ ...store, allOff });

export function blankPopup(): Popup {
  const p = preset("clean");
  return { id: "", name: "", status: "draft", area: "public", priority: lastPriority(), startsAt: null, endsAt: null, code: "", shown: 0, clicked: 0, design: p.design, content: p.content, rules: structuredClone(DEFAULT_RULES) };
}

/* ---------------- sample results ---------------- */

export interface DayResult {
  day: string; // YYYY-MM-DD
  shown: number;
  closed: number;
  clicked: number;
}

/** Made-up days for a popup, always the same for the same popup and day. */
export function sampleResults(p: Popup, days: string[]): DayResult[] {
  if (!p.shown) return days.map((day) => ({ day, shown: 0, closed: 0, clicked: 0 }));
  const noise = (day: string) => {
    let h = 7;
    for (const c of p.id + day) h = (h * 31 + c.charCodeAt(0)) % 997;
    return h / 997;
  };
  return days.map((day) => {
    const shown = Math.round((p.shown / 24) * (0.6 + noise(day) * 0.8));
    const clicked = Math.round(shown * (p.clicked / p.shown) * (0.7 + noise(day + "c") * 0.6));
    return { day, shown, closed: Math.round((shown - clicked) * 0.82), clicked };
  });
}

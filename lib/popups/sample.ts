"use client";

// Sample popups for the admin screens (docs/popups/plan.md, steps 1 and 2).
// Kept in the browser's memory, so moving between the list and the editor works
// and a reload starts over. Removed in step 3, when they come from the database.

import { useSyncExternalStore } from "react";
import type { Popup, PopupStatus } from "./model";
import { PRESETS } from "./presets";

const preset = (id: string) => structuredClone(PRESETS.find((p) => p.id === id) ?? PRESETS[0]);
const row = (id: string, name: string, presetId: string, rest: Omit<Popup, "id" | "name" | "design" | "content">): Popup => {
  const p = preset(presetId);
  return { id, name, ...rest, design: p.design, content: p.content };
};

interface Store {
  popups: Popup[];
  /** The switch that stops every popup at once. */
  allOff: boolean;
}

const INITIAL: Store = {
  allOff: false,
  popups: [
    row("s1", "New Year offer", "brand", { status: "active", area: "public", priority: 1, startsAt: "2026-12-15T18:30:00.000Z", endsAt: "2026-12-31T18:29:00.000Z", shown: 4820, clicked: 391 }),
    row("s2", "Resume check reminder", "corner", { status: "active", area: "dashboard", priority: 2, startsAt: null, endsAt: null, shown: 1265, clicked: 208 }),
    row("s3", "Interview practice", "split", { status: "scheduled", area: "both", priority: 3, startsAt: "2027-01-04T03:30:00.000Z", endsAt: "2027-01-31T18:29:00.000Z", shown: 0, clicked: 0 }),
    row("s4", "Yearly plans", "top-bar", { status: "paused", area: "public", priority: 4, startsAt: null, endsAt: null, shown: 9034, clicked: 172 }),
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
  return { id: "", name: "", status: "draft", area: "public", priority: lastPriority(), startsAt: null, endsAt: null, shown: 0, clicked: 0, design: p.design, content: p.content };
}

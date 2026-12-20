"use client";

// Shared state for the admin floating notepad (desktop with a mouse or trackpad).
// The admin's own copy of lib/notes-floating.ts, so the two can change separately.

import { useSyncExternalStore } from "react";

/** Where the notepad floats: wide screens with a fine pointer. Elsewhere it's
 *  the header button and a full dialog. Keep in step with NOTES_HEADER_HIDE. */
export const NOTES_DESKTOP_QUERY = "(min-width: 1024px) and (pointer: fine)";
/** Hides the header button exactly where the floating notepad takes over. */
export const NOTES_HEADER_HIDE = "[@media(min-width:1024px)_and_(pointer:fine)]:hidden";

let open = false;
const listeners = new Set<() => void>();

export function setNotesWindowOpen(next: boolean) {
  if (open === next) return;
  open = next;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** Is the floating notepad on screen? Dialogs read this so they don't block it. */
export function useNotesWindowOpen(): boolean {
  return useSyncExternalStore(subscribe, () => open, () => false);
}

export function useNotesDesktop(): boolean {
  return useSyncExternalStore(
    (l) => {
      const mq = window.matchMedia(NOTES_DESKTOP_QUERY);
      mq.addEventListener("change", l);
      return () => mq.removeEventListener("change", l);
    },
    () => window.matchMedia(NOTES_DESKTOP_QUERY).matches,
    () => false,
  );
}

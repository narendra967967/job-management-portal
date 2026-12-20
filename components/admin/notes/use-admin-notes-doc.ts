"use client";

// The admin's one notepad document: loaded when a notepad opens, autosaved a
// moment after typing stops, and flushed when it closes.

import { useCallback, useEffect, useRef, useState } from "react";
import { getAdminNotesAction, saveAdminNotesAction } from "@/actions/admin-notes";
import { formatDateTime } from "@/lib/utils";

export const NOTES_MAX = 20_000; // mirrors NOTES_MAX_CHARS in lib/notes.ts
const AUTOSAVE_MS = 1200;

/** Visible-text length of editor HTML (same idea as richTextToPlain). */
function plainLength(html: string): number {
  if (typeof document === "undefined") return html.length;
  const el = document.createElement("div");
  el.innerHTML = html;
  return (el.textContent ?? "").length;
}

type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

export function useAdminNotesDoc() {
  const [html, setHtml] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [state, setState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState("");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const latest = useRef("");
  const lastSaved = useRef("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const chars = plainLength(html);
  const over = chars > NOTES_MAX;

  useEffect(() => {
    let alive = true;
    getAdminNotesAction()
      .then((res) => {
        if (!alive) return;
        if (res.ok) {
          setHtml(res.content);
          latest.current = res.content;
          lastSaved.current = res.content;
          setSavedAt(res.updatedAt);
        } else {
          setLoadError(res.error);
        }
        setLoaded(true);
      })
      .catch(() => {
        if (!alive) return;
        setLoadError("Couldn't open your notes. Close this and try again.");
        setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const save = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    const value = latest.current;
    if (value === lastSaved.current) {
      // Typed and undone before the autosave: nothing is left to save.
      setState((s) => (s === "dirty" ? "saved" : s));
      return;
    }
    if (plainLength(value) > NOTES_MAX) {
      setState("error");
      setSaveError(`Notes can be up to ${NOTES_MAX.toLocaleString("en-IN")} characters.`);
      return;
    }
    setState("saving");
    const res = await saveAdminNotesAction(value).catch(() => ({ ok: false as const, error: "Couldn't save. Check your connection." }));
    if (res.ok) {
      lastSaved.current = value;
      setSavedAt(res.updatedAt);
      setSaveError("");
      setState(latest.current === value ? "saved" : "dirty");
    } else {
      setState("error");
      setSaveError(res.error);
    }
  }, []);

  const change = useCallback(
    (next: string) => {
      setHtml(next);
      latest.current = next;
      setState("dirty");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void save(), AUTOSAVE_MS);
    },
    [save],
  );

  // Save anything pending when the notepad closes.
  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
      if (latest.current !== lastSaved.current && plainLength(latest.current) <= NOTES_MAX) {
        void saveAdminNotesAction(latest.current);
      }
    };
  }, []);

  const status =
    state === "saving"
      ? "Saving…"
      : state === "dirty"
        ? "Unsaved changes"
        : state === "error"
          ? saveError || "Couldn't save"
          : savedAt
            ? `Saved · ${formatDateTime(savedAt)}`
            : "Nothing saved yet";

  return { html, change, save, loaded, loadError, state, status, chars, over };
}

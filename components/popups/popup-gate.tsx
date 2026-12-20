"use client";

// On every page, and as small as it can be: the popup code itself loads only
// when a popup is live and this is a page they can show on, or for a preview link.

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { notePage } from "@/lib/popups/memory";
import { pageOf } from "@/lib/popups/pages";

const PopupHost = dynamic(() => import("@/components/popups/popup-host").then((m) => m.PopupHost), { ssr: false });

export const PREVIEW_PARAM = "popup-preview";

export function PopupGate({ live }: { live: boolean }) {
  const path = usePathname();
  const [preview, setPreview] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setPreview(new URLSearchParams(window.location.search).get(PREVIEW_PARAM) ?? "");
    // After the page itself has loaded, never before.
    const go = () => setReady(true);
    if (document.readyState === "complete") return go();
    window.addEventListener("load", go, { once: true });
    return () => window.removeEventListener("load", go);
  }, []);

  // Also on pages popups never show on: an ad may lead to sign-up first.
  useEffect(() => {
    if (live) notePage(path);
  }, [live, path]);

  if (!ready || !pageOf(path) || (!live && !preview)) return null;
  return <PopupHost path={path} preview={preview} />;
}

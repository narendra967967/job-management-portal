"use client";

// Popups on the real site (docs/popups/plan.md, step 4): asks which ones this
// person may get here, waits for the right moment, shows one at a time and
// reports what happened. How one looks is popup-view.tsx, the same as in admin.

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { PopupView } from "@/components/popups/popup-view";
import { mayShow } from "@/lib/popups/match";
import { noteClicked, noteShown, recall } from "@/lib/popups/memory";
import { forPhone, type SitePopup } from "@/lib/popups/model";
import { isLink } from "@/lib/popups/rules";

const PHONE = "(max-width: 639px)";
const TYPING_MS = 3000;
const LINK = "#popup-";

function device(): "computer" | "tablet" | "phone" {
  if (!window.matchMedia("(pointer: coarse)").matches) return "computer";
  return Math.min(window.screen.width, window.screen.height) < 600 ? "phone" : "tablet";
}

/** A menu or window of ours is open, a payment, or the first-time tour. */
const occupied = () => document.hidden || !!document.querySelector("[data-base-ui-inert], .driver-active, .driver-popover") || [...document.querySelectorAll<HTMLElement>(".razorpay-container")].some((x) => x.getClientRects().length > 0);

const editable = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export function PopupHost({ path, preview }: { path: string; preview: string }) {
  const router = useRouter();
  const [current, setCurrent] = useState<SitePopup | null>(null);
  const showing = useRef<SitePopup | null>(null);
  const clicked = useRef(false);
  const opener = useRef<Element | null>(null);
  const root = useRef<HTMLDivElement>(null);
  // Every popup that could open here, for the links that open one.
  const here = useRef<SitePopup[]>([]);
  // A preview opens once, not on every page visited after it.
  const previewed = useRef(false);
  const [phone, setPhone] = useState(false);

  useEffect(() => {
    const m = window.matchMedia(PHONE);
    const set = () => setPhone(m.matches);
    set();
    m.addEventListener("change", set);
    return () => m.removeEventListener("change", set);
  }, []);

  const report = useCallback(
    (id: string, event: "shown" | "closed" | "clicked") => {
      if (preview) return;
      const body = JSON.stringify({ id, event, path });
      // Survives the page being left, which is what a click on the button does.
      void fetch("/api/popups", { method: "POST", body, keepalive: true, headers: { "Content-Type": "application/json" } }).catch(() => {});
    },
    [path, preview],
  );

  const open = useCallback(
    (p: SitePopup) => {
      clicked.current = false;
      opener.current = document.activeElement;
      showing.current = p;
      setCurrent(p);
      if (!preview) noteShown(p.id, p.open.kind !== "click");
      report(p.id, "shown");
    },
    [preview, report],
  );

  const shut = useCallback(() => {
    showing.current = null;
    setCurrent(null);
  }, []);

  const byLink = useCallback(
    (id: string) => {
      const p = here.current.find((x) => x.id === id && x.open.kind === "click");
      if (p && showing.current?.id !== p.id) open(p);
    },
    [open],
  );

  /* ---- ask, then wait for each one's moment ---- */
  useEffect(() => {
    if (previewed.current) return;
    const stop = new AbortController();
    const { signal } = stop;
    const opened = Date.now();
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (ms: number, f: () => void) => {
      const t = setTimeout(() => {
        timers.delete(t);
        f();
      }, ms);
      timers.add(t);
    };
    let typed = 0;
    document.addEventListener("keydown", (e) => editable(e.target) && (typed = Date.now()), { signal, capture: true });

    function allowed(p: SitePopup, perVisit: number) {
      const { visit, seen } = recall(p.id);
      return mayShow(p.often, seen, visit.id) && (visit.shown.includes(p.id) || visit.shown.length < perVisit);
    }

    function arm(p: SitePopup, perVisit: number) {
      let over = false;
      /** Its moment has come. If the person is busy, a little later will do. */
      const offer = () => {
        if (over || signal.aborted) return;
        if (!allowed(p, perVisit)) return void (over = true);
        if (showing.current || occupied() || Date.now() - typed < TYPING_MS) return later(1000, offer);
        over = true;
        open(p);
      };
      const o = p.open;
      if (o.kind === "now") offer();
      else if (o.kind === "delay") later(Math.max(0, o.seconds * 1000 - (Date.now() - opened)), offer);
      else if (o.kind === "pages") {
        if (recall(p.id).visit.pages.length >= o.pages) offer();
      } else if (o.kind === "scroll") {
        // The public pages scroll the window, the dashboard its own middle.
        const look = (e: Event) => {
          const el = e.target === document ? document.documentElement : e.target instanceof HTMLElement && e.target.tagName === "MAIN" ? e.target : null;
          if (!el) return;
          const room = el.scrollHeight - el.clientHeight;
          if (room > 0 && (el.scrollTop / room) * 100 >= o.percent - 0.5) {
            document.removeEventListener("scroll", look, true);
            offer();
          }
        };
        document.addEventListener("scroll", look, { signal, capture: true, passive: true });
      } else if (o.kind === "idle") {
        let t: ReturnType<typeof setTimeout>;
        const wait = () => {
          clearTimeout(t);
          if (!over && !signal.aborted) t = setTimeout(offer, o.seconds * 1000);
        };
        for (const e of ["pointermove", "pointerdown", "keydown", "scroll", "touchstart"]) document.addEventListener(e, wait, { signal, capture: true, passive: true });
        signal.addEventListener("abort", () => clearTimeout(t));
        wait();
      } else if (o.kind === "exit") {
        // The mouse leaves through the top, towards the tabs and the address bar.
        // Only worth it at that moment, so a busy one is skipped, not saved up.
        document.addEventListener(
          "mouseout",
          (e) => {
            if (!e.relatedTarget && e.clientY <= 0 && !showing.current && !occupied()) offer();
          },
          { signal },
        );
      }
    }

    function clicks(popups: SitePopup[]) {
      window.addEventListener(
        "click",
        (e) => {
          const at = e.target instanceof Element ? e.target : null;
          const link = at?.closest(`a[href^="${LINK}"]`)?.getAttribute("href");
          const p = link
            ? undefined
            : root.current?.contains(at)
              ? undefined
              : popups.find((x) => {
                  try {
                    return x.open.kind === "click" && x.open.selector && at?.closest(x.open.selector);
                  } catch {
                    return false;
                  }
                });
          if (!link && !p) return;
          e.preventDefault();
          e.stopPropagation();
          if (p) open(p);
          else byLink(link!.slice(LINK.length));
        },
        { signal, capture: true },
      );
    }

    const { visit } = recall("");
    const q: Record<string, string> = preview ? { preview } : { path, device: device(), campaign: visit.campaign, from: visit.from };
    fetch(`/api/popups?${new URLSearchParams(q)}`, { signal })
      .then((r) => (r.ok ? (r.json() as Promise<{ popups: SitePopup[]; perVisit: number }>) : null))
      .then((r) => {
        if (!r?.popups.length || signal.aborted) return;
        here.current = r.popups;
        // Ready before it opens, so the picture doesn't jump in afterwards.
        for (const p of r.popups) if (p.design.image.url) new Image().src = p.design.image.url;
        if (preview) {
          previewed.current = true;
          return open(r.popups[0]);
        }
        clicks(r.popups);
        for (const p of r.popups) if (p.open.kind !== "click" && allowed(p, r.perVisit)) arm(p, r.perVisit);
      })
      .catch(() => {}); // offline, or left already: a popup is never worth an error

    return () => {
      stop.abort();
      timers.forEach(clearTimeout);
      here.current = [];
      shut();
    };
  }, [path, preview, open, shut, byLink]);

  /* ---- one that covers the page: the rest can't be reached until it closes ---- */
  const covers = !!current && current.design.backdrop.kind !== "none";
  useEffect(() => {
    if (!covers) return;
    const rest = [...document.body.children].filter((x): x is HTMLElement => x instanceof HTMLElement && x !== root.current && !x.inert && x.tagName !== "SCRIPT");
    rest.forEach((x) => (x.inert = true));
    const back = opener.current;
    return () => {
      rest.forEach((x) => (x.inert = false));
      if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
    };
  }, [covers]);

  function go(p: SitePopup, e: Event | null, href: string) {
    if (href.startsWith(LINK)) {
      e?.preventDefault();
      shut();
      return byLink(href.slice(LINK.length));
    }
    if (!clicked.current) {
      clicked.current = true;
      if (!preview) noteClicked(p.id);
      report(p.id, "clicked");
    }
    if (!isLink(href)) return; // mailto:, tel: and places on the page are the browser's to open
    e?.preventDefault();
    const newTab = e instanceof MouseEvent && (e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1);
    if (!href.startsWith("/")) window.open(href, "_blank", "noopener,noreferrer");
    else if (newTab) window.open(href, "_blank");
    else {
      shut();
      router.push(href);
    }
  }

  function main(p: SitePopup) {
    const { action, href } = p.content.button;
    if (action === "apply" && p.data.code && href.startsWith("/")) {
      if (!clicked.current) {
        clicked.current = true;
        if (!preview) noteClicked(p.id);
        report(p.id, "clicked");
      }
      // A full load: that's when a code in the address is picked up (CouponLinkCatcher).
      const to = new URL(href, window.location.origin);
      to.searchParams.set("code", p.data.code);
      return window.location.assign(to);
    }
    go(p, null, href);
  }

  if (!current) return null;
  return createPortal(
    <div ref={root} className="pointer-events-none fixed inset-0 z-[90]" aria-live={covers ? undefined : "polite"}>
      <PopupView
        key={current.id}
        live
        touch={phone}
        design={phone ? forPhone(current.design) : current.design}
        content={current.content}
        data={current.data}
        closing={current.close}
        onMain={() => main(current)}
        onLink={(e, href) => go(current, e, href)}
        onClose={() => {
          // Its closing movement may end after another one has opened.
          if (showing.current?.id !== current.id) return;
          if (!clicked.current) report(current.id, "closed");
          shut();
        }}
      />
    </div>,
    document.body,
  );
}

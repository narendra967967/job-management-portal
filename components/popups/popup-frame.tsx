"use client";

// Someone's own HTML and CSS, in a closed frame (docs/popups/plan.md, Content
// tab). The frame runs no scripts at all (no allow-scripts), so whatever is
// pasted can only be looked at and clicked. allow-same-origin is there so this
// page can read its height and listen for clicks; without scripts inside, it
// gives the pasted HTML nothing.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fillPieces, startPieces, type PieceData, type PieceHandlers } from "@/lib/popups/pieces";

const POLICY = "default-src 'none'; img-src 'self' https: data:; style-src 'unsafe-inline'; font-src https: data:";
const BASE_CSS = "*{box-sizing:border-box}html,body{margin:0}body{display:flow-root;overflow:hidden;font-family:ui-sans-serif,system-ui,'Helvetica Neue',Arial,sans-serif;line-height:1.5}img{max-width:100%}@media (pointer:coarse){[data-popup-copy]{min-height:44px!important}}";

export function PopupFrame({ html, css, data, title, on }: { html: string; css: string; data: PieceData; title: string; on: PieceHandlers }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(0);
  const handlers = useRef(on);
  handlers.current = on;
  const stop = useRef<() => void>(() => {});

  const doc = useMemo(
    () =>
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}"><style>${BASE_CSS}</style><style>${css}</style></head><body>${fillPieces(html, data)}</body></html>`,
    [html, css, data],
  );

  const start = useCallback(() => {
    const body = ref.current?.contentDocument?.body;
    if (!body) return;
    stop.current();
    const measure = () => setHeight(Math.ceil(body.getBoundingClientRect().height));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(body);
    const end = startPieces(body, data, {
      onMain: () => handlers.current.onMain(),
      onClose: () => handlers.current.onClose(),
      onLink: (e, href) => handlers.current.onLink(e, href),
    });
    // Keys pressed inside a frame don't reach the page around it.
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") handlers.current.onClose();
    };
    body.ownerDocument.addEventListener("keydown", key);
    stop.current = () => {
      ro.disconnect();
      body.ownerDocument.removeEventListener("keydown", key);
      end();
    };
  }, [data]);
  useEffect(() => () => stop.current(), []);

  return (
    <iframe
      ref={ref}
      title={title}
      srcDoc={doc}
      onLoad={start}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation"
      style={{ display: "block", width: "100%", height, border: 0, background: "transparent" }}
    />
  );
}

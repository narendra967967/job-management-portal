"use client";

// The popup editor's Content tab (docs/popups/plan.md): write in the editor, or
// paste your own HTML and CSS into a closed frame. The ready-made pieces work in
// both.

import { useRef, useState } from "react";
import { HtmlEditor } from "@/components/admin/guides/html-editor";
import { Input } from "@/components/admin/ui/input";
import { tableSelectCls } from "@/components/admin/ui/data-table";
import { Choice, Section } from "@/components/admin/popups/fields";
import { InfoTip } from "@/components/ui/info-tip";
import { hasScript } from "@/lib/popups/clean";
import { CONTENT_MAX, POPUP_AREAS, type Popup, type PopupContent } from "@/lib/popups/model";
import { LINK_PAGES } from "@/lib/popups/pages";
import { TOKENS } from "@/lib/popups/pieces";
import { indiaDate, isLink, type RuleNames } from "@/lib/popups/rules";
import { cn } from "@/lib/utils";

const PIECES = [
  { label: "First name", text: TOKENS.firstName },
  { label: "Plan name", text: TOKENS.plan },
  { label: "Discount code", text: TOKENS.code },
  { label: "Countdown", text: TOKENS.countdown },
];
const OWN_PIECES = [...PIECES, { label: "Main button", text: '<a href="#main">See the plans</a>' }, { label: "Close button", text: '<a href="#close">Not now</a>' }];

const labelCls = "text-xs text-muted-foreground";
const areaCls = "block w-full resize-y rounded-lg border border-input bg-transparent px-3 py-2 font-mono text-[13px] leading-relaxed outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function ContentTab({ popup: p, names, onChange }: { popup: Popup; names: RuleNames; onChange: (patch: Partial<Pick<Popup, "content" | "code">>) => void }) {
  const c = p.content;
  const set = (patch: Partial<PopupContent>) => onChange({ content: { ...c, ...patch } });
  const own = c.mode === "html";
  const html = useRef<HTMLTextAreaElement>(null);

  function add(text: string) {
    const el = html.current;
    const at = el?.selectionStart ?? c.html.length;
    set({ html: c.html.slice(0, at) + text + c.html.slice(el?.selectionEnd ?? at) });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + text.length, at + text.length);
    });
  }

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <Section title="Words" open>
        <Choice label="Written in" value={c.mode} options={{ editor: "The editor", html: "My own HTML and CSS" }} onChange={(mode) => set({ mode })} />

        <label className="block space-y-1.5">
          <span className={cn(labelCls, "flex items-center gap-1")}>
            {own ? "Title for screen readers" : "Heading"}
            {own && <InfoTip label="About the title">People who can&apos;t see the popup hear this when it opens. It isn&apos;t shown.</InfoTip>}
          </span>
          <Input value={c.heading} onChange={(e) => set({ heading: e.target.value })} maxLength={CONTENT_MAX.heading} placeholder="20% off Pro until December 31" className="h-11 sm:h-9" />
        </label>

        {own ? (
          <>
            <div className="space-y-1.5">
              <label htmlFor="popup-html" className={cn(labelCls, "flex items-center gap-1")}>
                HTML
                <InfoTip label="About your own HTML">
                  It runs in a closed frame, so its styles can&apos;t touch the rest of the page. JavaScript is removed. The Main button and Close button pieces are links you can style any way you like.
                </InfoTip>
              </label>
              <div className="flex flex-wrap items-center gap-1.5" onMouseDown={(e) => e.preventDefault()}>
                <span className={labelCls}>Add</span>
                {OWN_PIECES.map((x) => (
                  <button key={x.text} type="button" onClick={() => add(x.text)} className="min-h-11 rounded-full border px-3 text-xs font-medium hover:border-primary hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:min-h-7">
                    {x.label}
                  </button>
                ))}
              </div>
              <textarea ref={html} id="popup-html" value={c.html} maxLength={CONTENT_MAX.html} spellCheck={false} onChange={(e) => set({ html: e.target.value })} rows={14} placeholder={'<div class="offer">\n  <h1>20% off</h1>\n  <a href="#main">See the plans</a>\n</div>'} className={areaCls} />
              {hasScript(c.html) && (
                <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  JavaScript doesn&apos;t run in popups, so it&apos;s left out.
                </p>
              )}
            </div>
            <label className="block space-y-1.5">
              <span className={labelCls}>CSS</span>
              <textarea value={c.css} maxLength={CONTENT_MAX.css} spellCheck={false} onChange={(e) => set({ css: e.target.value })} rows={8} placeholder={".offer { padding: 40px; text-align: center; }"} className={areaCls} />
            </label>
          </>
        ) : (
          <div className="space-y-1.5">
            <span className={cn(labelCls, "flex items-center gap-1")}>
              Text
              <InfoTip label="About the first name and plan">For someone who isn&apos;t logged in, the first name becomes “there” and the plan becomes “your plan”.</InfoTip>
            </span>
            <HtmlEditor value={c.body} onChange={(body) => set({ body })} pieces={PIECES} video={false} short label="Popup text" placeholder="Say it in a line or two…" />
          </div>
        )}
      </Section>

      <Section title={own ? "Main button piece" : "Main button"} open>
        {!own && (
          <label className="block space-y-1.5">
            <span className={labelCls}>Words</span>
            <Input value={c.button.label} onChange={(e) => set({ button: { ...c.button, label: e.target.value } })} maxLength={CONTENT_MAX.label} placeholder="See the plans" className="h-11 sm:h-9" />
          </label>
        )}
        <Choice label="What it does" value={c.button.action} options={{ open: "Opens a page", apply: "Applies the code and opens a page" }} onChange={(action) => set({ button: { ...c.button, action } })} />
        <PageField value={c.button.href} onChange={(href) => set({ button: { ...c.button, href } })} />
      </Section>

      {!own && (
        <Section title="Second button">
          <label className="block space-y-1.5">
            <span className={labelCls}>Words (leave empty for no second button)</span>
            <Input value={c.second.label} onChange={(e) => set({ second: { ...c.second, label: e.target.value } })} maxLength={CONTENT_MAX.label} placeholder="Not now" className="h-11 sm:h-9" />
          </label>
          <Choice label="What it does" value={c.second.action} options={{ close: "Closes the popup", open: "Opens a page" }} onChange={(action) => set({ second: { ...c.second, action } })} />
          {c.second.action === "open" && <PageField value={c.second.href} onChange={(href) => set({ second: { ...c.second, href } })} />}
        </Section>
      )}

      <Section title="Discount code" open>
        <label className="block space-y-1.5">
          <span className={cn(labelCls, "flex items-center gap-1")}>
            Code
            <InfoTip label="About the code">Fills the Discount code piece and the main button. The popup stops by itself when the code ends, is paused or is used up.</InfoTip>
          </span>
          <select value={p.code} onChange={(e) => onChange({ code: e.target.value })} className={cn(tableSelectCls, "h-11 w-full sm:h-9")}>
            <option value="">No code</option>
            {Object.entries(names.codes)
              // Codes that are over can't be chosen, but the one it has stays in view.
              .filter(([code, x]) => code === p.code || (x.status !== "ended" && x.status !== "used_up"))
              .map(([code, x]) => (
                <option key={code} value={code}>
                  {code}: {x.about}
                  {x.status === "ended" ? ", ended" : x.status === "used_up" ? ", used up" : x.status === "paused" ? ", paused" : x.endsAt ? `, ends ${indiaDate(x.endsAt)}` : ""}
                </option>
              ))}
          </select>
        </label>
      </Section>
    </div>
  );
}

const CUSTOM = "custom";

/** One of our pages from a list, or any other link typed in. */
function PageField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const listed = LINK_PAGES.some((x) => x.path === value);
  // Chosen but not filled in yet; a link that isn't on the list is custom anyway.
  const [chosen, setChosen] = useState(false);
  const custom = chosen || (value !== "" && !listed);
  const bad = custom && value !== "" && !isLink(value);
  return (
    <div className="space-y-3">
      <label className="block space-y-1.5">
        <span className={labelCls}>Page</span>
        <select
          value={custom ? CUSTOM : value}
          onChange={(e) => {
            const own = e.target.value === CUSTOM;
            setChosen(own);
            onChange(own ? "" : e.target.value);
          }}
          className={cn(tableSelectCls, "h-11 w-full sm:h-9")}
        >
          <option value="" disabled>
            Choose a page
          </option>
          {(["public", "dashboard"] as const).map((area) => (
            <optgroup key={area} label={POPUP_AREAS[area]}>
              {LINK_PAGES.filter((x) => x.area === area).map((x) => (
                <option key={x.path} value={x.path}>
                  {x.label}
                </option>
              ))}
            </optgroup>
          ))}
          <optgroup label="Other">
            <option value={CUSTOM}>Custom link</option>
          </optgroup>
        </select>
      </label>
      {custom && (
        <label className="block space-y-1.5">
          <span className={labelCls}>Custom link</span>
          <Input value={value} onChange={(e) => onChange(e.target.value.trim())} maxLength={CONTENT_MAX.href} spellCheck={false} aria-invalid={bad} placeholder="https://example.com or /career-advice/salary" className="h-11 sm:h-9" />
          {bad && <span className="block text-xs text-destructive">Start with https:// for another site, or / for a page of ours.</span>}
        </label>
      )}
    </div>
  );
}

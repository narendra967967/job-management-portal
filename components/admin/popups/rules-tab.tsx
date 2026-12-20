"use client";

// The popup editor's Rules tab (docs/popups/plan.md): where, who, when it opens,
// how often, when it closes, and its dates. The sentence on top always says what
// the settings add up to.

import { useState } from "react";
import { Copy, Plus, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { tableSelectCls } from "@/components/admin/ui/data-table";
import { toast } from "@/components/admin/ui/toast";
import { Check, Choice, Num, Section, Slider } from "@/components/admin/popups/fields";
import { InfoTip } from "@/components/ui/info-tip";
import { POPUP_AREAS, type Popup, type PopupArea } from "@/lib/popups/model";
import { pagesFor } from "@/lib/popups/pages";
import {
  CONDITIONS,
  describe,
  DEVICES,
  fromIndiaInput,
  MAX_CONDITIONS,
  MAX_CONTAINS,
  MAX_GROUPS,
  OFTEN,
  OPENS,
  PLAN_KINDS,
  RULE_LIMITS,
  toIndiaInput,
  WEEKDAYS,
  type Condition,
  type ConditionKey,
  type OftenKind,
  type OpenKind,
  type PopupRules,
  type Problem,
  type RuleNames,
} from "@/lib/popups/rules";
import { cn } from "@/lib/utils";

type Part = keyof Omit<PopupRules, "groups">;
const labelCls = "text-xs text-muted-foreground";
const selectCls = cn(tableSelectCls, "h-11 min-w-0 sm:h-9");

export function RulesTab({ popup: p, names, issues, onChange }: { popup: Popup; names: RuleNames; issues: Problem[]; onChange: (patch: Partial<Popup>) => void }) {
  const r = p.rules;
  const part = <K extends Part>(key: K, patch: Partial<PopupRules[K]>) => onChange({ rules: { ...r, [key]: { ...r[key], ...patch } } });
  const mine = issues.filter((x) => x.tab === "Rules");

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 text-sm">
        <p aria-live="polite" className="leading-relaxed">
          {describe(p, names)}
        </p>
        {mine.length > 0 && (
          <ul className="mt-3 space-y-1.5 text-xs text-amber-900">
            {mine.map((x) => (
              <li key={x.text} className="flex items-start gap-1.5">
                <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
                {x.text}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <Section title="Where" open>
          <Choice label="Part of the site" value={p.area} options={POPUP_AREAS} onChange={(area: PopupArea) => onChange({ area })} />
          <Choice label="Pages" value={r.pages.mode} options={{ all: "Every page", some: "Pages I choose" }} onChange={(mode) => part("pages", { mode })} />
          {r.pages.mode === "some" ? (
            <>
              <Pages area={p.area} picked={r.pages.list} onChange={(list) => part("pages", { list })} />
              <Contains value={r.pages.contains} onChange={(contains) => part("pages", { contains })} />
            </>
          ) : (
            <details>
              <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium text-primary sm:min-h-0">Leave out some pages{r.pages.except.length ? ` (${r.pages.except.length})` : ""}</summary>
              <div className="mt-2">
                <Pages area={p.area} picked={r.pages.except} onChange={(except) => part("pages", { except })} />
              </div>
            </details>
          )}
          <p className="text-xs text-muted-foreground">Never shown while paying, in a live interview, on log-in and sign-up pages, or on the policy pages.</p>
        </Section>

        <Section title="Who" open>
          <Who groups={r.groups} names={names} onChange={(groups) => onChange({ rules: { ...r, groups } })} />
        </Section>

        <Section title="When it opens" open>
          <Choice label="Opens" value={r.open.kind} options={OPENS} columns={2} onChange={(kind: OpenKind) => part("open", { kind })} />
          {(r.open.kind === "delay" || r.open.kind === "idle") && <Num label={r.open.kind === "delay" ? "After the page opens" : "Without a click, scroll or key"} value={r.open.seconds} range={RULE_LIMITS.seconds} suffix="seconds" onChange={(seconds) => part("open", { seconds })} />}
          {r.open.kind === "scroll" && <Slider label="Of the page" value={r.open.percent} range={RULE_LIMITS.percent} step={5} suffix="%" onChange={(percent) => part("open", { percent })} />}
          {r.open.kind === "pages" && <Num label="Pages opened in this visit" value={r.open.pages} range={RULE_LIMITS.pages} suffix="pages" onChange={(pages) => part("open", { pages })} />}
          {r.open.kind === "exit" && <p className="text-xs text-muted-foreground">Opens when the mouse heads for the tabs or the address bar, so it works on computers only.</p>}
          {r.open.kind === "click" && <OnClick popup={p} onChange={(selector) => part("open", { selector })} />}
        </Section>

        {r.open.kind !== "click" && (
          <Section title="How often" open>
            <Choice label="For the same person" value={r.often.kind} options={OFTEN} columns={2} onChange={(kind: OftenKind) => part("often", { kind })} />
            {r.often.kind === "days" && <Num label="Wait between two" value={r.often.days} range={RULE_LIMITS.days} suffix="days" onChange={(days) => part("often", { days })} />}
            {r.often.kind !== "once" && (
              <>
                <Check checked={r.often.max !== null} onChange={(on) => part("often", { max: on ? 5 : null })}>
                  Stop after a number of times
                </Check>
                {r.often.max !== null && <Num label="Most times in all" value={r.often.max} range={RULE_LIMITS.max} suffix="times" onChange={(max) => part("often", { max })} />}
                <Check checked={r.often.stopAfterClick} onChange={(stopAfterClick) => part("often", { stopAfterClick })}>
                  Stop once they&apos;ve clicked it
                </Check>
              </>
            )}
          </Section>
        )}

        <Section title="When it closes">
          <p className="text-xs text-muted-foreground">The close button and the Esc key always work.</p>
          <Check checked={r.close.outside} onChange={(outside) => part("close", { outside })}>
            Also close on a click outside it
          </Check>
          <Check checked={r.close.onButton} onChange={(onButton) => part("close", { onButton })}>
            Also close when they press the main button
          </Check>
          <Check checked={r.close.auto !== null} onChange={(on) => part("close", { auto: on ? 15 : null })}>
            Also close by itself
          </Check>
          {r.close.auto !== null && <Num label="After it opens" value={r.close.auto} range={RULE_LIMITS.auto} suffix="seconds" onChange={(auto) => part("close", { auto })} />}
          <Num label="Show the close button after" value={r.close.delay} range={RULE_LIMITS.closeDelay} suffix="seconds" onChange={(delay) => part("close", { delay })} />
        </Section>

        <Section title="Dates and times" open={!!(p.startsAt || p.endsAt)}>
          <div className="grid gap-3 sm:grid-cols-2">
            <When label="Starts" value={p.startsAt} onChange={(startsAt) => onChange({ startsAt })} />
            <When label="Ends" value={p.endsAt} onChange={(endsAt) => onChange({ endsAt })} />
          </div>
          <div className="space-y-1.5">
            <span className={labelCls}>Days (none = every day)</span>
            <div className="flex flex-wrap gap-1.5">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                const on = r.hours.days.includes(d);
                return (
                  <button key={d} type="button" aria-pressed={on} aria-label={WEEKDAYS[d]} onClick={() => part("hours", { days: on ? r.hours.days.filter((x) => x !== d) : [...r.hours.days, d] })} className={cn("min-h-11 rounded-lg border px-3 text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:min-h-9", on ? "border-primary bg-primary/10 text-primary" : "bg-background hover:border-primary/40")}>
                    {WEEKDAYS[d].slice(0, 3)}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className={labelCls}>Between (empty = all day)</span>
              <Input type="time" value={r.hours.from} onChange={(e) => part("hours", { from: e.target.value })} className="h-11 sm:h-9" />
            </label>
            <label className="block space-y-1.5">
              <span className={labelCls}>And</span>
              <Input type="time" value={r.hours.to} onChange={(e) => part("hours", { to: e.target.value })} className="h-11 sm:h-9" />
            </label>
          </div>
          <p className="text-xs text-muted-foreground">India time.</p>
        </Section>
      </div>
    </div>
  );
}

function When({ label, value, onChange }: { label: string; value: string | null; onChange: (iso: string | null) => void }) {
  return (
    <label className="block space-y-1.5">
      <span className={labelCls}>{label}</span>
      <Input type="datetime-local" value={toIndiaInput(value)} onChange={(e) => onChange(fromIndiaInput(e.target.value))} className="h-11 sm:h-9" />
    </label>
  );
}

function Pages({ area, picked, onChange }: { area: PopupArea; picked: string[]; onChange: (paths: string[]) => void }) {
  const toggle = (path: string) => onChange(picked.includes(path) ? picked.filter((x) => x !== path) : [...picked, path]);
  const groups = (["public", "dashboard"] as const).filter((a) => area === "both" || area === a);
  return (
    <div className="space-y-3">
      {groups.map((a) => (
        <fieldset key={a}>
          <legend className={labelCls}>{POPUP_AREAS[a]}</legend>
          <div className="grid gap-x-4 sm:grid-cols-2">
            {pagesFor(a).map((x) => (
              <Check key={x.path} checked={picked.includes(x.path)} onChange={() => toggle(x.path)}>
                {x.label}
              </Check>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

/** Text to look for in a page's address, separated by commas. */
function Contains({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [typed, setTyped] = useState(value.join(", "));
  const parse = (t: string) => [...new Set(t.split(",").map((x) => x.trim()).filter(Boolean))].slice(0, MAX_CONTAINS);
  return (
    <label className="block space-y-1.5">
      <span className={cn(labelCls, "flex items-center gap-1")}>
        Pages with this in the address
        <InfoTip label="About the address">For pages that aren&apos;t listed, such as one article. Separate several with commas.</InfoTip>
      </span>
      <Input
        value={typed}
        maxLength={300}
        spellCheck={false}
        placeholder="/career-advice/resume, salary"
        onChange={(e) => {
          setTyped(e.target.value);
          onChange(parse(e.target.value));
        }}
        onBlur={() => setTyped(parse(typed).join(", "))}
        className="h-11 sm:h-9"
      />
    </label>
  );
}

function OnClick({ popup: p, onChange }: { popup: Popup; onChange: (selector: string) => void }) {
  const link = p.id ? `#popup-${p.id}` : "";
  const s = p.rules.open.selector;
  // The browser itself says whether a selector makes sense, so one bad one can't break the others.
  let bad = false;
  if (s.trim()) {
    try {
      document.createDocumentFragment().querySelector(s);
    } catch {
      bad = true;
    }
  }
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <span className={labelCls}>Use this link in a guide, an article, a broadcast or another popup</span>
        {link ? (
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg border bg-muted/40 px-3 py-2 text-xs">{link}</code>
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() =>
                navigator.clipboard.writeText(link).then(
                  () => toast.success("Link copied"),
                  () => toast.error("Couldn't copy it", "Select the link and copy it yourself."),
                )
              }
            >
              <Copy className="size-4" aria-hidden /> Copy
            </Button>
          </div>
        ) : (
          <p className="text-sm">Save the popup to get its link.</p>
        )}
      </div>
      <label className="block space-y-1.5">
        <span className={cn(labelCls, "flex items-center gap-1")}>
          Other things to click (optional)
          <InfoTip label="About other things to click">A CSS selector, such as a[href=&quot;/pricing&quot;]. Clicking what it matches opens the popup instead.</InfoTip>
        </span>
        <Input value={s} onChange={(e) => onChange(e.target.value)} maxLength={300} spellCheck={false} aria-invalid={bad} placeholder={'a[href="/pricing"]'} className="h-11 font-mono text-xs sm:h-9" />
        {bad && <span className="block text-xs text-destructive">That isn&apos;t a CSS selector.</span>}
      </label>
    </div>
  );
}

/* ---------------- who ---------------- */

const blank = (key: ConditionKey): Condition => ({ id: crypto.randomUUID(), key, not: false, value: key === "plan" ? "free" : key === "device" ? "phone" : "", n: key === "planEnds" ? 7 : 30 });

/** How each condition reads, both ways round. */
const WAYS: Record<ConditionKey, [string, string]> = {
  login: ["is true", "is not true"],
  plan: ["is", "isn't"],
  age: ["is under", "is over"],
  planEnds: ["within", "not within"],
  paid: ["is true", "is not true"],
  interview: ["is true", "is not true"],
  usedCode: ["is true", "is not true"],
  device: ["is", "isn't"],
  campaign: ["contains", "doesn't contain"],
  from: ["contains", "doesn't contain"],
};

function Who({ groups, names, onChange }: { groups: Condition[][]; names: RuleNames; onChange: (g: Condition[][]) => void }) {
  const setGroup = (i: number, g: Condition[]) => onChange(g.length ? groups.map((x, n) => (n === i ? g : x)) : groups.filter((_, n) => n !== i));
  if (!groups.length) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">Everyone</p>
        <Button type="button" variant="outline" size="lg" onClick={() => onChange([[blank("login")]])}>
          <Plus className="size-4" aria-hidden /> Add a condition
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {groups.map((g, i) => (
        <div key={g[0].id}>
          {i > 0 && <p className="pb-3 text-center text-xs font-medium text-muted-foreground uppercase">or</p>}
          <div className="space-y-2 rounded-xl border bg-background/60 p-3">
            {g.map((c, j) => (
              <div key={c.id}>
                {j > 0 && <p className="pb-2 text-xs font-medium text-muted-foreground">and</p>}
                <Row c={c} names={names} onChange={(next) => setGroup(i, g.map((x) => (x.id === c.id ? next : x)))} onRemove={() => setGroup(i, g.filter((x) => x.id !== c.id))} />
              </div>
            ))}
            {g.length < MAX_CONDITIONS && (
              <Button type="button" variant="ghost" size="lg" onClick={() => setGroup(i, [...g, blank("plan")])}>
                <Plus className="size-4" aria-hidden /> And
              </Button>
            )}
          </div>
        </div>
      ))}
      {groups.length < MAX_GROUPS && (
        <Button type="button" variant="outline" size="lg" onClick={() => onChange([...groups, [blank("login")]])}>
          <Plus className="size-4" aria-hidden /> Or another group
        </Button>
      )}
    </div>
  );
}

function Row({ c, names, onChange, onRemove }: { c: Condition; names: RuleNames; onChange: (c: Condition) => void; onRemove: () => void }) {
  const set = (patch: Partial<Condition>) => onChange({ ...c, ...patch });
  const label = CONDITIONS[c.key].label;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label="Condition" value={c.key} onChange={(e) => onChange({ ...blank(e.target.value as ConditionKey), id: c.id })} className={cn(selectCls, "basis-full sm:basis-52")}>
        {(Object.keys(CONDITIONS) as ConditionKey[]).map((k) => (
          <option key={k} value={k}>
            {CONDITIONS[k].label}
          </option>
        ))}
      </select>
      <select aria-label={`${label}: is or isn't`} value={c.not ? "1" : "0"} onChange={(e) => set({ not: e.target.value === "1" })} className={cn(selectCls, "flex-1 sm:flex-none")}>
        <option value="0">{WAYS[c.key][0]}</option>
        <option value="1">{WAYS[c.key][1]}</option>
      </select>
      {c.key === "plan" && (
        <select aria-label="Plan" value={c.value} onChange={(e) => set({ value: e.target.value })} className={cn(selectCls, "flex-1")}>
          {Object.entries({ ...PLAN_KINDS, ...names.plans }).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      )}
      {c.key === "device" && (
        <select aria-label="Device" value={c.value} onChange={(e) => set({ value: e.target.value })} className={cn(selectCls, "flex-1")}>
          {Object.entries(DEVICES).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      )}
      {(c.key === "age" || c.key === "planEnds") && <Days value={c.n} onChange={(n) => set({ n })} label={label} />}
      {(c.key === "campaign" || c.key === "from") && <Input aria-label={label} value={c.value} onChange={(e) => set({ value: e.target.value })} maxLength={100} spellCheck={false} placeholder={c.key === "campaign" ? "new-year" : "google."} className="h-11 min-w-32 flex-1 sm:h-9" />}
      <button type="button" onClick={onRemove} aria-label={`Remove the condition ${label}`} title="Remove" className="ml-auto flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:size-9">
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}

function Days({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  const [typed, setTyped] = useState(String(value));
  const [lo, hi] = RULE_LIMITS.conditionDays;
  return (
    <span className="flex items-center gap-2 text-sm text-muted-foreground">
      <Input
        aria-label={`${label}, in days`}
        inputMode="numeric"
        value={typed}
        onChange={(e) => {
          const t = e.target.value.replace(/\D/g, "").slice(0, 3);
          setTyped(t);
          if (t && Number(t) >= lo && Number(t) <= hi) onChange(Number(t));
        }}
        onBlur={() => {
          const n = typed ? Math.min(Math.max(Number(typed), lo), hi) : value;
          setTyped(String(n));
          onChange(n);
        }}
        className="h-11 w-20 text-foreground tabular-nums sm:h-9"
      />
      days
    </span>
  );
}

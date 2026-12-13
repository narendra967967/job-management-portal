"use client";

// Admin → Monitoring → AI usage (docs/ai-usage/spec.md). Follows the admin table
// rule: required dates (last 7 days by default), stat boxes that filter, a
// filterable call table with multi-select, CSV export, an Action column and
// pagination. Totals come from the database for the whole range; the call
// table holds the newest calls. Filters live in the link, so a dashboard number
// can open this page already filtered. Changing the dates reads the page again.

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Filter, Search, User } from "lucide-react";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { DropdownMenuItem } from "@/components/admin/ui/dropdown-menu";
import { Input } from "@/components/admin/ui/input";
import { BarChart, VizStyle } from "@/components/admin/ui/charts";
import { InfoTip } from "@/components/ui/info-tip";
import { TokenCount } from "@/components/admin/ui/token-count";
import {
  BulkBar,
  DateRangeFields,
  RowActions,
  RowCheckbox,
  SelectAllCheckbox,
  StatBox,
  TableBox,
  TablePagination,
  dateRangeError,
  tableSelectCls,
  usePagination,
  useRowSelection,
} from "@/components/admin/ui/data-table";
import { pick, useInitialQuery, useQuerySync } from "@/lib/admin/url-filters";
import {
  AI_FEATURES,
  AI_KEY_KIND_LABELS,
  AI_SECTION_LABELS,
  aiFeatureLabel,
  isAiFeature,
  type AiKeyKind,
  type AiSection,
} from "@/lib/ai-usage-model";
import type { AiUsageCall, AiUsageData, AiUsageTotal } from "@/lib/admin/ai-usage-data";
import { cn, formatDateTime } from "@/lib/utils";
import { useMounted } from "@/lib/use-mounted";

const KEY_KINDS = Object.keys(AI_KEY_KIND_LABELS) as AiKeyKind[];
const SECTIONS = Object.keys(AI_SECTION_LABELS) as AiSection[];
const FEATURES = Object.keys(AI_FEATURES);

const sectionOf = (feature: string): AiSection | null => (isAiFeature(feature) ? AI_FEATURES[feature].section : null);
const n = (v: number) => v.toLocaleString("en-IN");

/** Paise as rupees: whole rupees when large, more decimals when tiny. */
export function rupees(paise: number): string {
  const r = paise / 100;
  if (r === 0) return "₹0";
  if (r >= 100) return `₹${Math.round(r).toLocaleString("en-IN")}`;
  if (r >= 1) return `₹${r.toFixed(2)}`;
  return `₹${r.toPrecision(2)}`;
}
const seconds = (ms: number) => (ms >= 10_000 ? `${Math.round(ms / 1000)} s` : `${(ms / 1000).toFixed(1)} s`);

function downloadCsv(name: string, header: string[], lines: (string | number | null)[][]) {
  const cell = (v: string | number | null) => {
    const s = String(v ?? "").replace(/^[=+\-@]/, "'$&");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [header, ...lines].map((l) => l.map(cell).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (d <= end && out.length < 400) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

export function AiUsageClient({ data, range, keepDays }: { data: AiUsageData; range: { from: string; to: string }; keepDays: number }) {
  const router = useRouter();
  const mounted = useMounted();
  const sp = useInitialQuery();
  const [query, setQuery] = useState(sp.get("q") ?? "");
  const [key, setKey] = useState<"all" | AiKeyKind>(() => pick(sp.get("key"), ["all", ...KEY_KINDS], "all"));
  const [section, setSection] = useState<"all" | AiSection>(() => pick(sp.get("section"), ["all", ...SECTIONS], "all"));
  const [feature, setFeature] = useState<string>(() => pick(sp.get("feature"), ["all", ...FEATURES], "all"));
  const [status, setStatus] = useState<"all" | "ok" | "failed">(() => pick(sp.get("status"), ["all", "ok", "failed"] as const, "all"));
  const [fromInput, setFromInput] = useState(range.from);
  const [toInput, setToInput] = useState(range.to);
  const rangeError = dateRangeError(fromInput, toInput);

  useQuerySync({ q: query.trim(), key, section, feature, status, from: range.from, to: range.to }, { key: "all", section: "all", feature: "all", status: "all" });

  // New dates: read the page again for them (the totals are counted on the server).
  useEffect(() => {
    if (rangeError || (fromInput === range.from && toInput === range.to)) return;
    const t = setTimeout(() => {
      const url = new URL(window.location.href);
      url.searchParams.set("from", fromInput);
      url.searchParams.set("to", toInput);
      router.replace(`${url.pathname}${url.search}`);
    }, 400);
    return () => clearTimeout(t);
  }, [fromInput, toInput, rangeError, range.from, range.to, router]);

  const matchesTotal = (t: AiUsageTotal) =>
    (key === "all" || t.keyKind === key) && (section === "all" || sectionOf(t.feature) === section) && (feature === "all" || t.feature === feature);
  const totals = useMemo(() => data.totals.filter(matchesTotal), [data.totals, key, section, feature]); // eslint-disable-line react-hooks/exhaustive-deps
  const sum = (f: (t: AiUsageTotal) => number, list = totals) => list.reduce((a, t) => a + f(t), 0);
  const calls = sum((t) => t.calls);
  const failed = sum((t) => t.failed);
  const cost = sum((t) => t.costPaise);
  const unpriced = sum((t) => t.unpriced);
  const byKey = (k: AiKeyKind) =>
    data.totals.filter((t) => t.keyKind === k && (section === "all" || sectionOf(t.feature) === section) && (feature === "all" || t.feature === feature));

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return data.calls.filter((c) => {
      if (key !== "all" && c.keyKind !== key) return false;
      if (section !== "all" && sectionOf(c.feature) !== section) return false;
      if (feature !== "all" && c.feature !== feature) return false;
      if (status === "ok" && !c.ok) return false;
      if (status === "failed" && c.ok) return false;
      if (!needle) return true;
      return [c.userName, c.userEmail, c.model, aiFeatureLabel(c.feature)].some((v) => v?.toLowerCase().includes(needle));
    });
  }, [data.calls, query, key, section, feature, status]);

  const selection = useRowSelection(filtered.map((c) => c.id));
  const paging = usePagination(filtered, `${query}|${key}|${section}|${feature}|${status}|${range.from}|${range.to}`);

  const chart = useMemo(() => {
    const byDay = new Map(data.days.map((d) => [d.day, d]));
    return daysBetween(range.from, range.to).map((day) => ({
      label: new Date(`${day}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      value: byDay.get(day)?.calls ?? 0,
    }));
  }, [data.days, range]);

  // Feature rows for the breakdown, biggest first.
  const breakdown = [...totals].sort((a, b) => b.calls - a.calls || b.costPaise - a.costPaise);

  function exportSelected() {
    const chosen = data.calls.filter((c) => selection.isSelected(c.id));
    downloadCsv(
      `ai-usage-${range.from}-to-${range.to}.csv`,
      ["Time", "Section", "Feature", "Key", "User", "Email", "Provider", "Model", "Tokens in", "Cached", "Tokens out", "Voice characters", "Cost (Rs)", "Seconds", "Result"],
      chosen.map((c) => [
        c.at,
        sectionOf(c.feature) ? AI_SECTION_LABELS[sectionOf(c.feature)!] : "",
        aiFeatureLabel(c.feature),
        AI_KEY_KIND_LABELS[c.keyKind as AiKeyKind] ?? c.keyKind,
        c.userName,
        c.userEmail,
        c.provider,
        c.model,
        c.tokensIn,
        c.tokensCached,
        c.tokensOut,
        c.chars || "",
        c.costPaise === null ? "" : (c.costPaise / 100).toFixed(4),
        (c.durationMs / 1000).toFixed(1),
        c.ok ? "ok" : (c.error ?? "failed"),
      ]),
    );
  }

  return (
    <div className="space-y-4">
      <VizStyle />
      <div className="flex flex-wrap items-end gap-2">
        <div className="relative w-full sm:w-auto sm:max-w-xs sm:min-w-[12rem] sm:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="User, email, model or feature" aria-label="Search AI calls" className="h-9 pl-8" />
        </div>
        <select aria-label="Section" className={tableSelectCls} value={section} onChange={(e) => setSection(e.target.value as typeof section)}>
          <option value="all">All sections</option>
          {SECTIONS.map((s) => (
            <option key={s} value={s}>
              {AI_SECTION_LABELS[s]}
            </option>
          ))}
        </select>
        <select aria-label="Feature" className={tableSelectCls} value={feature} onChange={(e) => setFeature(e.target.value)}>
          <option value="all">All features</option>
          {FEATURES.filter((f) => section === "all" || sectionOf(f) === section).map((f) => (
            <option key={f} value={f}>
              {aiFeatureLabel(f)}
            </option>
          ))}
        </select>
        <select aria-label="Whose key" className={tableSelectCls} value={key} onChange={(e) => setKey(e.target.value as typeof key)}>
          <option value="all">All keys</option>
          {KEY_KINDS.map((k) => (
            <option key={k} value={k}>
              {AI_KEY_KIND_LABELS[k]}
            </option>
          ))}
        </select>
        <select aria-label="Result" className={tableSelectCls} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="all">All results</option>
          <option value="ok">Worked</option>
          <option value="failed">Failed</option>
        </select>
        <DateRangeFields from={fromInput} to={toInput} onFrom={setFromInput} onTo={setToInput} error={rangeError} />
        <InfoTip label="About AI usage">
          One line per AI call: which feature made it, whose key paid, the model, tokens, how long it took and whether it
          worked. Never the prompt or the answer. Kept for {keepDays} days (Settings → Data retention). Cost is an estimate from
          Settings → AI model prices (the Mock interviews key too); calls on a user&apos;s own key
          are paid by that user.
        </InfoTip>
      </div>
      {rangeError && <p className="-mt-2 text-xs text-destructive">{rangeError}</p>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatBox label="AI calls" value={n(calls)} active={status === "all" && key === "all"} onClick={() => { setStatus("all"); setKey("all"); }} />
        <StatBox label="Failed" value={calls ? `${n(failed)} (${Math.round((failed / calls) * 100)}%)` : "0"} active={status === "failed"} onClick={() => setStatus(status === "failed" ? "all" : "failed")} />
        <StatBox
          label={unpriced ? `Est. cost (${n(unpriced)} unpriced)` : "Est. cost"}
          value={rupees(cost)}
          active={false}
          onClick={() => router.push("/jmp-admin/settings?section=ai-prices")}
        />
        {/* Not a filter: each number opens its exact count. */}
        <div className="rounded-xl border bg-card px-3 py-2.5">
          <p className="text-[11px] text-muted-foreground">Tokens in / out</p>
          <p className="mt-0.5 text-base font-semibold tabular-nums">
            <TokenCount value={sum((t) => t.tokensIn)} /> / <TokenCount value={sum((t) => t.tokensOut)} />
          </p>
        </div>
        <div className="rounded-xl border bg-card px-3 py-2.5">
          <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
            Voice characters and cost
            <InfoTip label="About the voice">The interviewer&apos;s voice and voice samples, charged by the character, before GST. Their key is in Interview settings → Conversation mode.</InfoTip>
          </p>
          <p className="mt-0.5 text-base font-semibold tabular-nums">
            {n(sum((t) => t.chars))} · {rupees(sum((t) => (t.chars ? t.costPaise : 0)))}
          </p>
        </div>
        {KEY_KINDS.map((k) => {
          const list = byKey(k);
          return (
            <StatBox
              key={k}
              label={AI_KEY_KIND_LABELS[k]}
              value={`${n(sum((t) => t.calls, list))} · ${rupees(sum((t) => t.costPaise, list))}`}
              active={key === k}
              onClick={() => setKey(key === k ? "all" : k)}
            />
          );
        })}
      </div>

      <section className="rounded-2xl border bg-card p-4">
        <h2 className="text-sm font-medium">AI calls a day</h2>
        <BarChart data={chart} unit="calls" className="mt-3" />
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-medium">By feature</h2>
        <TableBox minWidth={900}>
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="w-24 px-3 py-2.5 font-medium">Action</th>
              <th className="px-3 py-2.5 font-medium">Feature</th>
              <th className="px-3 py-2.5 font-medium">Whose key</th>
              <th className="px-3 py-2.5 text-right font-medium">Calls</th>
              <th className="px-3 py-2.5 text-right font-medium">Failed</th>
              <th className="px-3 py-2.5 text-right font-medium">Users</th>
              <th className="px-3 py-2.5 text-right font-medium">Tokens in / out, or characters</th>
              <th className="px-3 py-2.5 text-right font-medium">Est. cost</th>
              <th className="px-3 py-2.5 text-right font-medium">Avg time</th>
            </tr>
          </thead>
          <tbody>
            {breakdown.map((t) => {
              const sec = sectionOf(t.feature);
              return (
                <tr key={`${t.feature}:${t.keyKind}`} className={cn("border-b border-border last:border-0 hover:bg-muted/40", feature === t.feature && "bg-primary/5")}>
                  <td className="px-3 py-1.5">
                    <Button variant="outline" size="sm" onClick={() => setFeature(feature === t.feature ? "all" : t.feature)}>
                      <Filter className="size-3.5" aria-hidden />
                      {feature === t.feature ? "All" : "Calls"}
                    </Button>
                  </td>
                  <td className="px-3 py-2">
                    <span className="block font-medium">{aiFeatureLabel(t.feature)}</span>
                    <span className="block text-xs text-muted-foreground">{sec ? AI_SECTION_LABELS[sec] : "Other"}</span>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{AI_KEY_KIND_LABELS[t.keyKind as AiKeyKind] ?? t.keyKind}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{n(t.calls)}</td>
                  <td className={cn("px-3 py-2 text-right tabular-nums", t.failed && "text-destructive")}>{n(t.failed)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{n(t.users)}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                    {t.chars ? `${n(t.chars)} characters` : <><TokenCount value={t.tokensIn} /> / <TokenCount value={t.tokensOut} /></>}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {rupees(t.costPaise)}
                    {t.unpriced > 0 && <span className="block text-[11px] text-muted-foreground">{n(t.unpriced)} unpriced</span>}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{seconds(t.avgMs)}</td>
                </tr>
              );
            })}
            {breakdown.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-sm text-muted-foreground">
                  No AI calls in these dates.
                </td>
              </tr>
            )}
          </tbody>
        </TableBox>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-medium">Calls</h2>
        {data.capped && (
          <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
            Listing the newest {n(data.calls.length)} calls in these dates. The totals above count all of them.
          </p>
        )}
        <BulkBar selection={selection}>
          <Button variant="outline" size="sm" onClick={exportSelected}>
            <Download className="size-4" /> Export CSV
          </Button>
        </BulkBar>
        <TableBox minWidth={1080}>
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="w-10 px-3 py-2.5">
                <SelectAllCheckbox selection={selection} />
              </th>
              <th className="px-3 py-2.5 font-medium">Time</th>
              <th className="px-3 py-2.5 font-medium">Feature</th>
              <th className="px-3 py-2.5 font-medium">User</th>
              <th className="px-3 py-2.5 font-medium">Model</th>
              <th className="px-3 py-2.5 text-right font-medium">Tokens in / out, or characters</th>
              <th className="px-3 py-2.5 text-right font-medium">Est. cost</th>
              <th className="px-3 py-2.5 text-right font-medium">Took</th>
              <th className="px-3 py-2.5 font-medium">Result</th>
              <th className="px-3 py-2.5 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            {paging.paged.map((c: AiUsageCall) => (
              <tr key={c.id} className={cn("border-b border-border align-top last:border-0 hover:bg-muted/40", selection.isSelected(c.id) && "bg-primary/5")}>
                <td className="px-3 py-3">
                  <RowCheckbox selection={selection} id={c.id} label={`${aiFeatureLabel(c.feature)} call`} />
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">{mounted ? formatDateTime(c.at) : ""}</td>
                <td className="max-w-[14rem] px-3 py-2.5">
                  <span className="block truncate">{aiFeatureLabel(c.feature)}</span>
                  <span className="block truncate text-xs text-muted-foreground">{AI_KEY_KIND_LABELS[c.keyKind as AiKeyKind] ?? c.keyKind}</span>
                </td>
                <td className="max-w-[14rem] px-3 py-2.5">
                  <span className="block truncate">{c.userName || (c.keyKind === "admin" ? "Admin" : "–")}</span>
                  {c.userEmail && <span className="block truncate text-xs text-muted-foreground">{c.userEmail}</span>}
                </td>
                <td className="max-w-[12rem] px-3 py-2.5">
                  <span className="block truncate">{c.model}</span>
                  <span className="block truncate text-xs text-muted-foreground">{c.provider}</span>
                </td>
                <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">
                  {c.chars ? `${n(c.chars)} characters` : <><TokenCount value={c.tokensIn} /> / <TokenCount value={c.tokensOut} /></>}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">{c.costPaise === null ? <span className="text-muted-foreground">No price</span> : rupees(c.costPaise)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{seconds(c.durationMs)}</td>
                <td className="px-3 py-2.5">
                  <Badge variant={c.ok ? "success" : "danger"}>{c.ok ? "Worked" : "Failed"}</Badge>
                  {c.error && <span className="mt-1 block text-xs text-muted-foreground">{c.error.replace(/_/g, " ")}</span>}
                </td>
                <td className="px-3 py-2 text-right">
                  <RowActions label={`${aiFeatureLabel(c.feature)} call`}>
                    <DropdownMenuItem onClick={() => setFeature(c.feature)}>
                      <Filter /> Only this feature
                    </DropdownMenuItem>
                    {c.userEmail && c.keyKind !== "admin" && (
                      <DropdownMenuItem onClick={() => router.push(`/jmp-admin/users?q=${encodeURIComponent(c.userEmail!)}`)}>
                        <User /> View user
                      </DropdownMenuItem>
                    )}
                  </RowActions>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={10} className="px-4 py-10 text-center text-sm text-muted-foreground">
                  No AI calls match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </TableBox>
        <TablePagination paging={paging} />
      </section>
    </div>
  );
}

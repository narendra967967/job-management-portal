"use client";

// ATS reports (docs/ats-reports/spec.md A1): check a resume at the top, every
// past report below as a table.

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Briefcase, CircleCheck, CircleDashed, Download, FileText, Loader2, Lock, RotateCcw, ScanSearch, Search, Trash2, TriangleAlert, type LucideIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { BulkBar, RowActions, RowCheckbox, SelectAllCheckbox, TableBox, TablePagination, tableSelectCls, usePagination, useRowSelection } from "@/components/ui/data-table";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/toast";
import { AtsCheckForm, type AtsFormStart } from "@/components/ats/ats-check-form";
import { atsChanged } from "@/components/ats/use-ats-menu";
import { deleteAtsReportsAction } from "@/actions/ats-reports";
import type { AtsUsage } from "@/lib/ats-reports/limits";
import { AtsRing } from "@/components/ats/ats-ring";
import { atsBand, atsBandKey, ATS_REPORTS_PATH, ATS_REPORTS_TITLE, TARGET_LABELS, type AtsBandKey, type AtsReportSummary, type AtsTargetKind } from "@/lib/ats-reports/model";
import { downloadCsv } from "@/lib/csv";
import { useMounted } from "@/lib/use-mounted";
import { cn, formatDateTime } from "@/lib/utils";

export function AtsReportsClient({ reports, usage, start }: { reports: AtsReportSummary[]; usage: AtsUsage; start?: AtsFormStart }) {
  const router = useRouter();
  const mounted = useMounted();
  const { confirm, dialog } = useConfirm();
  const [query, setQuery] = useState("");
  const [band, setBand] = useState<AtsBandKey | "all">("all");
  const [kind, setKind] = useState<AtsTargetKind | "all">("all");

  // A check under way (or left running from before): read the list again until it's done.
  const working = reports.some((r) => r.status === "running");
  useEffect(() => {
    if (!working) return;
    const t = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(t);
  }, [working, router]);

  const rows = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return reports.filter((r) => {
      const hay = `${r.role} ${r.company ?? ""} ${r.resumeLabel}`.toLowerCase();
      return (band === "all" || (r.status === "ready" && atsBandKey(r.score) === band)) && (kind === "all" || r.kind === kind) && words.every((w) => hay.includes(w));
    });
  }, [reports, query, band, kind]);

  const selection = useRowSelection(rows.map((r) => r.id));
  const paging = usePagination(rows, `${query}|${band}|${kind}`);
  const count = (b: AtsBandKey) => reports.filter((r) => r.status === "ready" && atsBandKey(r.score) === b).length;

  async function remove(ids: string[]) {
    const n = ids.length;
    if (!(await confirm({ title: n === 1 ? "Delete this report?" : `Delete ${n} reports?`, description: "Your resume stays saved. A deleted report can't be brought back, and deleting one doesn't give you another check.", confirmLabel: "Delete", destructive: true }))) return;
    const res = await deleteAtsReportsAction(ids).catch(() => null);
    if (!res?.ok) return void toast.error("Not deleted", res?.error ?? "Something went wrong. Try again.");
    selection.clear();
    atsChanged();
    router.refresh();
    toast.success(n === 1 ? "Report deleted" : `${n} reports deleted`);
  }

  function exportCsv() {
    const chosen = rows.filter((r) => selection.isSelected(r.id));
    downloadCsv("ats-reports", ["Date", "Role", "Company", "Resume", "Checked against", "Score", "Keywords found", "Keywords missing"], chosen.map((r) => [r.date, r.role, r.company ?? "", r.resumeLabel, TARGET_LABELS[r.kind], r.status === "ready" ? String(r.score) : "", String(r.found), String(r.missing)]));
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="flex items-center gap-3 bg-gradient-to-r from-primary/12 via-violet-500/8 to-transparent p-4 md:p-5">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-violet-600 text-white shadow-sm">
            <ScanSearch className="size-6" aria-hidden />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight">{ATS_REPORTS_TITLE}</h1>
            <p className="text-sm text-muted-foreground">See how your resume reads to an employer&apos;s system, for one job at a time.</p>
          </div>
        </div>
        {usage.limit === 0 ? <NotIncluded /> : <AtsCheckForm key={start?.role ?? start?.resumeId ?? ""} usage={usage} start={start} />}
      </section>

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {(Object.keys(BAND_TILES) as AtsBandKey[]).map((b) => (
          <BandTile key={b} band={b} value={count(b)} active={band === b} onClick={() => setBand(band === b ? "all" : b)} />
        ))}
      </div>

      <section className="space-y-3 rounded-2xl border bg-card p-4 shadow-sm md:p-5">
        <h2 className="text-sm font-semibold">Your reports</h2>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative w-full sm:w-72">
            <span className="sr-only">Search reports</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search role, company or resume" className="h-11 pl-9 sm:h-9" />
          </label>
          <select aria-label="Checked against" className={cn(tableSelectCls, "h-11 flex-1 sm:h-9 sm:flex-none")} value={kind} onChange={(e) => setKind(e.target.value as AtsTargetKind | "all")}>
            <option value="all">Checked against anything</option>
            {(Object.keys(TARGET_LABELS) as AtsTargetKind[]).map((k) => (
              <option key={k} value={k}>
                {TARGET_LABELS[k]}
              </option>
            ))}
          </select>
        </div>

        <BulkBar selection={selection}>
          <Button variant="outline" onClick={exportCsv}>
            <Download className="size-4" /> Export CSV
          </Button>
          <Button variant="destructive" onClick={() => void remove([...selection.selected])}>
            <Trash2 className="size-4" /> Delete
          </Button>
        </BulkBar>

        {rows.length === 0 ? (
          <div className="rounded-xl border border-dashed p-8 text-center">
            <ScanSearch className="mx-auto size-9 text-primary/60" aria-hidden />
            <p className="mt-2 font-medium">{reports.length === 0 ? "No reports yet" : "No reports match these filters"}</p>
            {reports.length === 0 && <p className="mt-1 text-sm text-muted-foreground">Check a resume above and its report is kept here.</p>}
          </div>
        ) : (
          <TableBox minWidth={900}>
            <thead className="border-b bg-white/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="w-10 px-3 py-2">
                  <SelectAllCheckbox selection={selection} />
                </th>
                <th scope="col" className="w-32 px-3 py-2 font-medium">Report</th>
                <th scope="col" className="w-36 px-3 py-2 font-medium">Score</th>
                <th scope="col" className="min-w-48 px-3 py-2 font-medium">Job</th>
                <th scope="col" className="px-3 py-2 font-medium">Resume</th>
                <th scope="col" className="px-3 py-2 font-medium">Keywords</th>
                <th scope="col" className="px-3 py-2 font-medium">Checked</th>
                <th scope="col" className="w-16 px-3 py-2 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {paging.paged.map((r) => {
                const href = `${ATS_REPORTS_PATH}/${r.id}`;
                const t = atsBand(r.score);
                return (
                  <tr key={r.id} className={cn("align-middle", selection.isSelected(r.id) && "bg-primary/5")}>
                    <td className="px-3 py-2">
                      <RowCheckbox selection={selection} id={r.id} label={`${r.role}, ${r.resumeLabel}`} />
                    </td>
                    <td className="px-3 py-2">
                      {r.status === "ready" ? (
                        <Link href={href} className={cn(buttonVariants({ variant: r.isNew ? "default" : "outline" }), "whitespace-nowrap")}>
                          <FileText className="size-4" aria-hidden /> View report
                        </Link>
                      ) : r.status === "running" ? (
                        <span className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground">
                          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> Checking…
                        </span>
                      ) : (
                        <Link href={again(r.id)} className={cn(buttonVariants({ variant: "outline" }), "whitespace-nowrap")}>
                          <RotateCcw className="size-4" aria-hidden /> Try again
                        </Link>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {r.status === "ready" ? (
                        <span className="inline-flex items-center gap-2">
                          <AtsRing value={r.score} size={38} />
                          <span className={cn("text-xs font-semibold whitespace-nowrap", t.text)}>{t.word}</span>
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">{r.status === "failed" ? "Didn't finish" : ""}</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {r.status === "ready" ? (
                        <Link href={href} className="font-medium hover:text-primary">
                          {r.role}
                        </Link>
                      ) : (
                        <span className="font-medium">{r.role}</span>
                      )}
                      {r.isNew && <span className="ml-1.5 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">New</span>}
                      <p className="text-xs text-muted-foreground">{[r.company, TARGET_LABELS[r.kind]].filter(Boolean).join(" · ")}</p>
                    </td>
                    <td className="min-w-32 px-3 py-2 text-xs text-muted-foreground">{r.resumeLabel}</td>
                    <td className="px-3 py-2 text-xs whitespace-nowrap">
                      {r.status === "ready" && (
                        <>
                          <span className="font-medium text-emerald-700">{r.found} found</span>
                          <span className="text-muted-foreground"> · </span>
                          <span className="font-medium text-amber-700">{r.missing} missing</span>
                        </>
                      )}
                    </td>
                    <td className="px-3 py-2 text-xs whitespace-nowrap text-muted-foreground">{mounted ? formatDateTime(r.date) : ""}</td>
                    <td className="px-3 py-1 text-right">
                      <RowActions label={r.role}>
                        {r.status === "ready" && (
                          <DropdownMenuItem onClick={() => router.push(href)}>
                            <FileText className="size-4" aria-hidden /> View report
                          </DropdownMenuItem>
                        )}
                        {r.status !== "running" && (
                          <DropdownMenuItem onClick={() => router.push(again(r.id))}>
                            <RotateCcw className="size-4" aria-hidden /> Check again for this job
                          </DropdownMenuItem>
                        )}
                        {r.leadId && (
                          <DropdownMenuItem onClick={() => router.push(`/leads/${r.leadId}`)}>
                            <Briefcase className="size-4" aria-hidden /> Open lead
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onClick={() => void remove([r.id])}>
                          <Trash2 className="size-4" aria-hidden /> Delete
                        </DropdownMenuItem>
                      </RowActions>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableBox>
        )}
        <TablePagination paging={paging} />
      </section>
      {dialog}
    </div>
  );
}

/** The form with a past report's job already filled in. */
const again = (id: string) => `${ATS_REPORTS_PATH}?again=${id}`;

/** A plan without ATS reports: past ones stay readable below. */
function NotIncluded() {
  return (
    <div className="flex flex-col items-center gap-3 p-6 text-center sm:p-10">
      <span className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Lock className="size-5" aria-hidden />
      </span>
      <p className="max-w-md text-sm text-muted-foreground">
        ATS reports aren&apos;t included in your plan. With them you can check a resume against any job and see its score, the keywords it&apos;s missing and what to fix first.
      </p>
      <Link href="/upgrade" className={buttonVariants({ variant: "action", size: "lg" })}>
        See plans
      </Link>
    </div>
  );
}

/* ---------------- score tiles ---------------- */

// The score rings' colors: green, amber, red. Each tile also has its word and an icon.
const BAND_TILES: Record<AtsBandKey, { label: string; range: string; icon: LucideIcon; box: string; on: string; badge: string; text: string; bar: string }> = {
  strong: { label: "Strong", range: "80 and up", icon: CircleCheck, box: "border-emerald-200 from-emerald-100/80", on: "border-emerald-500 ring-2 ring-emerald-200", badge: "bg-emerald-100 text-emerald-700", text: "text-emerald-800", bar: "bg-emerald-500" },
  decent: { label: "Decent", range: "60 to 79", icon: CircleDashed, box: "border-amber-200 from-amber-100/80", on: "border-amber-500 ring-2 ring-amber-200", badge: "bg-amber-100 text-amber-700", text: "text-amber-800", bar: "bg-amber-500" },
  weak: { label: "Needs work", range: "Below 60", icon: TriangleAlert, box: "border-rose-200 from-rose-100/80", on: "border-rose-500 ring-2 ring-rose-200", badge: "bg-rose-100 text-rose-700", text: "text-rose-800", bar: "bg-rose-500" },
};

/** How many reports are in a band. Tap to show only those; tap again for all. */
function BandTile({ band, value, active, onClick }: { band: AtsBandKey; value: number; active: boolean; onClick: () => void }) {
  const t = BAND_TILES[band];
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "relative flex min-h-16 items-center justify-between gap-2 overflow-hidden rounded-xl border bg-card bg-gradient-to-r to-transparent py-3 pr-2 pl-3.5 text-left shadow-sm transition-all hover:-translate-y-px hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:hover:translate-y-0 sm:pr-4 sm:pl-5",
        t.box,
        active && t.on,
      )}
    >
      <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1", t.bar)} />
      <span className="min-w-0">
        <span className={cn("block text-2xl leading-none font-semibold tabular-nums", t.text)}>{value}</span>
        <span className={cn("mt-1.5 block text-xs leading-tight font-semibold", t.text)}>{t.label}</span>
        <span className="block text-[11px] text-muted-foreground">{t.range}</span>
      </span>
      <span className={cn("hidden size-10 shrink-0 items-center justify-center rounded-xl sm:flex", t.badge)}>
        <t.icon className="size-5" aria-hidden />
      </span>
    </button>
  );
}

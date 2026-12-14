"use client";

// ATS reports (docs/ats-reports/spec.md A1): check a resume at the top, every
// past report below as a table.

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Briefcase, Download, FileText, ScanSearch, Search, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { BulkBar, RowActions, RowCheckbox, SelectAllCheckbox, StatBox, TableBox, TablePagination, tableSelectCls, usePagination, useRowSelection } from "@/components/ui/data-table";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/toast";
import { AtsCheckForm } from "@/components/ats/ats-check-form";
import { AtsRing } from "@/components/ats/ats-ring";
import { atsBand, atsBandKey, ATS_REPORTS_PATH, ATS_REPORTS_TITLE, TARGET_LABELS, type AtsBandKey, type AtsReportSummary, type AtsTargetKind } from "@/lib/ats-reports/model";
import { downloadCsv } from "@/lib/csv";
import { useMounted } from "@/lib/use-mounted";
import { cn, formatDateTime } from "@/lib/utils";

export function AtsReportsClient({ initial }: { initial: AtsReportSummary[] }) {
  const router = useRouter();
  const mounted = useMounted();
  const { confirm, dialog } = useConfirm();
  const [reports, setReports] = useState(initial);
  const [query, setQuery] = useState("");
  const [band, setBand] = useState<AtsBandKey | "all">("all");
  const [kind, setKind] = useState<AtsTargetKind | "all">("all");

  const rows = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return reports.filter((r) => {
      const hay = `${r.role} ${r.company ?? ""} ${r.resumeLabel}`.toLowerCase();
      return (band === "all" || atsBandKey(r.score) === band) && (kind === "all" || r.kind === kind) && words.every((w) => hay.includes(w));
    });
  }, [reports, query, band, kind]);

  const selection = useRowSelection(rows.map((r) => r.id));
  const paging = usePagination(rows, `${query}|${band}|${kind}`);
  const count = (b: AtsBandKey) => reports.filter((r) => atsBandKey(r.score) === b).length;
  const toggle = (b: AtsBandKey) => setBand(band === b ? "all" : b);

  async function remove(ids: string[]) {
    const n = ids.length;
    if (!(await confirm({ title: n === 1 ? "Delete this report?" : `Delete ${n} reports?`, description: "Your resume stays saved. A deleted report can't be brought back.", confirmLabel: "Delete", destructive: true }))) return;
    setReports((all) => all.filter((r) => !ids.includes(r.id)));
    selection.clear();
    toast.success(n === 1 ? "Report deleted" : `${n} reports deleted`);
  }

  function exportCsv() {
    const chosen = rows.filter((r) => selection.isSelected(r.id));
    downloadCsv("ats-reports", ["Date", "Role", "Company", "Resume", "Checked against", "Score", "Keywords found", "Keywords missing"], chosen.map((r) => [r.date, r.role, r.company ?? "", r.resumeLabel, TARGET_LABELS[r.kind], String(r.score), String(r.found), String(r.missing)]));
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
        <AtsCheckForm />
      </section>

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <StatBox label="Strong, 80+" value={String(count("strong"))} active={band === "strong"} onClick={() => toggle("strong")} />
        <StatBox label="Decent, 60–79" value={String(count("decent"))} active={band === "decent"} onClick={() => toggle("decent")} />
        <StatBox label="Needs work" value={String(count("weak"))} active={band === "weak"} onClick={() => toggle("weak")} />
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
                      <Link href={href} className={cn(buttonVariants({ variant: "outline" }), "whitespace-nowrap")}>
                        <FileText className="size-4" aria-hidden /> View report
                      </Link>
                    </td>
                    <td className="px-3 py-2">
                      <span className="inline-flex items-center gap-2">
                        <AtsRing value={r.score} size={38} />
                        <span className={cn("text-xs font-semibold whitespace-nowrap", t.text)}>{t.word}</span>
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <Link href={href} className="font-medium hover:text-primary">
                        {r.role}
                      </Link>
                      <p className="text-xs text-muted-foreground">{[r.company, TARGET_LABELS[r.kind]].filter(Boolean).join(" · ")}</p>
                    </td>
                    <td className="min-w-32 px-3 py-2 text-xs text-muted-foreground">{r.resumeLabel}</td>
                    <td className="px-3 py-2 text-xs whitespace-nowrap">
                      <span className="font-medium text-emerald-700">{r.found} found</span>
                      <span className="text-muted-foreground"> · </span>
                      <span className="font-medium text-amber-700">{r.missing} missing</span>
                    </td>
                    <td className="px-3 py-2 text-xs whitespace-nowrap text-muted-foreground">{mounted ? formatDateTime(r.date) : ""}</td>
                    <td className="px-3 py-1 text-right">
                      <RowActions label={r.role}>
                        <DropdownMenuItem onClick={() => router.push(href)}>
                          <FileText className="size-4" aria-hidden /> View report
                        </DropdownMenuItem>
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

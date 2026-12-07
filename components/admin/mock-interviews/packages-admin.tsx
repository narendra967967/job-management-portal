"use client";

// Admin → Mock interviews → Packages (docs/interview-packs/spec.md §2, P22–P29).
// Two tabs: the packages for sale, and the purchases (sales report, credits,
// and giving credits by hand). Build step 1: sample data; nothing here saves yet.

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, Copy, Download, Eye, Gift, Pencil, Plus, Power, Search, Star, User } from "lucide-react";
import { Badge } from "@/components/admin/ui/badge";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/admin/ui/dialog";
import { DropdownMenuItem } from "@/components/admin/ui/dropdown-menu";
import { Input } from "@/components/admin/ui/input";
import { ConfirmDialog } from "@/components/admin/ui/confirm-dialog";
import { toast } from "@/components/admin/ui/toast";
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
  lastDays,
  tableSelectCls,
  usePagination,
  useRowSelection,
  ymd,
} from "@/components/admin/ui/data-table";
import { Field } from "@/components/admin/settings/form-bits";
import { InfoTip } from "@/components/ui/info-tip";
import { ContentsChips, PackageStatusBadge, SampleNote, marginTone } from "@/components/admin/mock-interviews/package-bits";
import { rupees, type Difficulty, type PricingByDifficulty } from "@/lib/mock-interviews/model";
import {
  PACKAGE_STATUSES,
  PACKAGE_STATUS_LABELS,
  contentsLabel,
  costBasis,
  interviewCount,
  margin,
  packageChecks,
  packageCost,
  packagePrices,
  validityLabel,
  type InterviewPackage,
  type PackageSettings,
  type PackageStatus,
  type RealLevelCost,
} from "@/lib/mock-interviews/packages-model";
import type { PackagePurchase } from "@/lib/mock-interviews/packages-sample";
import { pick, useInitialQuery, useQuerySync } from "@/lib/admin/url-filters";
import { useMounted } from "@/lib/use-mounted";
import { cn, formatDateTime } from "@/lib/utils";

type Tab = "packages" | "purchases";
const SOON_DAYS = 7;

function downloadCsv(name: string, header: string[], lines: string[][]) {
  const cell = (v: string) => {
    const s = v.replace(/^[=+\-@]/, "'$&");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [header, ...lines].map((l) => l.map(cell).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

const notSaved = () => toast.info("Sample screen", "Nothing is saved until the backend step.");

export function PackagesAdmin({
  packages: initial,
  purchases,
  pricing,
  realCosts,
  settings,
}: {
  packages: InterviewPackage[];
  purchases: PackagePurchase[];
  pricing: PricingByDifficulty;
  realCosts: Partial<Record<Difficulty, RealLevelCost>>;
  settings: PackageSettings;
}) {
  const sp = useInitialQuery();
  const [tab, setTab] = useState<Tab>(() => pick(sp.get("tab"), ["packages", "purchases"] as const, "packages"));
  const [packages, setPackages] = useState(initial);

  return (
    <div className="space-y-4">
      <SampleNote />
      <div role="tablist" aria-label="Packages views" className="inline-grid grid-cols-2 gap-1 rounded-lg bg-muted/70 p-1">
        {(
          [
            ["packages", "Packages"],
            ["purchases", "Purchases"],
          ] as const
        ).map(([v, l]) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={tab === v}
            onClick={() => setTab(v)}
            className={cn("min-h-11 rounded-md px-4 text-sm font-medium sm:min-h-9", tab === v ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            {l}
          </button>
        ))}
      </div>
      {tab === "packages" ? (
        <PackagesTab packages={packages} setPackages={setPackages} pricing={pricing} realCosts={realCosts} settings={settings} />
      ) : (
        <PurchasesTab purchases={purchases} packages={packages} />
      )}
    </div>
  );
}

/* ---------------- packages ---------------- */

function PackagesTab({
  packages,
  setPackages,
  pricing,
  realCosts,
  settings,
}: {
  packages: InterviewPackage[];
  setPackages: React.Dispatch<React.SetStateAction<InterviewPackage[]>>;
  pricing: PricingByDifficulty;
  realCosts: Partial<Record<Difficulty, RealLevelCost>>;
  settings: PackageSettings;
}) {
  const router = useRouter();
  const sp = useInitialQuery();
  const [query, setQuery] = useState(sp.get("q") ?? "");
  const [status, setStatus] = useState<"all" | PackageStatus>(() => pick(sp.get("status"), ["all", ...PACKAGE_STATUSES], "all"));
  const [confirm, setConfirm] = useState<{ title: string; description: string; label: string; destructive?: boolean; run: () => void } | null>(null);
  useQuerySync({ tab: "packages", q: query.trim(), status }, { tab: "packages", status: "all" });

  const basis = useMemo(() => costBasis(realCosts, settings), [realCosts, settings]);
  // Today's numbers for every package (P14: rates change after a package is saved).
  const numbers = useMemo(
    () =>
      new Map(
        packages.map((p) => {
          const prices = packagePrices(p.items, pricing, p.discountPercent);
          const worst = packageCost(p.items, basis, "worst");
          return [p.id, { prices, m: margin(prices.package, worst, settings.gatewayFeePercent), checks: packageChecks(prices, worst, settings) }];
        }),
      ),
    [packages, pricing, basis, settings],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return packages
      .filter((p) => (status === "all" || p.status === status) && (!needle || [p.name, p.description, contentsLabel(p.items)].some((v) => v.toLowerCase().includes(needle))))
      .sort((a, b) => PACKAGE_STATUSES.indexOf(a.status) - PACKAGE_STATUSES.indexOf(b.status) || a.sortOrder - b.sortOrder);
  }, [packages, query, status]);

  const selection = useRowSelection(filtered.map((p) => p.id));
  const paging = usePagination(filtered, `${query}|${status}`);
  const count = (s: PackageStatus) => String(packages.filter((p) => p.status === s).length);
  const totals = useMemo(
    () => ({
      revenue: packages.reduce((n, p) => n + p.revenuePaise, 0),
      sold: packages.reduce((n, p) => n + p.sold, 0),
      unused: packages.reduce((n, p) => n + p.creditsUnused, 0),
      flagged: packages.filter((p) => p.status === "active" && Object.values(numbers.get(p.id)!.checks).some(Boolean)).length,
    }),
    [packages, numbers],
  );

  const update = (ids: string[], patch: Partial<InterviewPackage>) => {
    setPackages((cur) => cur.map((p) => (ids.includes(p.id) ? { ...p, ...patch } : p)));
    notSaved();
  };

  function activate(p: InterviewPackage) {
    const n = numbers.get(p.id)!;
    if (n.checks.belowCost) {
      toast.error("Can't make it active", "Its price doesn't cover the AI cost and gateway fee. Edit the package first.");
      return;
    }
    if (n.checks.lowMargin)
      return setConfirm({
        title: `Make "${p.name}" active?`,
        description: `Its margin is ${n.m.percent.toFixed(0)}%, under your ${settings.minMarginPercent}% minimum.`,
        label: "Make active anyway",
        run: () => update([p.id], { status: "active" }),
      });
    update([p.id], { status: "active" });
  }

  function exportSelected() {
    const chosen = packages.filter((p) => selection.isSelected(p.id));
    downloadCsv(
      "interview-packages.csv",
      ["Package", "Status", "Contents", "Interviews", "Actual (INR)", "One by one (INR)", "Package price (INR)", "Discount %", "Margin %", "Validity days", "Popular", "Sold", "Revenue (INR)", "Credits unused"],
      chosen.map((p) => {
        const n = numbers.get(p.id)!;
        return [
          p.name,
          PACKAGE_STATUS_LABELS[p.status],
          contentsLabel(p.items),
          String(interviewCount(p.items)),
          String(n.prices.actual / 100),
          String(n.prices.oneByOne / 100),
          String(n.prices.package / 100),
          String(p.discountPercent),
          n.m.percent.toFixed(1),
          String(p.validityDays),
          p.popular ? "Yes" : "No",
          String(p.sold),
          String(p.revenuePaise / 100),
          String(p.creditsUnused),
        ];
      }),
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="relative w-full sm:w-auto sm:max-w-xs sm:min-w-0 sm:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Package name or contents" aria-label="Search packages" className="h-9 pl-8" />
        </div>
        <select aria-label="Status" className={tableSelectCls} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="all">All statuses</option>
          {PACKAGE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {PACKAGE_STATUS_LABELS[s]}
            </option>
          ))}
        </select>
        <Link href="/jmp-admin/mock-interviews/packages/new" className={cn(buttonVariants(), "ml-auto h-11 sm:h-9")}>
          <Plus className="size-4" /> New package
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatBox label="All packages" value={String(packages.length)} active={status === "all"} onClick={() => setStatus("all")} />
        {PACKAGE_STATUSES.map((s) => (
          <StatBox key={s} label={PACKAGE_STATUS_LABELS[s]} value={count(s)} active={status === s} onClick={() => setStatus(status === s ? "all" : s)} />
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Money label="Revenue from packages" value={rupees(totals.revenue)} tone="text-emerald-700" />
        <Money label="Packages sold" value={totals.sold.toLocaleString("en-IN")} />
        <Money label="Credits not used yet" value={totals.unused.toLocaleString("en-IN")} note="Interviews bought in packages that haven't been taken and haven't expired." />
        <Money
          label="Active, needing a look"
          value={String(totals.flagged)}
          tone={totals.flagged ? "text-amber-700" : undefined}
          note="Active packages whose price no longer covers cost, is under your minimum margin, or now costs more than booking one by one, because rates or costs changed since they were saved."
        />
      </div>

      <BulkBar selection={selection}>
        <Button variant="outline" size="sm" onClick={exportSelected}>
          <Download className="size-4" /> Export CSV
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            setConfirm({
              title: `Archive ${selection.count} ${selection.count === 1 ? "package" : "packages"}?`,
              description: "They come off sale. Credits people already bought stay valid until they expire.",
              label: "Archive",
              run: () => {
                update([...selection.selected], { status: "archived", popular: false });
                selection.clear();
              },
            })
          }
        >
          <Archive className="size-4" /> Archive
        </Button>
      </BulkBar>

      <TableBox minWidth={980}>
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="w-10 px-3 py-2.5">
              <SelectAllCheckbox selection={selection} />
            </th>
            <th className="px-4 py-2.5 font-medium">Package</th>
            <th className="px-4 py-2.5 font-medium">Status</th>
            <th className="px-4 py-2.5 text-right font-medium">Price</th>
            <th className="px-4 py-2.5 text-right font-medium">
              <span className="inline-flex items-center gap-1">
                Margin <InfoTip label="About margin">Package price less worst-case AI cost and the gateway fee, at today&apos;s rates and costs.</InfoTip>
              </span>
            </th>
            <th className="px-4 py-2.5 font-medium">Validity</th>
            <th className="px-4 py-2.5 text-right font-medium">Sold</th>
            <th className="px-4 py-2.5 text-right font-medium">Action</th>
          </tr>
        </thead>
        <tbody>
          {paging.paged.map((p) => {
            const n = numbers.get(p.id)!;
            const flagged = p.status === "active" && Object.values(n.checks).some(Boolean);
            return (
              <tr key={p.id} className={cn("border-b border-border align-top last:border-0 hover:bg-muted/40", selection.isSelected(p.id) && "bg-primary/5")}>
                <td className="px-3 py-3">
                  <RowCheckbox selection={selection} id={p.id} label={p.name} />
                </td>
                <td className="max-w-[22rem] px-4 py-2.5">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Link href={`/jmp-admin/mock-interviews/packages/${p.id}`} className="truncate hover:underline">
                      {p.name}
                    </Link>
                    {p.popular && (
                      <Badge variant="warning">
                        <Star className="size-3" aria-hidden /> Popular
                      </Badge>
                    )}
                  </span>
                  <ContentsChips items={p.items} className="mt-1" />
                </td>
                <td className="px-4 py-2.5">
                  <PackageStatusBadge status={p.status} />
                  {flagged && <span className="mt-1 block text-xs text-amber-700">Check pricing</span>}
                </td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">
                  <s className="block text-xs text-muted-foreground">{rupees(n.prices.actual)}</s>
                  <span className="font-medium">{rupees(n.prices.package)}</span>
                  <span className="block text-xs text-muted-foreground">{p.discountPercent}% off</span>
                </td>
                <td className={cn("px-4 py-2.5 text-right whitespace-nowrap tabular-nums", marginTone(n.m.percent, n.m.profit, settings))}>
                  {n.m.percent.toFixed(0)}%<span className="block text-xs">{rupees(n.m.profit)}</span>
                </td>
                <td className="px-4 py-2.5 whitespace-nowrap">{validityLabel(p.validityDays)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  {p.sold}
                  {p.creditsUnused > 0 && <span className="block text-xs text-muted-foreground">{p.creditsUnused} unused</span>}
                </td>
                <td className="px-4 py-2 text-right">
                  <RowActions label={p.name}>
                    <DropdownMenuItem onClick={() => router.push(`/jmp-admin/mock-interviews/packages/${p.id}`)}>
                      {p.status === "active" ? <Eye /> : <Pencil />} {p.status === "active" ? "View" : "Edit"}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => router.push(`/jmp-admin/mock-interviews/packages/new?copy=${p.id}`)}>
                      <Copy /> Duplicate
                    </DropdownMenuItem>
                    {p.status !== "active" && (
                      <DropdownMenuItem onClick={() => activate(p)}>
                        <Power /> Make active
                      </DropdownMenuItem>
                    )}
                    {p.status !== "archived" && (
                      <DropdownMenuItem onClick={() => update([p.id], { popular: !p.popular })}>
                        <Star /> {p.popular ? "Remove Popular" : "Mark Popular"}
                      </DropdownMenuItem>
                    )}
                    {p.status !== "archived" && (
                      <DropdownMenuItem
                        onClick={() =>
                          setConfirm({
                            title: `Archive "${p.name}"?`,
                            description: "It comes off sale. Credits people already bought stay valid until they expire.",
                            label: "Archive",
                            run: () => update([p.id], { status: "archived", popular: false }),
                          })
                        }
                      >
                        <Archive /> Archive
                      </DropdownMenuItem>
                    )}
                  </RowActions>
                </td>
              </tr>
            );
          })}
          {filtered.length === 0 && (
            <tr>
              <td colSpan={8} className="px-4 py-10 text-center text-sm text-muted-foreground">
                No packages match these filters.
              </td>
            </tr>
          )}
        </tbody>
      </TableBox>
      <TablePagination paging={paging} />

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.title ?? ""}
        description={confirm?.description}
        confirmLabel={confirm?.label}
        destructive={confirm?.destructive}
        onConfirm={() => confirm?.run()}
      />
    </div>
  );
}

/* ---------------- purchases ---------------- */

type PurchaseState = "active" | "soon" | "expired" | "used";
const PURCHASE_STATE: Record<PurchaseState, { label: string; variant: "success" | "warning" | "danger" | "neutral" }> = {
  active: { label: "Active", variant: "success" },
  soon: { label: "Expiring soon", variant: "warning" },
  expired: { label: "Expired", variant: "neutral" },
  used: { label: "All used", variant: "neutral" },
};
const PURCHASE_STATES = Object.keys(PURCHASE_STATE) as PurchaseState[];

function stateOf(p: PackagePurchase, now: number): PurchaseState {
  if (p.used >= p.total) return "used";
  const left = new Date(p.expiresAt).getTime() - now;
  if (left <= 0) return "expired";
  return left <= SOON_DAYS * 86_400_000 ? "soon" : "active";
}

function PurchasesTab({ purchases: initial, packages }: { purchases: PackagePurchase[]; packages: InterviewPackage[] }) {
  const router = useRouter();
  const mounted = useMounted();
  const sp = useInitialQuery();
  const [purchases, setPurchases] = useState(initial);
  const [query, setQuery] = useState(sp.get("q") ?? "");
  const [state, setState] = useState<"all" | PurchaseState>(() => pick(sp.get("state"), ["all", ...PURCHASE_STATES], "all"));
  const [source, setSource] = useState<"all" | "paid" | "admin">(() => pick(sp.get("source"), ["all", "paid", "admin"] as const, "all"));
  const [fromInput, setFromInput] = useState(lastDays(7).from);
  const [toInput, setToInput] = useState(lastDays(7).to);
  const rangeError = dateRangeError(fromInput, toInput);
  const range = rangeError ? lastDays(7) : { from: fromInput, to: toInput };
  const [giving, setGiving] = useState<{ email: string } | null>(null);
  const [viewing, setViewing] = useState<PackagePurchase | null>(null);
  useQuerySync({ tab: "purchases", q: query.trim(), state, source }, { tab: "packages", state: "all", source: "all" });

  const now = Date.now();
  const inRange = useMemo(
    () =>
      purchases.filter((p) => {
        const d = ymd(new Date(p.purchasedAt));
        return d >= range.from && d <= range.to && (source === "all" || p.source === source);
      }),
    [purchases, range.from, range.to, source],
  );
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return inRange
      .filter((p) => (state === "all" || stateOf(p, now) === state) && (!needle || [p.user.name, p.user.email, p.packageName, p.invoiceNo ?? ""].some((v) => v.toLowerCase().includes(needle))))
      .sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt));
  }, [inRange, query, state, now]);

  const selection = useRowSelection(filtered.map((p) => p.id));
  const paging = usePagination(filtered, `${query}|${state}|${source}|${range.from}|${range.to}`);
  const totals = useMemo(() => {
    let revenue = 0,
      sold = 0,
      used = 0,
      expired = 0,
      unused = 0,
      owed = 0;
    for (const p of inRange) {
      revenue += p.paidPaise;
      sold += p.total;
      used += p.used;
      const left = p.total - p.used;
      if (stateOf(p, now) === "expired") expired += left;
      else {
        unused += left;
        owed += p.total ? (p.paidPaise * left) / p.total : 0;
      }
    }
    return { revenue, sold, used, expired, unused, owed: Math.round(owed / 100) * 100 };
  }, [inRange, now]);

  function exportSelected() {
    const chosen = purchases.filter((p) => selection.isSelected(p.id));
    downloadCsv(
      `package-purchases-${range.from}-to-${range.to}.csv`,
      ["Bought", "Name", "Email", "Package", "Contents", "Paid (INR)", "Source", "Credits used", "Credits total", "Expires", "Status", "Invoice", "Note"],
      chosen.map((p) => [
        p.purchasedAt,
        p.user.name,
        p.user.email,
        p.packageName,
        contentsLabel(p.items),
        String(p.paidPaise / 100),
        p.source === "paid" ? "Paid" : "Added by admin",
        String(p.used),
        String(p.total),
        p.expiresAt,
        PURCHASE_STATE[stateOf(p, now)].label,
        p.invoiceNo ?? "",
        p.note ?? "",
      ]),
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="relative w-full sm:w-auto sm:max-w-xs sm:min-w-0 sm:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, email, package or invoice" aria-label="Search purchases" className="h-9 pl-8" />
        </div>
        <select aria-label="Bought how" className={tableSelectCls} value={source} onChange={(e) => setSource(e.target.value as typeof source)}>
          <option value="all">Paid and added</option>
          <option value="paid">Paid</option>
          <option value="admin">Added by admin</option>
        </select>
        <DateRangeFields from={fromInput} to={toInput} onFrom={setFromInput} onTo={setToInput} error={rangeError} />
        <Button className="ml-auto h-11 sm:h-9" onClick={() => setGiving({ email: "" })}>
          <Gift className="size-4" /> Give credits
        </Button>
      </div>
      {rangeError && <p className="-mt-2 text-xs text-destructive">{rangeError}</p>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <StatBox label="Purchases" value={String(inRange.length)} active={state === "all"} onClick={() => setState("all")} />
        {PURCHASE_STATES.map((s) => (
          <StatBox key={s} label={PURCHASE_STATE[s].label} value={String(inRange.filter((p) => stateOf(p, now) === s).length)} active={state === s} onClick={() => setState(state === s ? "all" : s)} />
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Money label="Paid" value={rupees(totals.revenue)} tone="text-emerald-700" />
        <Money label="Credits sold" value={String(totals.sold)} />
        <Money label="Used" value={String(totals.used)} />
        <Money label="Expired unused" value={String(totals.expired)} />
        <Money
          label="Owed in service"
          value={rupees(totals.owed)}
          tone="text-amber-700"
          note="Unused, unexpired credits × the price paid per credit: interviews people have paid for and can still take."
        />
      </div>

      <BulkBar selection={selection}>
        <Button variant="outline" size="sm" onClick={exportSelected}>
          <Download className="size-4" /> Export CSV
        </Button>
      </BulkBar>

      <TableBox minWidth={1000}>
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="w-10 px-3 py-2.5">
              <SelectAllCheckbox selection={selection} />
            </th>
            <th className="px-4 py-2.5 font-medium">Bought</th>
            <th className="px-4 py-2.5 font-medium">Buyer</th>
            <th className="px-4 py-2.5 font-medium">Package</th>
            <th className="px-4 py-2.5 font-medium">Credits</th>
            <th className="px-4 py-2.5 font-medium">Expires</th>
            <th className="px-4 py-2.5 text-right font-medium">Paid</th>
            <th className="px-4 py-2.5 text-right font-medium">Action</th>
          </tr>
        </thead>
        <tbody>
          {paging.paged.map((p) => {
            const st = stateOf(p, now);
            return (
              <tr key={p.id} className={cn("border-b border-border align-top last:border-0 hover:bg-muted/40", selection.isSelected(p.id) && "bg-primary/5")}>
                <td className="px-3 py-3">
                  <RowCheckbox selection={selection} id={p.id} label={`${p.user.name}, ${p.packageName}`} />
                </td>
                <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">{mounted ? formatDateTime(p.purchasedAt) : ""}</td>
                <td className="max-w-[14rem] px-4 py-2.5">
                  <span className="block truncate">{p.user.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{p.user.email}</span>
                </td>
                <td className="max-w-[18rem] px-4 py-2.5">
                  <span className="block truncate font-medium">{p.packageName}</span>
                  <ContentsChips items={p.items} className="mt-1" />
                </td>
                <td className="px-4 py-2.5">
                  <span className="tabular-nums">
                    {p.used} of {p.total} used
                  </span>
                  <span className="mt-1 block h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                    <span className="block h-full rounded-full bg-primary" style={{ width: `${(p.used / Math.max(1, p.total)) * 100}%` }} />
                  </span>
                </td>
                <td className="px-4 py-2.5 whitespace-nowrap">
                  <Badge variant={PURCHASE_STATE[st].variant}>{PURCHASE_STATE[st].label}</Badge>
                  <span className="mt-1 block text-xs text-muted-foreground">{mounted ? formatDateTime(p.expiresAt) : ""}</span>
                </td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">
                  {p.source === "paid" ? rupees(p.paidPaise) : <span className="text-xs text-muted-foreground">Added by admin</span>}
                  {p.invoiceNo && <span className="block text-xs text-muted-foreground">{p.invoiceNo}</span>}
                </td>
                <td className="px-4 py-2 text-right">
                  <RowActions label={`${p.user.name}, ${p.packageName}`}>
                    <DropdownMenuItem onClick={() => setViewing(p)}>
                      <Eye /> View credits
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setGiving({ email: p.user.email })}>
                      <Gift /> Give this buyer credits
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => router.push(`/jmp-admin/users?q=${encodeURIComponent(p.user.email)}`)}>
                      <User /> View user
                    </DropdownMenuItem>
                  </RowActions>
                </td>
              </tr>
            );
          })}
          {filtered.length === 0 && (
            <tr>
              <td colSpan={8} className="px-4 py-10 text-center text-sm text-muted-foreground">
                No purchases match these filters.
              </td>
            </tr>
          )}
        </tbody>
      </TableBox>
      <TablePagination paging={paging} />

      <CreditsDialog purchase={viewing} mounted={mounted} onClose={() => setViewing(null)} />
      <GiveCreditsDialog
        open={giving !== null}
        initialEmail={giving?.email ?? ""}
        packages={packages.filter((p) => p.status !== "draft")}
        onClose={() => setGiving(null)}
        onGive={(email, pk, validityDays, note) => {
          const added: PackagePurchase = {
            id: `pp-${Date.now()}`,
            user: { name: email.split("@")[0], email },
            packageId: pk.id,
            packageName: pk.name,
            items: pk.items,
            paidPaise: 0,
            purchasedAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + validityDays * 86_400_000).toISOString(),
            source: "admin",
            note,
            used: 0,
            total: interviewCount(pk.items),
            invoiceNo: null,
          };
          setPurchases((cur) => [added, ...cur]);
          setGiving(null);
          toast.success("Credits given", `${email} now has ${added.total} interviews from "${pk.name}". (Sample: not saved.)`);
        }}
      />
    </div>
  );
}

/** One purchase's credits, type by type (sample: used ones are the first of each type). */
function CreditsDialog({ purchase: p, mounted, onClose }: { purchase: PackagePurchase | null; mounted: boolean; onClose: () => void }) {
  let usedLeft = p?.used ?? 0;
  return (
    <Dialog open={p !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{p?.packageName}</DialogTitle>
          <DialogDescription>
            {p?.user.name} · {p?.user.email}
          </DialogDescription>
        </DialogHeader>
        {p && (
          <div className="space-y-3 text-sm">
            <ul className="divide-y rounded-xl border">
              {p.items.map((it) => {
                const used = Math.min(it.count, usedLeft);
                usedLeft -= used;
                return (
                  <li key={`${it.difficulty}-${it.durationMin}`} className="flex items-center justify-between gap-3 px-3 py-2">
                    <ContentsChips items={[{ ...it, count: it.count }]} />
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {used} used · {it.count - used} left
                    </span>
                  </li>
                );
              })}
            </ul>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
              <dt className="text-muted-foreground">Bought</dt>
              <dd>{mounted ? formatDateTime(p.purchasedAt) : ""}</dd>
              <dt className="text-muted-foreground">Expires</dt>
              <dd>{mounted ? formatDateTime(p.expiresAt) : ""}</dd>
              <dt className="text-muted-foreground">Paid</dt>
              <dd>{p.source === "paid" ? rupees(p.paidPaise) : "Added by admin"}</dd>
              {p.invoiceNo && (
                <>
                  <dt className="text-muted-foreground">Invoice</dt>
                  <dd>{p.invoiceNo}</dd>
                </>
              )}
              {p.note && (
                <>
                  <dt className="text-muted-foreground">Note</dt>
                  <dd>{p.note}</dd>
                </>
              )}
            </dl>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** P29: credits by hand, for support cases. They cost nothing and are marked as added by admin. */
function GiveCreditsDialog({
  open,
  initialEmail,
  packages,
  onClose,
  onGive,
}: {
  open: boolean;
  initialEmail: string;
  packages: InterviewPackage[];
  onClose: () => void;
  onGive: (email: string, pk: InterviewPackage, validityDays: number, note: string) => void;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [pkId, setPkId] = useState("");
  const [validity, setValidity] = useState("");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setEmail(initialEmail);
      setPkId("");
      setValidity("");
      setNote("");
      setTried(false);
    }
  }
  const pk = packages.find((p) => p.id === pkId) ?? null;
  const days = validity === "" ? (pk?.validityDays ?? 0) : Number(validity);
  const errors = {
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? "" : "Enter the buyer's email.",
    pk: pk ? "" : "Pick which interviews to give.",
    validity: Number.isInteger(days) && days >= 7 && days <= 730 ? "" : "Between 7 and 730 days.",
    note: note.trim().length >= 5 ? "" : "Say why, for the record (5 characters or more).",
  };
  const bad = Object.values(errors).some(Boolean);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Give interview credits</DialogTitle>
          <DialogDescription>Free of charge, marked as added by admin.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Field label="Buyer's email" hint={tried && errors.email ? errors.email : undefined}>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11 sm:h-9" placeholder="name@example.com" />
          </Field>
          <Field label="Interviews to give" hint={tried && errors.pk ? errors.pk : "The same interviews as one of your packages."}>
            <select className={cn(tableSelectCls, "h-11 w-full sm:h-9")} value={pkId} onChange={(e) => setPkId(e.target.value)}>
              <option value="">Choose a package</option>
              {packages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}: {contentsLabel(p.items)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Valid for (days)" hint={tried && errors.validity ? errors.validity : pk ? `Leave empty for the package's ${pk.validityDays} days.` : undefined}>
            <Input type="number" min={7} max={730} value={validity} onChange={(e) => setValidity(e.target.value)} className="h-11 w-32 sm:h-9" placeholder={pk ? String(pk.validityDays) : ""} />
          </Field>
          <Field label="Reason" hint={tried && errors.note ? errors.note : "Kept with the credits, e.g. a ticket number."}>
            <Input value={note} onChange={(e) => setNote(e.target.value)} className="h-11 sm:h-9" maxLength={200} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              setTried(true);
              if (!bad && pk) onGive(email.trim().toLowerCase(), pk, days, note.trim());
            }}
          >
            <Gift className="size-4" /> Give credits
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Money({ label, value, tone, note }: { label: string; value: React.ReactNode; tone?: string; note?: string }) {
  return (
    <div className="rounded-xl border bg-card px-3 py-2.5">
      <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
        {label}
        {note && <InfoTip label={`About ${label}`}>{note}</InfoTip>}
      </p>
      <p className={cn("mt-0.5 text-base font-semibold tabular-nums", tone)}>{value}</p>
    </div>
  );
}

"use client";

// Admin → Mock interviews → Packages → New / Edit (docs/interview-packs/spec.md
// §2, P1–P16, P22–P24). Live rates and real AI costs; the server re-checks the guardrails on save.

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Archive, Lock, Plus, Power, Save, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { ConfirmDialog } from "@/components/admin/ui/confirm-dialog";
import { toast } from "@/components/admin/ui/toast";
import { tableSelectCls } from "@/components/admin/ui/data-table";
import { Field, Toggle } from "@/components/admin/settings/form-bits";
import { InfoTip } from "@/components/ui/info-tip";
import { CheckNotes, PackageStatusBadge, PriceTrio, ProfitTable, cardCls, levelDiscountNote, worstCode } from "@/components/admin/mock-interviews/package-bits";
import type { CodeTerms } from "@/lib/coupons/profit";
import { savePackageAction, setPackagesStatusAction } from "@/actions/admin-packages";
import { DIFFICULTIES, aiInterviewQuote, rupees, type Difficulty, type PricingByDifficulty } from "@/lib/mock-interviews/model";
import {
  PACKAGE_LIMITS,
  costBasis,
  interviewCount,
  margin,
  packageChecks,
  packageCost,
  packageErrors,
  packagePrices,
  totalMinutes,
  validityLabel,
  type InterviewPackage,
  type PackageItem,
  type PackageSettings,
  type PackageStatus,
  type RealCosts,
} from "@/lib/mock-interviews/packages-model";
import { cn } from "@/lib/utils";
import { PackageCard } from "@/components/mock-interviews/package-card";

const LIST = "/jmp-admin/mock-interviews/packages";

export function PackageEditor({
  mode,
  initial,
  pricing,
  durations,
  realCosts,
  settings,
  codes,
}: {
  mode: "new" | "copy" | "edit";
  initial: (InterviewPackage & { locked: boolean }) | null;
  pricing: PricingByDifficulty;
  durations: number[];
  realCosts: RealCosts;
  settings: PackageSettings;
  codes: CodeTerms[];
}) {
  const router = useRouter();
  const status: PackageStatus = mode === "edit" && initial ? initial.status : "draft";
  // Once on sale, a package keeps its contents and discount (P24); duplicate to change them.
  const locked = mode === "edit" && !!initial?.locked;
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState(mode === "copy" && initial ? `${initial.name} (copy)` : (initial?.name ?? ""));
  const [description, setDescription] = useState(initial?.description ?? "");
  const [popular, setPopular] = useState(mode === "edit" ? (initial?.popular ?? false) : false);
  const [sortOrder, setSortOrder] = useState(String(initial?.sortOrder ?? 10));
  const [validity, setValidity] = useState(String(initial?.validityDays ?? 90));
  const [discount, setDiscount] = useState(String(initial?.discountPercent ?? 30));
  const [items, setItems] = useState<PackageItem[]>(initial?.items ?? [{ difficulty: "Medium", durationMin: durations.includes(30) ? 30 : durations[0], count: 3 }]);
  const [tried, setTried] = useState(false);
  const [confirm, setConfirm] = useState<{ title: string; description: string; label: string; run: () => void } | null>(null);

  const discountNum = discount === "" ? NaN : Number(discount);
  const validityNum = validity === "" ? NaN : Number(validity);
  const basis = useMemo(() => costBasis(realCosts, settings), [realCosts, settings]);
  const prices = packagePrices(items, pricing, discountNum);
  const worst = packageCost(items, basis, "worst");
  const checks = packageChecks(prices, worst, settings);
  const m = margin(prices.package, worst, settings.gatewayFeePercent);
  const errors = packageErrors({ name, description, validityDays: validityNum, discountPercent: discountNum, items }, durations);

  const setItem = (i: number, patch: Partial<PackageItem>) => setItems((cur) => cur.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  function addItem() {
    const taken = new Set(items.map((it) => `${it.difficulty}-${it.durationMin}`));
    for (const d of DIFFICULTIES)
      for (const len of durations)
        if (!taken.has(`${d}-${len}`)) {
          setItems((cur) => [...cur, { difficulty: d, durationMin: len, count: 1 }]);
          return;
        }
  }

  function send(intent: "draft" | "active" | "keep", confirmLowMargin = false) {
    const done = intent === "active" ? "Package is now active" : intent === "draft" ? "Draft saved" : "Changes saved";
    startTransition(async () => {
      try {
        const r = await savePackageAction({
          id: mode === "edit" ? initial?.id : undefined,
          name: name.trim(),
          description: description.trim(),
          popular,
          sortOrder: Number(sortOrder) || 0,
          validityDays: validityNum,
          discountPercent: discountNum,
          items,
          intent,
          confirmLowMargin,
        });
        if (!r.ok) {
          // The server found the margin under the minimum: ask, then send again.
          if (r.needsConfirm)
            return setConfirm({ title: "Make it active with a low margin?", description: r.error, label: "Make active anyway", run: () => send(intent, true) });
          return void toast.error("Not saved", r.error);
        }
        toast.success(done);
        router.push(LIST);
        router.refresh();
      } catch {
        toast.error("Not saved", "Something went wrong. Try again.");
      }
    });
  }
  function save(next: "draft" | "active" | "keep") {
    setTried(true);
    if (errors.length) return;
    if (next === "active" && checks.belowCost) {
      toast.error("Can't make it active", "The price doesn't cover the AI, the voice and the gateway fee. Raise the price or lower the discount.");
      return;
    }
    if (next === "active" && checks.lowMargin)
      return setConfirm({
        title: "Make it active with a low margin?",
        description: `Margin is ${m.percent.toFixed(0)}%, under your ${settings.minMarginPercent}% minimum.`,
        label: "Make active anyway",
        run: () => send("active", true),
      });
    send(next);
  }
  function archive() {
    if (!initial) return;
    startTransition(async () => {
      try {
        const r = await setPackagesStatusAction({ ids: [initial.id], status: "archived" });
        if (!r.ok) return void toast.error("Not archived", r.error);
        toast.success("Package archived");
        router.push(LIST);
        router.refresh();
      } catch {
        toast.error("Not archived", "Something went wrong. Try again.");
      }
    });
  }

  const title = mode === "edit" ? (initial?.name ?? "Package") : mode === "copy" ? "New AI interview package (copy)" : "New AI interview package";
  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={LIST} title="Back to AI interview packages" aria-label="Back to AI interview packages" className={cn(buttonVariants({ variant: "ghost" }), "h-11 sm:h-9")}>
          <ArrowLeft className="size-4" aria-hidden /> Back
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
        <PackageStatusBadge status={status} />
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4">
          <section className={cardCls}>
            <h2 className="text-base font-semibold">Details</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label="Name" hint={`What buyers see, e.g. "Job switch pack". ${PACKAGE_LIMITS.nameMin} to ${PACKAGE_LIMITS.nameMax} characters.`} className="sm:col-span-2">
                <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={PACKAGE_LIMITS.nameMax} className="h-11 sm:h-9" />
              </Field>
              <Field label="Short description (optional)" hint={`${description.length}/${PACKAGE_LIMITS.descriptionMax}`} className="sm:col-span-2">
                <Input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={PACKAGE_LIMITS.descriptionMax} className="h-11 sm:h-9" />
              </Field>
              <Field label="Credits valid for (days)" hint={Number.isInteger(validityNum) ? `Shown to buyers as "${validityLabel(validityNum)}". ${PACKAGE_LIMITS.validityMin} to ${PACKAGE_LIMITS.validityMax} days.` : `${PACKAGE_LIMITS.validityMin} to ${PACKAGE_LIMITS.validityMax} days.`}>
                <Input type="number" min={PACKAGE_LIMITS.validityMin} max={PACKAGE_LIMITS.validityMax} value={validity} onChange={(e) => setValidity(e.target.value)} className="h-11 w-32 sm:h-9" />
              </Field>
              <Field label="Display order" hint="Lower numbers show first.">
                <Input type="number" min={1} max={999} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} className="h-11 w-24 sm:h-9" />
              </Field>
              <div className="sm:col-span-2">
                <Toggle checked={popular} onChange={setPopular} label="Popular" hint="Shows a Popular badge, and lists this package on the public AI mock interviews page." />
              </div>
            </div>
          </section>

          <section className={cardCls}>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold">AI interviews in the package</h2>
              <InfoTip label="About interview types">
                Each interview bought gives the buyer one credit, usable only for that exact level and length.
              </InfoTip>
            </div>
            {locked && (
              <p className="mt-2 flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
                <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                This package has been on sale, so its interviews and discount are fixed. Duplicate it to sell a different mix or price.
              </p>
            )}
            <ul className="mt-3 space-y-2">
              {items.map((it, i) => {
                const q = aiInterviewQuote(it.durationMin, pricing[it.difficulty]);
                return (
                  <li key={i} className="flex flex-wrap items-end gap-2 rounded-xl border bg-white/50 p-3">
                    <Field label="Level">
                      <select disabled={locked} aria-label="Level" className={cn(tableSelectCls, "h-11 sm:h-9")} value={it.difficulty} onChange={(e) => setItem(i, { difficulty: e.target.value as Difficulty })}>
                        {DIFFICULTIES.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Length">
                      <select disabled={locked} aria-label="Length" className={cn(tableSelectCls, "h-11 sm:h-9")} value={it.durationMin} onChange={(e) => setItem(i, { durationMin: Number(e.target.value) })}>
                        {durations.map((len) => (
                          <option key={len} value={len}>
                            {len} min
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="How many">
                      <Input
                        type="number"
                        disabled={locked}
                        min={PACKAGE_LIMITS.countMin}
                        max={PACKAGE_LIMITS.countMax}
                        value={Number.isFinite(it.count) ? it.count : ""}
                        onChange={(e) => setItem(i, { count: e.target.value === "" ? NaN : Number(e.target.value) })}
                        className="h-11 w-20 sm:h-9"
                      />
                    </Field>
                    <p className="min-w-[9rem] flex-1 pb-1 text-xs text-muted-foreground">
                      {rupees(q.full)} each at list
                      {q.percent > 0 && (
                        <>
                          <br />
                          {rupees(q.final)} each today ({q.percent}% off)
                        </>
                      )}
                    </p>
                    {!locked && items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setItems((cur) => cur.filter((_, j) => j !== i))}
                        aria-label={`Remove ${it.difficulty} ${it.durationMin} min`}
                        className="inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive sm:size-9"
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            {!locked && items.length < PACKAGE_LIMITS.itemsMax && (
              <Button variant="outline" className="mt-3 h-11 sm:h-9" onClick={addItem}>
                <Plus className="size-4" /> Add interview type
              </Button>
            )}
            <p className="mt-3 text-xs text-muted-foreground">
              {interviewCount(items.filter((it) => Number.isFinite(it.count)))} interviews, {totalMinutes(items.filter((it) => Number.isFinite(it.count)))} minutes in all.
            </p>
          </section>

          <section className={cardCls}>
            <h2 className="text-base font-semibold">Price</h2>
            <div className="mt-3">
              <Field label="Package discount" hint="Taken off the actual price (1). Today's level discounts don't stack with it.">
                <div className="flex items-center gap-1.5">
                  <Input type="number" disabled={locked} min={0} max={PACKAGE_LIMITS.discountMax} value={discount} onChange={(e) => setDiscount(e.target.value)} className="h-11 w-24 sm:h-9" />
                  <span className="text-sm text-muted-foreground">% off</span>
                </div>
              </Field>
            </div>
            <div className="mt-3 space-y-3">
              <PriceTrio prices={prices} discountPercent={Number.isFinite(discountNum) ? discountNum : 0} levelDiscounts={levelDiscountNote(items, pricing)} />
              <CheckNotes checks={checks} settings={settings} codeLoss={items.length ? worstCode(name, prices.package, worst, codes, settings) : null} />
            </div>
          </section>

          <ProfitTable items={items.filter((it) => Number.isFinite(it.count))} prices={prices} basis={basis} settings={settings} />
        </div>

        {/* What buyers will see (P15–P16), and the actions. */}
        <aside className="space-y-3 lg:sticky lg:top-4 lg:self-start">
          <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">What buyers see</p>
          <PackageCard
            pkg={{ name, description, popular, items: items.filter((it) => Number.isFinite(it.count)), actual: prices.actual, price: prices.package, validityDays: validityNum }}
          />
          {tried && errors.length > 0 && (
            <ul className="space-y-1 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
          <div className="grid gap-2">
            {status === "draft" ? (
              <>
                <Button className="h-11 sm:h-9" onClick={() => save("active")} disabled={checks.belowCost || pending}>
                  <Power className="size-4" /> Save and make active
                </Button>
                <Button variant="outline" className="h-11 sm:h-9" onClick={() => save("draft")} disabled={pending}>
                  <Save className="size-4" /> Save as draft
                </Button>
              </>
            ) : (
              <>
                <Button className="h-11 sm:h-9" onClick={() => save("keep")} disabled={pending}>
                  <Save className="size-4" /> Save changes
                </Button>
                {status === "archived" && (
                  <Button variant="outline" className="h-11 sm:h-9" onClick={() => save("active")} disabled={checks.belowCost || pending}>
                    <Power className="size-4" /> Put back on sale
                  </Button>
                )}
              </>
            )}
            {mode === "edit" && status !== "archived" && (
              <Button
                variant="outline"
                className="h-11 sm:h-9"
                disabled={pending}
                onClick={() =>
                  setConfirm({
                    title: `Archive "${initial?.name}"?`,
                    description: "It comes off sale. Credits people already bought stay valid until they expire.",
                    label: "Archive",
                    run: archive,
                  })
                }
              >
                <Archive className="size-4" /> Archive
              </Button>
            )}
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.title ?? ""}
        description={confirm?.description}
        confirmLabel={confirm?.label}
        onConfirm={() => confirm?.run()}
      />
    </div>
  );
}

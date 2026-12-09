"use client";

// Mock interviews → AI interview packages (docs/interview-packs/spec.md P15–P18).
// The buyer's unused credits, the packages on sale, and a confirm-and-pay step.
// Paying runs through Razorpay; the server confirms the payment before any credit exists.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bot,
  CalendarClock,
  CheckCircle2,
  Gift,
  Info,
  Loader2,
  PackageOpen,
  Receipt,
  ShieldCheck,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import {
  PackageCard,
  type PackageCardData,
} from "@/components/mock-interviews/package-card";
import { CtaGlow, ctaClass } from "@/components/mock-interviews/cta";
import { LevelTag } from "@/components/mock-interviews/visual-kit";
import { longDate, rupees } from "@/lib/mock-interviews/model";
import {
  interviewCount,
  savingPercent,
  sortItems,
  typeLabel,
} from "@/lib/mock-interviews/packages-model";
import type { MyCredit } from "@/lib/mock-interviews/packages-model";
import { useMounted } from "@/lib/use-mounted";
import { openRazorpay } from "@/lib/razorpay-checkout";
import { startPackageCheckoutAction } from "@/actions/packages";
import { closeCheckoutAction, verifyCheckoutAction } from "@/actions/payments";
import { BillingDetailsDialog } from "@/components/billing/billing-details-form";
import { CodeBox, useCouponCode } from "@/components/coupons/code-box";
import { getMyBillingAction, saveMyBillingAction } from "@/actions/billing-details";
import { EMPTY_BILLING, type BillingDetails } from "@/lib/invoices/billing-details";
import { cn } from "@/lib/utils";

type ShopPackage = PackageCardData & { id: string };
const SOON_MS = 7 * 86_400_000;

export function PackagesShop({
  packages,
  credits,
  openId,
}: {
  packages: ShopPackage[];
  credits: MyCredit[];
  openId?: string;
}) {
  const mounted = useMounted();
  const [buying, setBuying] = useState<ShopPackage | null>(null);
  // A link from the public page (?package=) opens that package's checkout.
  useEffect(() => {
    const p = openId ? packages.find((x) => x.id === openId) : undefined;
    if (p) setBuying(p);
  }, [openId, packages]);
  const bought = groupByPackage(credits);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="flex items-center gap-3 bg-gradient-to-r from-primary/12 via-violet-500/8 to-transparent p-4 md:p-5">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-violet-600 text-white shadow-sm">
            <PackageOpen className="size-6" aria-hidden />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight">
              AI interview packages
            </h1>
          </div>
        </div>
      </section>

      {/* Wide screens: packages on sale take 75%, the ones already bought sit in the
          right 25% (owner, December 7, 2026), so buying more never pushes the shop
          down. Narrower: on sale first, bought below. */}
      <div
        className={cn(
          "grid gap-5",
          bought.length > 0 && "xl:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]",
        )}
      >
        <div className="min-w-0 space-y-4">
          {packages.length === 0 ? (
            <p className="rounded-2xl border border-dashed bg-card p-8 text-center text-sm text-muted-foreground">
              No AI interview packages are on sale right now.
            </p>
          ) : (
            <section className="space-y-3" aria-labelledby="packages-on-sale">
              <h2 id="packages-on-sale" className="text-base font-semibold">
                Packages on sale
              </h2>
              <div
                className={cn(
                  "grid gap-4 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2",
                  bought.length > 0 ? "2xl:grid-cols-3" : "xl:grid-cols-3",
                )}
              >
                {packages.map((p) => (
                  <PackageCard
                    key={p.id}
                    pkg={p}
                    action={
                      <Button
                        variant="action"
                        size="lg"
                        className="w-full"
                        onClick={() => setBuying(p)}
                      >
                        Buy for {rupees(p.price)}
                      </Button>
                    }
                  />
                ))}
              </div>
            </section>
          )}

          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            Packages are for AI mock interviews only, not Expert interviews or
            Lead management. Credits included with your plan are used first,
            then package credits, then you pay per interview.
          </p>
        </div>

        <BoughtPackages bought={bought} mounted={mounted} />
      </div>

      <BuyDialog
        pkg={buying}
        mounted={mounted}
        onClose={() => setBuying(null)}
      />
    </div>
  );
}

/** One package the buyer has paid for, with its credits (P17–P18). */
interface BoughtPackage {
  purchaseId: string;
  name: string;
  boughtAt: string;
  invoiceNumber: string | null;
  source: "paid" | "admin";
  expiresAt: string;
  credits: MyCredit[];
  left: number;
  total: number;
}

function groupByPackage(credits: MyCredit[]): BoughtPackage[] {
  const map = new Map<string, BoughtPackage>();
  for (const c of credits) {
    // Grouped by purchase, so two buys of the same package stay apart.
    const g = map.get(c.purchaseId) ?? {
      purchaseId: c.purchaseId,
      name: c.packageName,
      boughtAt: c.boughtAt,
      invoiceNumber: c.invoiceNumber,
      source: c.source,
      expiresAt: c.expiresAt,
      credits: [],
      left: 0,
      total: 0,
    };
    g.credits.push(c);
    g.left += c.left;
    g.total += c.total;
    if (c.left > 0 && c.expiresAt < g.expiresAt) g.expiresAt = c.expiresAt;
    map.set(c.purchaseId, g);
  }
  // Soonest to run out first; packages with nothing left drop off.
  return [...map.values()]
    .filter((g) => g.left > 0)
    .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
}

/** The packages the buyer already paid for, and what's left in each. */
function BoughtPackages({
  bought,
  mounted,
}: {
  bought: BoughtPackage[];
  mounted: boolean;
}) {
  if (bought.length === 0) return null;
  const left = bought.reduce((n, g) => n + g.left, 0);
  return (
    <section className="min-w-0 space-y-3" aria-labelledby="bought-packages">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 id="bought-packages" className="text-base font-semibold">
          Packages you&apos;ve bought
        </h2>
        <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary tabular-nums">
          {left} {left === 1 ? "interview" : "interviews"} left
        </span>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2 xl:grid-cols-1">
        {bought.map((g) => (
          <BoughtCard key={g.purchaseId} pkg={g} mounted={mounted} />
        ))}
      </ul>
    </section>
  );
}

function BoughtCard({
  pkg,
  mounted,
}: {
  pkg: BoughtPackage;
  mounted: boolean;
}) {
  const msLeft = new Date(pkg.expiresAt).getTime() - Date.now();
  const soon = mounted && msLeft < SOON_MS;
  const daysLeft = Math.max(0, Math.ceil(msLeft / 86_400_000));
  const leftPct = Math.round((pkg.left / pkg.total) * 100);
  const items = sortItems(
    pkg.credits.map((c) => ({ ...c, count: c.total })),
  ) as (MyCredit & { count: number })[];
  return (
    <li
      className={cn(
        "flex flex-col overflow-hidden rounded-2xl border bg-card shadow-sm",
        soon && "border-amber-400/70",
      )}
    >
      <div className="flex items-start gap-3 p-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <PackageOpen className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="font-semibold">{pkg.name}</h3>
            {pkg.source === "admin" ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                <Gift className="size-3" aria-hidden />
                From support
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                <CheckCircle2 className="size-3" aria-hidden />
                Paid
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {pkg.source === "admin" ? "Added" : "Bought"} {mounted ? longDate(pkg.boughtAt) : "…"}
          </p>
        </div>
      </div>

      {/* What's left of the package, as one bar. */}
      <div className="px-4">
        <div className="flex items-baseline justify-between gap-2 text-sm">
          <span>
            <strong className="tabular-nums">{pkg.left}</strong> of {pkg.total}{" "}
            left
          </span>
        </div>
        <div
          className="mt-1.5 h-2 overflow-hidden rounded-full bg-primary/15"
          role="progressbar"
          aria-label={`${pkg.name}: ${pkg.left} of ${pkg.total} left`}
          aria-valuenow={leftPct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${leftPct}%` }}
          />
        </div>
      </div>

      <ul className="mt-3 divide-y border-y">
        {items.map((c) => (
          <li
            key={`${c.difficulty}-${c.durationMin}`}
            className="flex items-center gap-3 px-4 py-2"
          >
            {/* Count under the label, so the row fits the narrow bought column. */}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 whitespace-nowrap">
                <LevelTag level={c.difficulty} />
                <span className="text-sm">{c.durationMin} min</span>
              </div>
              <p
                className={cn(
                  "mt-0.5 text-xs tabular-nums",
                  c.left === 0 && "text-muted-foreground",
                )}
              >
                {c.left === 0 ? (
                  <>All {c.total} used</>
                ) : (
                  <>
                    <strong>{c.left}</strong> of {c.total} left
                  </>
                )}
              </p>
            </div>
            {c.left > 0 && (
              <Link
                href={`/mock-interviews/ai/new?level=${c.difficulty}&length=${c.durationMin}`}
                aria-label={`Book ${typeLabel(c)} with a credit`}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "min-h-11 shrink-0 px-3 sm:min-h-8",
                )}
              >
                Book
              </Link>
            )}
          </li>
        ))}
      </ul>

      <div
        className={cn(
          "mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2.5 text-xs",
          soon
            ? "bg-amber-50 text-amber-900"
            : "bg-muted/40 text-muted-foreground",
        )}
      >
        <span className="flex items-center gap-1.5">
          {soon ? (
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
          ) : (
            <CalendarClock className="size-3.5 shrink-0" aria-hidden />
          )}
          {soon ? (
            <span>
              <strong className="font-semibold">
                Expires in {daysLeft} {daysLeft === 1 ? "day" : "days"}
              </strong>{" "}
              ({longDate(pkg.expiresAt)})
            </span>
          ) : (
            <>Use by {mounted ? longDate(pkg.expiresAt) : "…"}</>
          )}
        </span>
        {pkg.invoiceNumber && (
          <Link
            href="/orders"
            className="inline-flex min-h-11 items-center gap-1 font-medium hover:underline sm:min-h-0"
          >
            <Receipt className="size-3.5" aria-hidden />
            Invoice {pkg.invoiceNumber}
          </Link>
        )}
      </div>
    </li>
  );
}

/** Confirm what's being bought, then pay (P4, P5, P15, P26). */
function BuyDialog({
  pkg: openPkg,
  mounted,
  onClose,
}: {
  pkg: ShopPackage | null;
  mounted: boolean;
  onClose: () => void;
}) {
  // Keep showing the last package while the dialog fades out, so its text
  // doesn't flash to "0 AI mock interviews" on close.
  const [last, setLast] = useState<ShopPackage | null>(openPkg);
  useEffect(() => {
    if (openPkg) setLast(openPkg);
  }, [openPkg]);
  const pkg = openPkg ?? last;
  const router = useRouter();
  const [paying, setPaying] = useState(false);
  // Billing details are needed before any payment (invoices spec I4): asked once, then checkout carries on.
  const [askBilling, setAskBilling] = useState(false);
  const [billingInitial, setBillingInitial] = useState<BillingDetails>(EMPTY_BILLING);
  const items = pkg ? sortItems(pkg.items) : [];
  // "Have a code?" (coupons spec C16): on top of the package discount (C5).
  const coupon = useCouponCode(openPkg ? { target: "packages", packageId: openPkg.id } : null);
  const payPaise = pkg ? (coupon.ok ? coupon.ok.finalPaise : pkg.price) : 0;

  async function pay() {
    if (!pkg) return;
    setPaying(true);
    try {
      const r = await startPackageCheckoutAction(pkg.id, coupon.ok ? coupon.code : undefined);
      if (!r.ok) {
        // The code was refused at the last moment (e.g. its last use was just taken).
        if (r.couponError) {
          coupon.fail(r.error);
          return;
        }
        if (r.needsBilling) {
          setBillingInitial((await getMyBillingAction().catch(() => null)) ?? EMPTY_BILLING);
          setAskBilling(true);
          return;
        }
        toast.error("Couldn't start the payment", r.error);
        return;
      }
      const c = r.checkout;
      const outcome = await openRazorpay({
        key: c.keyId,
        orderId: c.gatewayOrderId,
        amount: c.amount,
        currency: c.currency,
        name: c.merchantName,
        description: c.description,
        prefill: c.prefill,
        onFailedAttempt: (reason) => void closeCheckoutAction({ orderId: c.orderId, outcome: "failed", reason }),
      });
      if (outcome.kind !== "success") {
        void closeCheckoutAction({ orderId: c.orderId, outcome: outcome.kind === "load-error" ? "failed" : "cancelled", ...(outcome.kind === "load-error" ? { reason: "The payment window didn't load" } : {}) });
        toast.info(outcome.kind === "load-error" ? "The payment window didn't open" : "Payment not made", "Nothing was charged. You can try again whenever you like.");
        return;
      }
      const res = await verifyCheckoutAction({
        orderId: c.orderId,
        razorpayOrderId: outcome.orderId,
        razorpayPaymentId: outcome.paymentId,
        razorpaySignature: outcome.signature,
      });
      if (!res.ok) {
        toast.error("Payment not confirmed yet", res.error);
        return;
      }
      coupon.remove();
      toast.success("Package bought", "Your credits are ready, and your invoice is on its way by email.");
      onClose();
      router.replace("/mock-interviews/packages");
      router.refresh();
    } catch {
      toast.error("Something went wrong", "Check your connection and try again.");
    } finally {
      setPaying(false);
    }
  }
  const n = interviewCount(items);
  const until =
    pkg && mounted
      ? longDate(
          new Date(Date.now() + pkg.validityDays * 86_400_000).toISOString(),
        )
      : "";
  const save = pkg
    ? savingPercent({ actual: pkg.actual, package: pkg.price })
    : 0;
  return (
    <>
    <Dialog open={openPkg !== null} onOpenChange={(o) => !o && !paying && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Bot className="size-4 text-primary" aria-hidden />
            {pkg?.name}
          </DialogTitle>
          <DialogDescription>
            {n} AI mock {n === 1 ? "interview" : "interviews"}, to use by{" "}
            {until || "…"}.
          </DialogDescription>
        </DialogHeader>
        {pkg && (
          <div className="space-y-3 text-sm">
            <ul className="divide-y rounded-xl border">
              {items.map((it) => (
                <li
                  key={`${it.difficulty}-${it.durationMin}`}
                  className="flex items-center justify-between gap-3 px-3 py-2"
                >
                  <span>{typeLabel(it)}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {it.count} {it.count === 1 ? "credit" : "credits"}
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex items-baseline justify-between gap-2 rounded-xl bg-muted/50 px-3 py-2.5">
              <span className="text-muted-foreground">You pay</span>
              <span className="flex items-baseline gap-2">
                {(pkg.actual > pkg.price || coupon.ok) && (
                  <s className="text-xs text-muted-foreground tabular-nums">
                    {rupees(coupon.ok ? pkg.price : pkg.actual)}
                  </s>
                )}
                <span className="text-xl font-semibold tabular-nums">
                  {rupees(payPaise)}
                </span>
              </span>
            </div>
            <CodeBox coupon={coupon} offLabel={coupon.ok ? `−${rupees(coupon.ok.discountPaise)}` : undefined} />
            {save > 0 && (
              <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="size-3.5" aria-hidden />
                Save {save}% on the full price
              </p>
            )}
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              <li className="flex gap-2">
                <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                Each credit is for that exact level and length.
              </li>
              <li className="flex gap-2">
                <AlertTriangle
                  className="mt-0.5 size-3.5 shrink-0"
                  aria-hidden
                />
                <span>
                  No refunds, including credits you don&apos;t use.{" "}
                  <a
                    href="/refunds"
                    target="_blank"
                    rel="noopener"
                    className="underline underline-offset-2 hover:text-foreground"
                  >
                    Refund policy
                  </a>
                </span>
              </li>
            </ul>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={paying}>
            Cancel
          </Button>
          <CtaGlow className="w-full sm:w-auto">
            <button
              type="button"
              className={cn(ctaClass({ size: "md" }), "w-full sm:w-auto")}
              onClick={pay}
              disabled={paying}
            >
              {paying && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />}
              Pay {pkg ? rupees(payPaise) : ""}
            </button>
          </CtaGlow>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <BillingDetailsDialog
      open={askBilling}
      onOpenChange={setAskBilling}
      initial={billingInitial}
      reason="checkout"
      submitLabel="Save and continue to pay"
      onSave={async (d) => {
        const r = await saveMyBillingAction(d);
        if (!r.ok) return r.error;
        setAskBilling(false);
        void pay();
        return null;
      }}
    />
    </>
  );
}

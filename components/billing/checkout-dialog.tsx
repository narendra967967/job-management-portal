"use client";

// Checkout summary for one plan + period: what the user pays (with GST per
// admin Billing), when the new term starts and ends, and any credit from the
// current plan. With a payment gateway on, "Pay" runs the checkout; with none
// on, "Request this plan" opens a prefilled support ticket instead.
//
// "Pay": the server creates the order (it alone decides the amount), the
// Razorpay window takes the payment, and the server verifies the signature and
// the amount before the plan changes. Our dialog steps aside while Razorpay's
// window is open, then shows the result.

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, CircleAlert, Loader2, Lock, MapPin, Send } from "lucide-react";
import { BillingDetailsDialog } from "@/components/billing/billing-details-form";
import { EMPTY_BILLING, billingPlace, isBillingComplete, type BillingDetails } from "@/lib/invoices/billing-details";
import { getMyBillingAction, saveMyBillingAction } from "@/actions/billing-details";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useContactSupport } from "@/components/support/contact-support";
import {
  PERIOD_LABELS,
  formatPaise,
  quote,
  type BillingPeriod,
  type CurrentPlanInfo,
  type OfferPlan,
  type TaxSettings,
} from "@/lib/billing-model";
import { closeCheckoutAction, startCheckoutAction, verifyCheckoutAction } from "@/actions/payments";
import { openRazorpay } from "@/lib/razorpay-checkout";
import { CodeBox, useCouponCode } from "@/components/coupons/code-box";
import { applyDiscount, shownPrice } from "@/lib/coupons/model";

type Status = "idle" | "starting" | "external" | "verifying" | "paid" | "cancelled" | "failed" | "error";

const dateFmt = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

export function CheckoutDialog({
  open,
  onOpenChange,
  plan,
  period,
  current,
  tax,
  online,
  onPaid,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: OfferPlan | null;
  period: BillingPeriod;
  current: CurrentPlanInfo;
  tax: TaxSettings;
  /** A payment gateway is on and Billing is complete. */
  online: boolean;
  onPaid: () => void;
}) {
  const { open: openSupport } = useContactSupport();
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");
  const [paidUntil, setPaidUntil] = useState<string | null>(null);
  // The server can switch this off (gateway turned off meanwhile).
  const [canPayOnline, setCanPayOnline] = useState(online);
  // Billing details are required before any payment (invoices spec I4); the
  // server checks again when the order starts.
  const [billing, setBilling] = useState<BillingDetails | null>(null);
  const [askBilling, setAskBilling] = useState(false);
  const billingDone = isBillingComplete(billing);
  useEffect(() => {
    if (open) getMyBillingAction().then(setBilling).catch(() => setBilling(null));
  }, [open]);

  // Fresh state each time the dialog opens for a plan.
  useEffect(() => {
    if (open) {
      setStatus("idle");
      setMessage("");
      setPaidUntil(null);
      setCanPayOnline(online);
    }
  }, [open, plan?.id, period, online]);

  // Computed on open (client only), so dates use the viewer's clock.
  const q = useMemo(
    () => (open && plan ? quote({ plan, period, current, tax }) : null),
    [open, plan, period, current, tax],
  );
  // "Have a code?" (coupons spec C16): the code comes off the shown price, GST on what's left (C8).
  const coupon = useCouponCode(q && plan ? { target: "plans", pricePaise: shownPrice(q), planId: plan.id, billing: period, paymentType: q.kind } : null);
  const t = q ? (coupon.ok ? applyDiscount(q, coupon.ok.discountPaise) : q) : null;
  if (!plan) return null;

  const title = q?.kind === "renew" ? `Renew ${plan.name}` : q?.kind === "upgrade" ? `Upgrade to ${plan.name}` : `Get ${plan.name}`;

  async function pay() {
    if (!plan) return;
    // Build step 1: codes are sample only, so the server would charge the full price.
    if (coupon.ok) {
      setMessage("Discount codes start working soon. Remove the code to pay the full price for now.");
      setStatus("error");
      return;
    }
    setStatus("starting");
    setMessage("");
    const start = await startCheckoutAction({ planId: plan.id, period });
    if (!start.ok) {
      // Billing details missing or incomplete: ask for them, then the user pays.
      if (start.needsBilling) {
        setStatus("idle");
        setAskBilling(true);
        return;
      }
      // Online payment went off meanwhile: show the request flow instead.
      if (start.fallback) {
        setCanPayOnline(false);
        setStatus("idle");
      } else {
        setMessage(start.error);
        setStatus("error");
      }
      return;
    }
    const c = start.checkout;
    let failedReason: string | null = null;
    setStatus("external");
    const outcome = await openRazorpay({
      key: c.keyId,
      orderId: c.gatewayOrderId,
      amount: c.amount,
      currency: c.currency,
      name: c.merchantName,
      description: `${c.planName} plan, billed ${PERIOD_LABELS[c.period].toLowerCase()}`,
      prefill: c.prefill,
      // Razorpay lets the user retry in the same window; remember the reason.
      onFailedAttempt: (reason) => {
        failedReason = reason;
        void closeCheckoutAction({ orderId: c.orderId, outcome: "failed", reason });
      },
    });

    if (outcome.kind === "load-error") {
      void closeCheckoutAction({ orderId: c.orderId, outcome: "failed", reason: "The payment window didn't load" });
      setMessage("The payment window didn't load. Check your connection and try again.");
      setStatus("error");
      return;
    }
    if (outcome.kind === "dismissed") {
      void closeCheckoutAction({ orderId: c.orderId, outcome: "cancelled" });
      setStatus(failedReason ? "failed" : "cancelled");
      setMessage(failedReason ?? "");
      return;
    }

    setStatus("verifying");
    const res = await verifyCheckoutAction({
      orderId: c.orderId,
      razorpayOrderId: outcome.orderId,
      razorpayPaymentId: outcome.paymentId,
      razorpaySignature: outcome.signature,
    });
    if (res.ok) {
      setPaidUntil(res.expiresAt);
      setStatus("paid");
    } else {
      setMessage(res.error);
      setStatus("error");
    }
  }

  function request() {
    const verb = q?.kind === "renew" ? "renew" : "move to";
    openSupport({
      category: "billing",
      subject: `Plan request: ${plan!.name} (${PERIOD_LABELS[period].toLowerCase()})`,
      message: `<p>I'd like to ${verb} the ${plan!.name} plan, billed ${PERIOD_LABELS[period].toLowerCase()}. Please help me complete the payment.</p>`,
      source: "plan",
    });
    onOpenChange(false);
  }

  const busy = status === "starting" || status === "external" || status === "verifying";

  return (
    // Hidden (not closed) while Razorpay's own window is up, so it can take focus.
    <Dialog open={open && status !== "external"} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        {status === "paid" && q && paidUntil ? (
          <div className="py-4 text-center">
            <CheckCircle2 className="mx-auto size-12 text-status-applied-foreground" aria-hidden />
            <DialogTitle className="mt-3 text-lg">
              {q.kind === "renew" ? `${plan.name} is renewed` : `You’re on ${plan.name}`}
            </DialogTitle>
            <DialogDescription className="mt-1.5">
              Your plan is active until {dateFmt(paidUntil)}. We&rsquo;ve emailed you the invoice, and it&rsquo;s in Orders &amp; payments too.
            </DialogDescription>
            <Button className="mt-5 w-full" onClick={onPaid}>
              Done
            </Button>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription>
                {plan.name}, billed {PERIOD_LABELS[period].toLowerCase()}
              </DialogDescription>
            </DialogHeader>

            {q && (
              <div className="space-y-3 text-sm">
                <dl className="space-y-1.5 rounded-xl bg-muted/50 p-3">
                  <Row label="Starts">{q.kind === "renew" ? dateFmt(q.startsAt) : "Today"}</Row>
                  <Row label="Active until">{dateFmt(q.expiresAt)}</Row>
                  {q.creditDays > 0 && (
                    <p className="pt-1 text-xs text-status-applied-foreground">
                      Includes {q.creditDays} extra {q.creditDays === 1 ? "day" : "days"} for the unused part of your{" "}
                      {current.name} plan.
                    </p>
                  )}
                  {q.kind === "renew" && (
                    <p className="pt-1 text-xs text-muted-foreground">
                      The new term starts when your current one ends, so you don&rsquo;t lose any days.
                    </p>
                  )}
                </dl>

                <dl className="space-y-1.5 px-1">
                  <Row label="Price">{formatPaise(shownPrice(q), q.currency)}</Row>
                  {coupon.ok && (
                    <Row label={`Discount (${coupon.code})`}>
                      <span className="text-emerald-700">−{formatPaise(coupon.ok.discountPaise, q.currency)}</span>
                    </Row>
                  )}
                  {!q.pricesIncludeTax && q.taxRate > 0 && <Row label={`GST (${q.taxRate}%)`}>{formatPaise(t!.tax, q.currency)}</Row>}
                  <div className="flex items-baseline justify-between border-t pt-2 font-semibold">
                    <dt>Total</dt>
                    <dd>{formatPaise(t!.total, q.currency)}</dd>
                  </div>
                  {q.pricesIncludeTax && q.taxRate > 0 && (
                    <p className="text-right text-[11px] text-muted-foreground">
                      Includes {formatPaise(t!.tax, q.currency)} GST
                    </p>
                  )}
                </dl>
                {canPayOnline && <CodeBox coupon={coupon} offLabel={coupon.ok ? `−${formatPaise(coupon.ok.discountPaise, q.currency)}` : undefined} className="px-1" />}

                {status === "cancelled" && (
                  <p role="status" className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
                    Payment cancelled. You haven&rsquo;t been charged.
                  </p>
                )}
                {status === "failed" && (
                  <p role="alert" className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    <CircleAlert className="mt-px size-4 shrink-0" aria-hidden />
                    <span>
                      The payment didn&rsquo;t go through{message ? ` (${message.replace(/.$/, "")})` : ""}. You
                      haven&rsquo;t been charged. Try again, or pick another payment method in the payment window.
                    </span>
                  </p>
                )}
                {status === "error" && message && (
                  <p role="alert" className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    <CircleAlert className="mt-px size-4 shrink-0" aria-hidden />
                    {message}
                  </p>
                )}

                {canPayOnline ? (
                  <>
                    <div className="flex items-center gap-2 rounded-xl border px-3 py-2 text-xs">
                      <MapPin className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      {billingDone ? (
                        <span className="min-w-0 flex-1 truncate">
                          <span className="text-muted-foreground">Billed to </span>
                          <span className="font-medium">{billing.businessName || billing.fullName}</span>
                          <span className="text-muted-foreground">, {billingPlace(billing)}</span>
                        </span>
                      ) : (
                        <span className="flex-1 text-muted-foreground">Billing details needed before you pay</span>
                      )}
                      <button
                        type="button"
                        onClick={() => setAskBilling(true)}
                        disabled={busy}
                        className="inline-flex min-h-11 shrink-0 items-center font-medium text-primary underline-offset-4 hover:underline sm:min-h-0"
                      >
                        {billingDone ? "Change" : "Add"}
                      </button>
                    </div>
                    <Button variant="action" className="w-full" onClick={() => (billingDone ? pay() : setAskBilling(true))} disabled={busy}>
                      {busy ? (
                        <>
                          <Loader2 className="size-4 animate-spin" aria-hidden />
                          {status === "verifying" ? "Confirming your payment…" : "Opening secure payment…"}
                        </>
                      ) : (
                        <>
                          <Lock className="size-4" aria-hidden />
                          {status === "idle" ? "Pay" : "Try again"} {formatPaise(t!.total, q.currency)}
                        </>
                      )}
                    </Button>
                    <p className="text-center text-[11px] text-muted-foreground">
                      Payments are handled securely by Razorpay. We never see your card or UPI details.
                    </p>
                    <p className="text-center text-[11px] text-muted-foreground">
                      Plans don&rsquo;t renew automatically and can&rsquo;t be refunded once they start.{" "}
                      <a href="/refunds" target="_blank" rel="noopener" className="underline underline-offset-2 hover:text-foreground">
                        Refund policy
                      </a>
                    </p>
                  </>
                ) : (
                  <>
                    <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                      Online payment isn&rsquo;t available right now. Send us a request and our team will help you
                      complete the payment.
                    </p>
                    <Button variant="action" className="w-full" onClick={request}>
                      <Send className="size-4" aria-hidden /> Request this plan
                    </Button>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </DialogContent>
      <BillingDetailsDialog
        open={askBilling}
        onOpenChange={setAskBilling}
        initial={billing ?? EMPTY_BILLING}
        reason={billing ? "edit" : "checkout"}
        submitLabel={billingDone ? "Save details" : "Save and continue to pay"}
        onSave={async (d) => {
          const r = await saveMyBillingAction(d);
          if (!r.ok) return r.error;
          const wasDone = billingDone;
          setBilling(r.details);
          setAskBilling(false);
          if (!wasDone) void pay();
          return null;
        }}
      />
    </Dialog>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}

"use client";

// Shared pieces of admin Sales → Referrals (docs/referrals/spec.md F27–F31):
// the partner modal, Record payout and Reverse commission dialogs, and the
// sales and codes tables used on the main page and on a partner's page.

import { referralTermsNote, type AdminCodeLimits } from "@/lib/coupons/model";
import { useState } from "react";
import Link from "next/link";
import { CircleAlert, Copy, Download, Eye, ImageUp, Loader2, Pause, Pencil, Play, Square, Undo2 } from "lucide-react";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/admin/ui/dialog";
import { DropdownMenuItem } from "@/components/admin/ui/dropdown-menu";
import { Input } from "@/components/admin/ui/input";
import { BulkBar, RowActions, RowCheckbox, SelectAllCheckbox, TableBox, TablePagination, tableSelectCls, usePagination, useRowSelection, ymd } from "@/components/admin/ui/data-table";
import { toast } from "@/components/admin/ui/toast";
import { ImageDrop } from "@/components/admin/ui/image-drop";
import { SearchSelect } from "@/components/ui/search-select";
import { csvRupees, downloadCsv } from "@/lib/csv";
import { FieldBox, digits, money as moneyInput, toPaise } from "@/components/admin/coupons/coupon-modal";
import { money } from "@/components/admin/ui/chart-blocks";
import {
  COMMISSION_STATUS_LABELS,
  earns,
  PAYOUT_METHOD_LABELS,
  PROOF_MAX_BYTES,
  PROOF_MAX_LABEL,
  REFERRAL_LIMITS,
  TARGETS,
  TARGET_LABELS,
  PARTNER_TYPES,
  PARTNER_TYPE_LABELS,
  partnerErrors,
  termsLabel,
  type CommissionStatus,
  type Partner,
  type PartnerField,
  type Payout,
  type PayoutMethod,
  type ReferralCode,
  type Sale,
} from "@/lib/referrals/model";
import { useMounted } from "@/lib/use-mounted";
import { cn, formatDateTime } from "@/lib/utils";

const longDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

export const COMMISSION_BADGE: Record<CommissionStatus, "warning" | "neutral" | "success" | "danger"> = { pending: "warning", available: "neutral", paid: "success", reversed: "danger", test: "neutral" };

/* ---------------- partner modal ---------------- */

export type PartnerDraft = Pick<Partner, "type" | "typeOther" | "name" | "email" | "phone" | "links" | "note" | "holdDays"> & { id: string | null };

export function PartnerModal({
  open,
  partner,
  defaultHoldDays,
  existingEmails,
  onClose,
  onSave,
}: {
  open: boolean;
  partner: Partner | null;
  defaultHoldDays: number;
  existingEmails: string[];
  onClose: () => void;
  onSave: (d: PartnerDraft) => Promise<string | null>;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        {open && <PartnerBody key={partner?.id ?? "new"} partner={partner} defaultHoldDays={defaultHoldDays} existingEmails={existingEmails} onClose={onClose} onSave={onSave} />}
      </DialogContent>
    </Dialog>
  );
}

function PartnerBody({
  partner,
  defaultHoldDays,
  existingEmails,
  onClose,
  onSave,
}: {
  partner: Partner | null;
  defaultHoldDays: number;
  existingEmails: string[];
  onClose: () => void;
  onSave: (d: PartnerDraft) => Promise<string | null>;
}) {
  const [name, setName] = useState(partner?.name ?? "");
  const [type, setType] = useState<Partner["type"]>(partner?.type ?? "");
  const [typeOther, setTypeOther] = useState(partner?.typeOther ?? "");
  const [email, setEmail] = useState(partner?.email ?? "");
  const [phone, setPhone] = useState(partner?.phone ?? "");
  const [links, setLinks] = useState((partner?.links ?? []).join("\n"));
  const [note, setNote] = useState(partner?.note ?? "");
  const [hold, setHold] = useState(String(partner?.holdDays ?? defaultHoldDays));
  const [tried, setTried] = useState(false);
  const [touched, setTouched] = useState<Set<PartnerField>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState("");
  const draft: PartnerDraft = {
    id: partner?.id ?? null,
    name: name.trim(),
    type,
    typeOther: type === "other" ? typeOther.trim() : "",
    email: email.trim().toLowerCase(),
    phone: phone.trim(),
    links: links.split(/\s+/).map((l) => l.trim()).filter(Boolean),
    note: note.trim(),
    holdDays: hold === "" ? -1 : Number(hold),
  };
  const errors = partnerErrors(draft, { existingEmails });
  const touch = (f: PartnerField) => setTouched((cur) => (cur.has(f) ? cur : new Set(cur).add(f)));
  const err = (f: PartnerField) => ((tried || touched.has(f)) && errors[f]) || undefined;
  const ip = (f: PartnerField) => ({ id: `cf-${f}`, "aria-invalid": err(f) ? true : undefined, "aria-describedby": `cf-${f}-msg` });

  const save = async () => {
    setTried(true);
    setServerError("");
    const first = (["name", "email", "type", "typeOther", "phone", "holdDays", "links", "note"] as PartnerField[]).find((f) => errors[f]);
    if (first) {
      document.getElementById(`cf-${first}`)?.focus();
      return;
    }
    setSaving(true);
    const problem = await onSave(draft).catch(() => "Couldn't save. Try again.");
    setSaving(false);
    if (problem) setServerError(problem);
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{partner ? `Edit ${partner.name}` : "New partner"}</DialogTitle>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <FieldBox field="name" label="Name" error={err("name")} onTouch={touch}>
          <Input {...ip("name")} value={name} onChange={(e) => setName(e.target.value)} maxLength={REFERRAL_LIMITS.nameMax} />
        </FieldBox>
        <FieldBox field="email" label="Email" hint="Their sign-in, and where statements go." error={err("email")} onTouch={touch}>
          <Input {...ip("email")} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </FieldBox>
        <FieldBox field="type" label="What they do" error={err("type")} onTouch={touch} className={type === "other" ? undefined : "sm:col-span-2"}>
          <select {...ip("type")} value={type} onChange={(e) => setType(e.target.value as Partner["type"])} className={cn(tableSelectCls, "h-9 w-full aria-invalid:border-destructive")}>
            <option value="" disabled>
              Pick one
            </option>
            {PARTNER_TYPES.map((t) => (
              <option key={t} value={t}>
                {PARTNER_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </FieldBox>
        {type === "other" && (
          <FieldBox field="typeOther" label="Please specify" hint="Shown on their profile." error={err("typeOther")} onTouch={touch}>
            <Input {...ip("typeOther")} value={typeOther} onChange={(e) => setTypeOther(e.target.value)} maxLength={REFERRAL_LIMITS.typeOtherMax} placeholder="e.g. Podcast host" />
          </FieldBox>
        )}
        <FieldBox field="phone" label="Mobile (optional)" error={err("phone")} onTouch={touch}>
          <Input {...ip("phone")} inputMode="numeric" value={phone} onChange={(e) => setPhone(digits(e.target.value).slice(0, 10))} placeholder="10 digits" />
        </FieldBox>
        <FieldBox field="holdDays" label="Hold before commission is available, days" hint={`Applies to commission earned from now on. 0 to ${REFERRAL_LIMITS.holdMax}.`} error={err("holdDays")} onTouch={touch}>
          <Input {...ip("holdDays")} inputMode="numeric" value={hold} onChange={(e) => setHold(digits(e.target.value).slice(0, 2))} />
        </FieldBox>
        <FieldBox field="links" label="Where they promote (optional)" hint="One link per line, starting with https://" error={err("links")} onTouch={touch} className="sm:col-span-2">
          <textarea {...ip("links")} rows={2} value={links} onChange={(e) => setLinks(e.target.value)} spellCheck={false} className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm" placeholder="https://instagram.com/…" />
        </FieldBox>
        <FieldBox field="note" label="Note (only admins see it)" error={err("note")} onTouch={touch} className="sm:col-span-2">
          <Input {...ip("note")} value={note} onChange={(e) => setNote(e.target.value)} maxLength={REFERRAL_LIMITS.noteMax} placeholder="e.g. Career coach, deal agreed on call" />
        </FieldBox>
      </div>
      <DialogFooter className="items-center">
        {serverError && (
          <p role="alert" className="mr-auto text-xs text-destructive">
            {serverError}
          </p>
        )}
        <Button variant="outline" className="h-11 sm:h-9" onClick={onClose}>
          Cancel
        </Button>
        <Button className="h-11 sm:h-9" onClick={() => void save()} disabled={saving}>
          {saving && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
          {partner ? "Save changes" : "Add partner"}
        </Button>
      </DialogFooter>
    </>
  );
}

/* ---------------- record payout ---------------- */

export type PayoutDraft = { partnerId: string; amountPaise: number; paidOn: string; method: PayoutMethod; reference: string; note: string; proof: File | null };
type PayoutPartner = Pick<Partner, "id" | "name" | "email">;
type PayoutBalance = { availablePaise: number; pendingPaise: number };

export function PayoutDialog({
  open,
  partners,
  defaultPartnerId,
  balanceOf,
  onClose,
  onSave,
}: {
  open: boolean;
  /** Every partner, not just those with money available: an empty list would look broken. */
  partners: PayoutPartner[];
  defaultPartnerId?: string;
  balanceOf: (partnerId: string) => PayoutBalance;
  onClose: () => void;
  onSave: (d: PayoutDraft) => Promise<string | null>;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {open && <PayoutBody partners={partners} defaultPartnerId={defaultPartnerId} balanceOf={balanceOf} onClose={onClose} onSave={onSave} />}
      </DialogContent>
    </Dialog>
  );
}

function PayoutBody({
  partners,
  defaultPartnerId,
  balanceOf,
  onClose,
  onSave,
}: {
  partners: PayoutPartner[];
  defaultPartnerId?: string;
  balanceOf: (partnerId: string) => PayoutBalance;
  onClose: () => void;
  onSave: (d: PayoutDraft) => Promise<string | null>;
}) {
  const [partnerId, setPartnerId] = useState(defaultPartnerId ?? "");
  const [amount, setAmount] = useState("");
  const [paidOn, setPaidOn] = useState(ymd(new Date()));
  const [method, setMethod] = useState<PayoutMethod>("bank");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState("");
  // Those who can be paid come first, then by name.
  const options = partners
    .map((p) => ({ p, available: balanceOf(p.id).availablePaise }))
    .sort((a, b) => Number(b.available > 0) - Number(a.available > 0) || a.p.name.localeCompare(b.p.name))
    .map(({ p, available }) => ({ value: p.id, label: p.name, hint: `${money(available)} available · ${p.email}` }));
  const balance = partnerId ? balanceOf(partnerId) : null;
  const available = balance?.availablePaise ?? 0;
  const paise = toPaise(amount) ?? 0;
  const errors: Record<string, string> = {};
  if (!partnerId) errors.partner = "Pick a partner.";
  if (partnerId && available <= 0) errors.partner = "They have nothing available to be paid yet.";
  else if (!(paise >= 100)) errors.amount = "Enter at least ₹1.";
  else if (paise > available) errors.amount = `More than they have available (${money(available)}).`;
  if (!paidOn) errors.paidOn = "Pick the date you paid.";
  else if (paidOn > ymd(new Date())) errors.paidOn = "Can't be in the future.";
  if (reference.trim().length < 4) errors.reference = "Enter the UTR or transaction reference, so the payment can be traced.";
  const show = (k: string) => (tried ? errors[k] : undefined);

  const save = async () => {
    setTried(true);
    setServerError("");
    if (Object.keys(errors).length) return;
    setSaving(true);
    const problem = await onSave({ partnerId, amountPaise: paise, paidOn: new Date(`${paidOn}T12:00:00`).toISOString(), method, reference: reference.trim(), note: note.trim(), proof }).catch(() => "Couldn't save. Try again.");
    setSaving(false);
    if (problem) setServerError(problem);
  };
  const Err = ({ k }: { k: string }) =>
    show(k) ? (
      <p role="alert" className="flex items-start gap-1 text-[11px] text-destructive">
        <CircleAlert className="mt-px size-3 shrink-0" aria-hidden />
        {show(k)}
      </p>
    ) : null;

  return (
    <>
      <DialogHeader>
        <DialogTitle>Record payout</DialogTitle>
        <DialogDescription>Pay them first by bank transfer or UPI, then record it here.</DialogDescription>
      </DialogHeader>
      <div className="space-y-3">
        <div className="space-y-1.5">
          <label htmlFor="po-partner" className="text-xs text-muted-foreground">
            Partner
          </label>
          {partners.length === 1 && defaultPartnerId ? (
            <p id="po-partner" className="text-sm font-medium">
              {partners[0].name}
            </p>
          ) : (
            <SearchSelect id="po-partner" value={partnerId} onChange={setPartnerId} options={options} placeholder="Search by name" invalid={!!show("partner")} emptyText={partners.length ? "No partner with that name." : "No partners yet."} className="sm:h-9" />
          )}
          {balance && (
            <p className="text-[11px] text-muted-foreground">
              Available: {money(available)}
              {balance.pendingPaise > 0 && `, and ${money(balance.pendingPaise)} still pending`}
            </p>
          )}
          <Err k="partner" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="po-amount" className="text-xs text-muted-foreground">
              Amount, ₹
            </label>
            <div className="flex gap-2">
              <Input id="po-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(moneyInput(e.target.value))} aria-invalid={show("amount") ? true : undefined} />
              {available > 0 && (
                <Button type="button" variant="outline" className="h-9 shrink-0" onClick={() => setAmount(String(available / 100))}>
                  All
                </Button>
              )}
            </div>
            <Err k="amount" />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="po-date" className="text-xs text-muted-foreground">
              Paid on
            </label>
            <Input id="po-date" type="date" max={ymd(new Date())} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
            <Err k="paidOn" />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="po-method" className="text-xs text-muted-foreground">
              Method
            </label>
            <select id="po-method" className={cn(tableSelectCls, "h-9 w-full")} value={method} onChange={(e) => setMethod(e.target.value as PayoutMethod)}>
              {(Object.keys(PAYOUT_METHOD_LABELS) as PayoutMethod[]).map((m) => (
                <option key={m} value={m}>
                  {PAYOUT_METHOD_LABELS[m]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="po-ref" className="text-xs text-muted-foreground">
              Reference
            </label>
            <Input id="po-ref" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={REFERRAL_LIMITS.referenceMax} placeholder="UTR or UPI reference" aria-invalid={show("reference") ? true : undefined} />
            <Err k="reference" />
          </div>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="po-note" className="text-xs text-muted-foreground">
            Note (optional)
          </label>
          <Input id="po-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={REFERRAL_LIMITS.noteMax} placeholder="e.g. November commission" />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="po-proof" className="text-xs text-muted-foreground">
            Transfer proof (optional, only admins see it)
          </label>
          <ImageDrop id="po-proof" label="Add the transfer proof" file={proof} onFile={setProof} maxBytes={PROOF_MAX_BYTES} maxLabel={PROOF_MAX_LABEL} />
        </div>
        <p className="text-[11px] text-muted-foreground">They get an email that you&apos;ve paid them. Tax deducted at source (TDS) is handled outside the app.</p>
      </div>
      <DialogFooter className="items-center">
        {serverError && (
          <p role="alert" className="mr-auto text-xs text-destructive">
            {serverError}
          </p>
        )}
        <Button variant="outline" className="h-11 sm:h-9" onClick={onClose}>
          Cancel
        </Button>
        <Button className="h-11 sm:h-9" onClick={() => void save()} disabled={saving}>
          {saving && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
          Record payout
        </Button>
      </DialogFooter>
    </>
  );
}

/* ---------------- a payout's transfer proof ---------------- */

/** See the proof, or add / replace it, on a payout that's already recorded. */
function ProofDialog({ payout, partnerName, onClose, onSave }: { payout: Payout | null; partnerName: string; onClose: () => void; onSave: (payoutId: string, f: File) => Promise<string | null> }) {
  return (
    <Dialog open={payout !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">{payout && <ProofBody key={payout.id} payout={payout} partnerName={partnerName} onClose={onClose} onSave={onSave} />}</DialogContent>
    </Dialog>
  );
}

function ProofBody({ payout, partnerName, onClose, onSave }: { payout: Payout; partnerName: string; onClose: () => void; onSave: (payoutId: string, f: File) => Promise<string | null> }) {
  const [editing, setEditing] = useState(!payout.hasProof);
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const src = `/api/admin/payout-proof/${payout.id}`;
  const save = async () => {
    if (!file) return setProblem("Add the image first.");
    setProblem("");
    setSaving(true);
    const p = await onSave(payout.id, file).catch(() => "Couldn't save. Try again.");
    setSaving(false);
    if (p) setProblem(p);
    else onClose();
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>Transfer proof</DialogTitle>
        <DialogDescription>
          {money(payout.amountPaise)} to {partnerName}, {payout.reference}
        </DialogDescription>
      </DialogHeader>
      {editing ? (
        <ImageDrop id="proof-file" label="Add the transfer proof" file={file} onFile={setFile} maxBytes={PROOF_MAX_BYTES} maxLabel={PROOF_MAX_LABEL} />
      ) : (
        <a href={src} target="_blank" rel="noopener noreferrer" title="Open full size" className="block rounded-lg border bg-muted/40 p-1">
          {/* eslint-disable-next-line @next/next/no-img-element -- admins only, never cached */}
          <img src={src} alt={`Transfer proof, ${payout.reference}`} className="mx-auto max-h-[60dvh] w-auto rounded-md object-contain" />
        </a>
      )}
      <DialogFooter className="items-center">
        {problem && (
          <p role="alert" className="mr-auto text-xs text-destructive">
            {problem}
          </p>
        )}
        <Button variant="outline" className="h-11 sm:h-9" onClick={onClose}>
          {editing ? "Cancel" : "Close"}
        </Button>
        {editing ? (
          <Button className="h-11 sm:h-9" disabled={saving} onClick={() => void save()}>
            {saving && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
            Save proof
          </Button>
        ) : (
          <Button variant="outline" className="h-11 sm:h-9" onClick={() => setEditing(true)}>
            Replace
          </Button>
        )}
      </DialogFooter>
    </>
  );
}

/* ---------------- reverse a commission ---------------- */

export function ReverseDialog({ sale, onClose, onSave }: { sale: Sale | null; onClose: () => void; onSave: (saleId: string, reason: string) => Promise<string | null> }) {
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const short = reason.trim().length < REFERRAL_LIMITS.reasonMin;
  return (
    <Dialog
      open={sale !== null}
      onOpenChange={(o) => {
        if (!o) {
          onClose();
          setReason("");
          setTried(false);
        }
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reverse this commission?</DialogTitle>
          <DialogDescription>
            {sale ? `${money(sale.commissionPaise)} on ${sale.code}, ${sale.item}.` : ""} The sale stays on record; the partner sees it as reversed with your reason.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <label htmlFor="rev-reason" className="text-xs text-muted-foreground">
            Reason (the partner sees it)
          </label>
          <textarea id="rev-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={REFERRAL_LIMITS.noteMax} className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm" placeholder="e.g. Payment disputed by the buyer's bank" />
          {tried && short && (
            <p role="alert" className="text-[11px] text-destructive">
              At least {REFERRAL_LIMITS.reasonMin} characters.
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" className="h-11 sm:h-9" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            className="h-11 sm:h-9"
            disabled={saving}
            onClick={async () => {
              setTried(true);
              if (short || !sale) return;
              setSaving(true);
              const problem = await onSave(sale.id, reason.trim());
              setSaving(false);
              if (!problem) {
                setReason("");
                setTried(false);
              }
            }}
          >
            Reverse
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- tables (data table rule: select, bulk bar, ⋯ on every row, pagination) ---------------- */

export function AdminSalesTable({
  sales,
  partners,
  showPartner,
  onReverse,
  resetKey,
  fileName,
}: {
  sales: Sale[];
  partners: Pick<Partner, "id" | "name">[];
  showPartner: boolean;
  onReverse: (s: Sale) => void;
  resetKey: string;
  fileName: string;
}) {
  const mounted = useMounted();
  const paging = usePagination(sales, resetKey);
  const selection = useRowSelection(sales.map((s) => s.id));
  const nameOf = (id: string) => partners.find((p) => p.id === id)?.name ?? "";
  const exportSelected = () =>
    downloadCsv(
      fileName,
      ["Date", "Partner", "Buyer", "Buyer email", "Bought", "What", "Code", "Price (INR)", "Discount (INR)", "Paid (INR)", "Before GST (INR)", "Commission %", "Commission (INR)", "Status", "Reversed because"],
      sales
        .filter((s) => selection.isSelected(s.id))
        .map((s) => [s.at, nameOf(s.partnerId), s.buyerFull?.name ?? s.buyer, s.buyerFull?.email ?? "", s.item, TARGET_LABELS[s.target], s.code, csvRupees(s.priceBeforePaise), csvRupees(s.discountPaise), csvRupees(s.paidPaise), csvRupees(s.taxablePaise), s.commissionPercent, csvRupees(s.commissionPaise), COMMISSION_STATUS_LABELS[s.status], s.reversedReason ?? ""]),
    );
  return (
    <div className="space-y-3">
      <BulkBar selection={selection}>
        <Button variant="outline" size="sm" onClick={exportSelected}>
          <Download className="size-4" /> Export CSV
        </Button>
      </BulkBar>
      <TableBox minWidth={showPartner ? 1220 : 1080}>
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="w-10 px-3 py-2.5">
              <SelectAllCheckbox selection={selection} />
            </th>
            <th className="px-4 py-2.5 font-medium">When</th>
            {showPartner && <th className="px-4 py-2.5 font-medium">Partner</th>}
            <th className="px-4 py-2.5 font-medium">Buyer</th>
            <th className="px-4 py-2.5 font-medium">Bought</th>
            <th className="px-4 py-2.5 font-medium">Code</th>
            <th className="px-4 py-2.5 text-right font-medium">Paid</th>
            <th className="px-4 py-2.5 text-right font-medium">Before GST</th>
            <th className="px-4 py-2.5 text-right font-medium">Commission</th>
            <th className="px-4 py-2.5 font-medium">Status</th>
            <th className="px-4 py-2.5 text-right font-medium">Action</th>
          </tr>
        </thead>
        <tbody>
          {paging.paged.map((s) => (
            <tr key={s.id} className={cn("border-b border-border align-top last:border-0 hover:bg-muted/40", selection.isSelected(s.id) && "bg-primary/5")}>
              <td className="px-3 py-3">
                <RowCheckbox selection={selection} id={s.id} label={`${s.code}, ${s.item}`} />
              </td>
              <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">{mounted ? formatDateTime(s.at) : ""}</td>
              {showPartner && (
                <td className="px-4 py-2.5">
                  <Link href={`/jmp-admin/referrals/partners/${s.partnerId}`} className="hover:underline">
                    {nameOf(s.partnerId)}
                  </Link>
                </td>
              )}
              <td className="max-w-[12rem] px-4 py-2.5">
                <span className="block truncate">{s.buyerFull?.name ?? s.buyer}</span>
                {s.buyerFull && <span className="block truncate text-xs text-muted-foreground">{s.buyerFull.email}</span>}
              </td>
              <td className="px-4 py-2.5">
                {s.item}
                <span className="block text-xs text-muted-foreground">{TARGET_LABELS[s.target]}</span>
              </td>
              <td className="px-4 py-2.5 font-mono text-xs font-semibold">{s.code}</td>
              <td className="px-4 py-2.5 text-right tabular-nums">
                {money(s.paidPaise)}
                <span className="block text-xs text-muted-foreground">−{money(s.discountPaise)}</span>
              </td>
              <td className="px-4 py-2.5 text-right tabular-nums">{money(s.taxablePaise)}</td>
              <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                {money(s.commissionPaise)}
                <span className="block text-xs font-normal text-muted-foreground">{s.commissionPercent}%</span>
              </td>
              <td className="px-4 py-2.5 whitespace-nowrap">
                <Badge variant={COMMISSION_BADGE[s.status]}>{COMMISSION_STATUS_LABELS[s.status]}</Badge>
                {s.status === "pending" && mounted && <span className="block text-xs text-muted-foreground">from {longDate(s.availableOn)}</span>}
                {s.status === "reversed" && s.reversedReason && <span className="block max-w-[12rem] text-xs whitespace-normal text-muted-foreground">{s.reversedReason}</span>}
              </td>
              <td className="px-4 py-2 text-right">
                <RowActions label={`${s.code}, ${s.item}`}>
                  {showPartner && (
                    <DropdownMenuItem render={<Link href={`/jmp-admin/referrals/partners/${s.partnerId}`} />}>
                      <Eye /> Open partner
                    </DropdownMenuItem>
                  )}
                  {s.buyerFull && (
                    <DropdownMenuItem
                      onClick={() => {
                        void navigator.clipboard?.writeText(s.buyerFull!.email);
                        toast.success("Buyer's email copied");
                      }}
                    >
                      <Copy /> Copy buyer email
                    </DropdownMenuItem>
                  )}
                  {(s.status === "pending" || s.status === "available") && (
                    <DropdownMenuItem destructive onClick={() => onReverse(s)}>
                      <Undo2 /> Reverse commission
                    </DropdownMenuItem>
                  )}
                </RowActions>
              </td>
            </tr>
          ))}
          {sales.length === 0 && (
            <tr>
              <td colSpan={showPartner ? 11 : 10} className="px-4 py-10 text-center text-sm text-muted-foreground">
                No sales match these filters.
              </td>
            </tr>
          )}
        </tbody>
      </TableBox>
      <TablePagination paging={paging} />
    </div>
  );
}

export type CodeState = "active" | "scheduled" | "paused" | "ended";
export const CODE_STATE_LABELS: Record<CodeState, string> = { active: "Active", scheduled: "Scheduled", paused: "Paused", ended: "Ended" };
const CODE_STATE_BADGE: Record<CodeState, "success" | "warning" | "neutral"> = { active: "success", scheduled: "warning", paused: "neutral", ended: "neutral" };

export function codeState(c: ReferralCode, now = Date.now()): CodeState {
  if (c.endsAt && new Date(c.endsAt).getTime() <= now) return "ended";
  if (c.paused) return "paused";
  if (c.startsAt && new Date(c.startsAt).getTime() > now) return "scheduled";
  return "active";
}

export function CodesTable({
  codes,
  partners,
  sales,
  showPartner,
  onEdit,
  onPause,
  onPauseMany,
  onEnd,
  resetKey,
  fileName,
  limits,
}: {
  /** Settings' master values: a note under any target they cut down. */
  limits?: AdminCodeLimits;
  codes: ReferralCode[];
  partners: Pick<Partner, "id" | "name">[];
  sales: Sale[];
  showPartner: boolean;
  onEdit: (c: ReferralCode) => void;
  onPause: (c: ReferralCode) => void;
  onPauseMany: (ids: string[]) => void;
  onEnd: (c: ReferralCode) => void;
  resetKey: string;
  fileName: string;
}) {
  const mounted = useMounted();
  const paging = usePagination(codes, resetKey);
  const selection = useRowSelection(codes.map((c) => c.id));
  const nameOf = (id: string) => partners.find((p) => p.id === id)?.name ?? "";
  const stateOf = (c: ReferralCode) => (mounted ? codeState(c) : "active");
  const used = (c: ReferralCode) => sales.filter((s) => s.codeId === c.id && earns(s)).length;
  return (
    <div className="space-y-3">
      <BulkBar selection={selection}>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            downloadCsv(
              fileName,
              ["Code", "Partner", ...TARGETS.map((t) => TARGET_LABELS[t]), "Sales", "Limit", "Status", "Ends", "Note"],
              codes.filter((c) => selection.isSelected(c.id)).map((c) => [c.code, nameOf(c.partnerId), ...TARGETS.map((t) => termsLabel(c.terms[t])), used(c), c.totalLimit ?? "", CODE_STATE_LABELS[stateOf(c)], c.endsAt ?? "", c.note]),
            )
          }
        >
          <Download className="size-4" /> Export CSV
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            onPauseMany([...selection.selected]);
            selection.clear();
          }}
        >
          <Pause className="size-4" /> Pause
        </Button>
      </BulkBar>
      <TableBox minWidth={showPartner ? 1120 : 980}>
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="w-10 px-3 py-2.5">
              <SelectAllCheckbox selection={selection} />
            </th>
            <th className="px-4 py-2.5 font-medium">Code</th>
            {showPartner && <th className="px-4 py-2.5 font-medium">Partner</th>}
            {TARGETS.map((t) => (
              <th key={t} className="px-4 py-2.5 font-medium">
                {TARGET_LABELS[t]}
              </th>
            ))}
            <th className="px-4 py-2.5 text-right font-medium">Sales</th>
            <th className="px-4 py-2.5 font-medium">Status</th>
            <th className="px-4 py-2.5 text-right font-medium">Action</th>
          </tr>
        </thead>
        <tbody>
          {paging.paged.map((c) => {
            const st = stateOf(c);
            return (
              <tr key={c.id} className={cn("border-b border-border align-top last:border-0 hover:bg-muted/40", selection.isSelected(c.id) && "bg-primary/5")}>
                <td className="px-3 py-3">
                  <RowCheckbox selection={selection} id={c.id} label={c.code} />
                </td>
                <td className="px-4 py-2.5">
                  <button type="button" onClick={() => onEdit(c)} className="font-mono text-sm font-semibold hover:underline">
                    {c.code}
                  </button>
                  {c.note && <span className="block max-w-[12rem] truncate text-xs text-muted-foreground">{c.note}</span>}
                </td>
                {showPartner && (
                  <td className="px-4 py-2.5">
                    <Link href={`/jmp-admin/referrals/partners/${c.partnerId}`} className="hover:underline">
                      {nameOf(c.partnerId)}
                    </Link>
                  </td>
                )}
                {TARGETS.map((t) => (
                  <td key={t} className={cn("max-w-[11rem] px-4 py-2.5 text-xs", !c.terms[t].on && "text-muted-foreground")}>
                    {termsLabel(c.terms[t])}
                    {limits && referralTermsNote(c.terms[t], limits) && <span className="block text-amber-700">{referralTermsNote(c.terms[t], limits)}</span>}
                  </td>
                ))}
                <td className="px-4 py-2.5 text-right tabular-nums">
                  {used(c)}
                  {c.totalLimit !== null && <span className="text-muted-foreground"> / {c.totalLimit}</span>}
                </td>
                <td className="px-4 py-2.5 whitespace-nowrap">
                  <Badge variant={CODE_STATE_BADGE[st]}>{CODE_STATE_LABELS[st]}</Badge>
                  {c.endsAt && mounted && st !== "ended" && <span className="block text-xs text-muted-foreground">Ends {longDate(c.endsAt)}</span>}
                </td>
                <td className="px-4 py-2 text-right">
                  <RowActions label={c.code}>
                    <DropdownMenuItem onClick={() => onEdit(c)}>
                      <Pencil /> Edit
                    </DropdownMenuItem>
                    {showPartner && (
                      <DropdownMenuItem render={<Link href={`/jmp-admin/referrals/partners/${c.partnerId}`} />}>
                        <Eye /> Open partner
                      </DropdownMenuItem>
                    )}
                    {st !== "ended" && (
                      <DropdownMenuItem onClick={() => onPause(c)}>
                        {c.paused ? <Play /> : <Pause />} {c.paused ? "Resume" : "Pause"}
                      </DropdownMenuItem>
                    )}
                    {st !== "ended" && (
                      <DropdownMenuItem destructive onClick={() => onEnd(c)}>
                        <Square /> End now
                      </DropdownMenuItem>
                    )}
                  </RowActions>
                </td>
              </tr>
            );
          })}
          {codes.length === 0 && (
            <tr>
              <td colSpan={showPartner ? 9 : 8} className="px-4 py-10 text-center text-sm text-muted-foreground">
                No codes match these filters.
              </td>
            </tr>
          )}
        </tbody>
      </TableBox>
      <TablePagination paging={paging} />
    </div>
  );
}

export function PayoutsTable({ payouts, partners, showPartner, resetKey, fileName, onSaveProof }: { onSaveProof: (payoutId: string, f: File) => Promise<string | null>; payouts: Payout[]; partners: Pick<Partner, "id" | "name">[]; showPartner: boolean; resetKey: string; fileName: string }) {
  const mounted = useMounted();
  const [proofOf, setProofOf] = useState<Payout | null>(null);
  const sorted = [...payouts].sort((a, b) => b.paidOn.localeCompare(a.paidOn));
  const paging = usePagination(sorted, resetKey);
  const selection = useRowSelection(sorted.map((p) => p.id));
  const nameOf = (id: string) => partners.find((p) => p.id === id)?.name ?? "";
  return (
    <div className="space-y-3">
      <BulkBar selection={selection}>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            downloadCsv(
              fileName,
              ["Paid on", "Partner", "Amount (INR)", "Method", "Reference", "Proof", "Note"],
              sorted.filter((p) => selection.isSelected(p.id)).map((p) => [p.paidOn.slice(0, 10), nameOf(p.partnerId), csvRupees(p.amountPaise), PAYOUT_METHOD_LABELS[p.method], p.reference, p.hasProof ? "Yes" : "No", p.note]),
            )
          }
        >
          <Download className="size-4" /> Export CSV
        </Button>
      </BulkBar>
      <TableBox minWidth={showPartner ? 940 : 820}>
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="w-10 px-3 py-2.5">
              <SelectAllCheckbox selection={selection} />
            </th>
            <th className="px-4 py-2.5 font-medium">Paid on</th>
            {showPartner && <th className="px-4 py-2.5 font-medium">Partner</th>}
            <th className="px-4 py-2.5 text-right font-medium">Amount</th>
            <th className="px-4 py-2.5 font-medium">Method</th>
            <th className="px-4 py-2.5 font-medium">Reference</th>
            <th className="px-4 py-2.5 font-medium">Proof</th>
            <th className="px-4 py-2.5 font-medium">Note</th>
            <th className="px-4 py-2.5 text-right font-medium">Action</th>
          </tr>
        </thead>
        <tbody>
          {paging.paged.map((p) => (
            <tr key={p.id} className={cn("border-b border-border last:border-0 hover:bg-muted/40", selection.isSelected(p.id) && "bg-primary/5")}>
              <td className="px-3 py-3">
                <RowCheckbox selection={selection} id={p.id} label={`${money(p.amountPaise)} on ${p.paidOn.slice(0, 10)}`} />
              </td>
              <td className="px-4 py-2.5 whitespace-nowrap">{mounted ? longDate(p.paidOn) : ""}</td>
              {showPartner && (
                <td className="px-4 py-2.5">
                  <Link href={`/jmp-admin/referrals/partners/${p.partnerId}`} className="hover:underline">
                    {nameOf(p.partnerId)}
                  </Link>
                </td>
              )}
              <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{money(p.amountPaise)}</td>
              <td className="px-4 py-2.5">{PAYOUT_METHOD_LABELS[p.method]}</td>
              <td className="px-4 py-2.5 font-mono text-xs">{p.reference}</td>
              <td className="px-4 py-2.5">
                <button type="button" onClick={() => setProofOf(p)} className={cn("text-sm hover:underline", p.hasProof ? "font-medium text-primary" : "text-muted-foreground")}>
                  {p.hasProof ? "View" : "Add"}
                </button>
              </td>
              <td className="px-4 py-2.5 text-xs text-muted-foreground">{p.note}</td>
              <td className="px-4 py-2 text-right">
                <RowActions label={`Payout of ${money(p.amountPaise)}`}>
                  {showPartner && (
                    <DropdownMenuItem render={<Link href={`/jmp-admin/referrals/partners/${p.partnerId}`} />}>
                      <Eye /> Open partner
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={() => setProofOf(p)}>
                    <ImageUp /> {p.hasProof ? "View proof" : "Add proof"}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      void navigator.clipboard?.writeText(p.reference);
                      toast.success("Reference copied", p.reference);
                    }}
                  >
                    <Copy /> Copy reference
                  </DropdownMenuItem>
                </RowActions>
              </td>
            </tr>
          ))}
          {sorted.length === 0 && (
            <tr>
              <td colSpan={showPartner ? 9 : 8} className="px-4 py-10 text-center text-sm text-muted-foreground">
                No payouts match these filters.
              </td>
            </tr>
          )}
        </tbody>
      </TableBox>
      <TablePagination paging={paging} />
      <ProofDialog payout={proofOf} partnerName={proofOf ? nameOf(proofOf.partnerId) : ""} onClose={() => setProofOf(null)} onSave={onSaveProof} />
    </div>
  );
}

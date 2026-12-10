"use client";

// Build step 1: the referral screens keep their changes in the browser, on
// sample data. Step 3 swaps these for admin-only server actions with the same
// shapes (each returns null when saved, or the problem to show).

import { useState } from "react";
import { toast } from "@/components/admin/ui/toast";
import { allocatePayouts, balances, partnerErrors, referralCodeErrors, type Partner, type Payout, type ReferralCode, type Sale } from "@/lib/referrals/model";
import type { PartnerDraft, PayoutDraft } from "@/components/admin/referrals/referral-bits";
import type { ReferralCodeDraft } from "@/components/admin/referrals/referral-code-modal";

const sample = () => toast.info("Sample screen", "Nothing is saved until the backend step.");

export interface ReferralData {
  partners: Partner[];
  codes: ReferralCode[];
  sales: Sale[];
  payouts: Payout[];
}

export function useReferralStore(initial: ReferralData, couponCodes: string[]) {
  const [data, setData] = useState(initial);
  const reallocate = (sales: Sale[], payouts: Payout[]) =>
    data.partners.flatMap((p) => allocatePayouts(sales.filter((s) => s.partnerId === p.id), payouts.filter((x) => x.partnerId === p.id))).sort((a, b) => b.at.localeCompare(a.at));

  return {
    data,
    balanceOf: (partnerId: string) =>
      balances(
        data.sales.filter((s) => s.partnerId === partnerId),
        data.payouts.filter((p) => p.partnerId === partnerId),
      ),

    async savePartner(d: PartnerDraft): Promise<string | null> {
      const first = Object.values(partnerErrors(d, { existingEmails: data.partners.filter((p) => p.id !== d.id).map((p) => p.email) }))[0];
      if (first) return first;
      setData((cur) => ({
        ...cur,
        partners: d.id
          ? cur.partners.map((p) => (p.id === d.id ? { ...p, ...d, id: p.id } : p))
          : [{ ...d, id: `p-${Date.now()}`, status: "active", linkActive: true, linkExpiresAt: new Date(Date.now() + 180 * 86_400_000).toISOString(), invitedAt: null, lastSignInAt: null, createdAt: new Date().toISOString() }, ...cur.partners],
      }));
      toast.success(d.id ? "Partner saved" : "Partner added", d.name);
      sample();
      return null;
    },

    setPartnerStatus(id: string, status: Partner["status"]) {
      setData((cur) => ({ ...cur, partners: cur.partners.map((p) => (p.id === id ? { ...p, status } : p)) }));
      sample();
    },

    updatePartner(id: string, patch: Partial<Partner>, message: string) {
      setData((cur) => ({ ...cur, partners: cur.partners.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
      toast.success(message);
      sample();
    },

    async saveCode(d: ReferralCodeDraft): Promise<string | null> {
      const existing = [...couponCodes, ...data.codes.filter((c) => c.id !== d.id).map((c) => c.code)];
      const saved = data.codes.find((c) => c.id === d.id);
      const first = Object.values(referralCodeErrors(d, { existingCodes: existing, saved: saved ? { startsAt: saved.startsAt, endsAt: saved.endsAt } : undefined }))[0];
      if (first) return first;
      setData((cur) => ({
        ...cur,
        codes: d.id ? cur.codes.map((c) => (c.id === d.id ? { ...c, ...d, id: c.id } : c)) : [{ ...d, id: `r-${Date.now()}`, paused: false, createdAt: new Date().toISOString() }, ...cur.codes],
      }));
      toast.success(d.id ? "Code saved" : "Code created", d.code);
      sample();
      return null;
    },

    pauseCode(c: ReferralCode) {
      setData((cur) => ({ ...cur, codes: cur.codes.map((x) => (x.id === c.id ? { ...x, paused: !x.paused } : x)) }));
      toast.success(c.paused ? "Code resumed" : "Code paused", c.code);
      sample();
    },

    pauseCodes(ids: string[]) {
      setData((cur) => ({ ...cur, codes: cur.codes.map((x) => (ids.includes(x.id) ? { ...x, paused: true } : x)) }));
      toast.success(ids.length === 1 ? "Code paused" : `${ids.length} codes paused`);
      sample();
    },

    pausePartners(ids: string[]) {
      setData((cur) => ({ ...cur, partners: cur.partners.map((p) => (ids.includes(p.id) && p.status === "active" ? { ...p, status: "paused" as const } : p)) }));
      toast.success(ids.length === 1 ? "Partner paused" : `${ids.length} partners paused`);
      sample();
    },

    endCode(c: ReferralCode) {
      const now = new Date().toISOString();
      setData((cur) => ({ ...cur, codes: cur.codes.map((x) => (x.id === c.id ? { ...x, endsAt: now, startsAt: x.startsAt && x.startsAt > now ? null : x.startsAt } : x)) }));
      toast.success("Code ended", `${c.code}. Its sales stay on record.`);
      sample();
    },

    async recordPayout(d: PayoutDraft): Promise<string | null> {
      const available = balances(
        data.sales.filter((s) => s.partnerId === d.partnerId),
        data.payouts.filter((p) => p.partnerId === d.partnerId),
      ).availablePaise;
      if (d.amountPaise > available) return "That's more than they have available.";
      const payouts = [{ ...d, id: `po-${Date.now()}` }, ...data.payouts];
      setData((cur) => ({ ...cur, payouts, sales: reallocate(cur.sales, payouts) }));
      toast.success("Payout recorded", "They'd get an email saying you've paid them.");
      sample();
      return null;
    },

    async reverse(saleId: string, reason: string): Promise<string | null> {
      const sales = data.sales.map((s) => (s.id === saleId ? { ...s, status: "reversed" as const, reversedReason: reason } : s));
      setData((cur) => ({ ...cur, sales: reallocate(sales, cur.payouts) }));
      toast.success("Commission reversed");
      sample();
      return null;
    },
  };
}

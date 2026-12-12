"use client";

// The admin Referrals pages' data and changes. The data comes from the server
// (lib/referrals/data.ts); each change goes through an admin-only action
// (actions/admin-referrals.ts) and then reloads the page's data. Each returns
// null when done, or the problem to show.

import type { AdminCodeLimits } from "@/lib/coupons/model";
import { useRouter } from "next/navigation";
import { toast } from "@/components/admin/ui/toast";
import {
  endReferralCodeAction,
  recordPayoutAction,
  reissueLinkAction,
  reverseCommissionAction,
  removePartnerPhotoAction,
  savePartnerAction,
  savePartnerPhotoAction,
  savePayoutProofAction,
  saveReferralCodeAction,
  sendPartnerInviteAction,
  setPartnersStatusAction,
  setReferralCodesPausedAction,
  turnOffLinkAction,
} from "@/actions/admin-referrals";
import { balances, type Partner, type Payout, type ReferralCode, type Sale } from "@/lib/referrals/model";
import type { PartnerDraft, PayoutDraft } from "@/components/admin/referrals/referral-bits";
import type { ReferralCodeDraft } from "@/components/admin/referrals/referral-code-modal";

export interface ReferralData {
  partners: Partner[];
  codes: ReferralCode[];
  sales: Sale[];
  payouts: Payout[];
  /** Settings' master values, for the notes on codes they switch off or cut down. */
  limits: AdminCodeLimits;
}

export function useReferralStore(data: ReferralData, couponCodes: string[]) {
  void couponCodes;
  const router = useRouter();
  const done = (r: { ok: true } | { ok: false; error: string }, message?: string, detail?: string): string | null => {
    if (!r.ok) {
      toast.error("Not saved", r.error);
      return r.error;
    }
    if (message) toast.success(message, detail);
    router.refresh();
    return null;
  };

  return {
    data,
    balanceOf: (partnerId: string) =>
      balances(
        data.sales.filter((s) => s.partnerId === partnerId),
        data.payouts.filter((p) => p.partnerId === partnerId),
      ),

    async savePartner(d: PartnerDraft) {
      return done(await savePartnerAction(d), d.id ? "Partner saved" : "Partner added", d.name);
    },
    async savePhoto(p: Partner, file: File) {
      const form = new FormData();
      form.set("id", p.id);
      form.set("photo", file);
      done(await savePartnerPhotoAction(form), "Photo saved", p.name);
    },
    async removePhoto(p: Partner) {
      done(await removePartnerPhotoAction(p.id), "Photo removed", p.name);
    },
    async setPartnerStatus(id: string, status: Partner["status"]) {
      done(await setPartnersStatusAction([id], status), status === "active" ? "Partner resumed" : status === "paused" ? "Partner paused" : "Partner ended");
    },
    async pausePartners(ids: string[]) {
      done(await setPartnersStatusAction(ids, "paused"), ids.length === 1 ? "Partner paused" : `${ids.length} partners paused`);
    },
    /** Returns the new private link, shown once (only its hash is kept). */
    async reissueLink(id: string): Promise<{ url: string; expiresAt: string } | null> {
      const r = await reissueLinkAction(id);
      if (!r.ok) {
        toast.error("No new link", r.error);
        return null;
      }
      router.refresh();
      return { url: r.url, expiresAt: r.expiresAt };
    },
    async turnOffLink(id: string) {
      done(await turnOffLinkAction(id), "Private link turned off", "It stops working right away.");
    },
    async sendInvite(p: Partner) {
      done(await sendPartnerInviteAction(p.id), "Sign-in email sent", p.email);
    },

    async saveCode(d: ReferralCodeDraft) {
      return done(await saveReferralCodeAction(d), d.id ? "Code saved" : "Code created", d.code);
    },
    async pauseCode(c: ReferralCode) {
      done(await setReferralCodesPausedAction([c.id], !c.paused), c.paused ? "Code resumed" : "Code paused", c.code);
    },
    async pauseCodes(ids: string[]) {
      done(await setReferralCodesPausedAction(ids, true), ids.length === 1 ? "Code paused" : `${ids.length} codes paused`);
    },
    async endCode(c: ReferralCode) {
      done(await endReferralCodeAction(c.id), "Code ended", `${c.code}. Its sales stay on record.`);
    },

    async recordPayout(d: PayoutDraft) {
      const { proof, ...payout } = d;
      const form = new FormData();
      form.set("payout", JSON.stringify(payout));
      if (proof) form.set("proof", proof);
      return done(await recordPayoutAction(form), "Payout recorded", "We've emailed them that you've paid.");
    },
    async saveProof(payoutId: string, proof: File) {
      const form = new FormData();
      form.set("payoutId", payoutId);
      form.set("proof", proof);
      return done(await savePayoutProofAction(form), "Proof saved");
    },
    async reverse(saleId: string, reason: string) {
      return done(await reverseCommissionAction(saleId, reason), "Commission reversed");
    },
  };
}

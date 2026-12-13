"use client";

// Shared by the AI interview sessions list and an interview's own page: how a
// status, a payment and a score read, and the window that gives one back.

import { useEffect, useState } from "react";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/admin/ui/dialog";
import { toast } from "@/components/admin/ui/toast";
import { creditAiInterviewAction } from "@/actions/admin-mock-interviews";
import type { AdminSession, AdminSessionStatus } from "@/lib/mock-interviews/admin-model";
import { rupees, scoreBand } from "@/lib/mock-interviews/model";

export const STATUS: Record<AdminSessionStatus, { label: string; variant: "success" | "warning" | "danger" | "neutral" }> = {
  completed: { label: "Completed", variant: "success" },
  stopped: { label: "Stopped early", variant: "warning" },
  in_progress: { label: "In progress", variant: "neutral" },
  failed: { label: "Failed", variant: "danger" },
};
export const STATUSES = Object.keys(STATUS) as AdminSessionStatus[];

export type PayKind = AdminSession["payment"]["kind"];
export const PAY_LABEL: Record<PayKind, string> = { paid: "Paid", plan: "Plan", free: "Free trial", credit: "Given back", pack: "Package credit", coupon: "Free with a code" };
export const payText = (s: AdminSession) => (s.payment.kind === "paid" ? `Paid ${rupees(s.payment.paise)}` : PAY_LABEL[s.payment.kind]);

export const canGiveBack = (s: AdminSession) => !s.credited && (s.status === "stopped" || s.status === "failed");

export const whole = (n: number) => Math.round(n).toLocaleString("en-IN");

const BAND_TONE: Record<string, string> = { Excellent: "text-emerald-700", Good: "text-emerald-700", Fair: "text-amber-700", "Needs work": "text-rose-700" };
export const scoreTone = (score: number) => BAND_TONE[scoreBand(score)] ?? "";

const BAND_FILL: Record<string, string> = { Excellent: "bg-emerald-500", Good: "bg-emerald-500", Fair: "bg-amber-500", "Needs work": "bg-rose-500" };
/** The same for a bar. */
export const scoreFill = (score: number) => BAND_FILL[scoreBand(score)] ?? "bg-primary";

export const profitTone = (paise: number) => (paise < 0 ? "text-rose-700" : "text-emerald-700");

export function GiveBackDialog({ session: s, onClose, onDone }: { session: AdminSession | null; onClose: () => void; onDone: (s: AdminSession, note: string) => void }) {
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setNote("");
    setTried(false);
  }, [s?.id]);
  async function giveBack() {
    setTried(true);
    if (error || !s) return;
    setBusy(true);
    try {
      const r = await creditAiInterviewAction({ id: s.id, note: note.trim() });
      if (!r.ok) return toast.error("Not given back", r.error);
      toast.success("Interview given back", `${s.user.name} has a new ${s.durationMin}-minute ${s.difficulty} booking at no charge.`);
      onDone(s, note.trim());
    } catch {
      toast.error("Not given back", "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }
  const error = note.trim().length < 10 ? "Write at least 10 characters on why." : "";
  return (
    <Dialog open={s !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Give this interview back?</DialogTitle>
        </DialogHeader>
        {s && (
          <div className="space-y-3 text-sm">
            <p>
              {s.user.name} gets a new {s.durationMin}-minute {s.difficulty} booking at no charge. No money is refunded.
            </p>
            <label className="block space-y-1">
              <span className="text-xs font-medium">Reason (kept in the audit log)</span>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
                rows={3}
                aria-invalid={tried && !!error}
                className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              />
              {tried && error && <span className="block text-xs text-destructive">{error}</span>}
            </label>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={giveBack} disabled={busy}>
            {busy ? "Giving back…" : "Give it back"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

"use client";

// Admin Settings → Billing → Invoice terms (docs/invoices/spec.md, section 10a):
// up to INVOICE_TERMS_MAX short points printed under every invoice, one set per
// kind of sale. Each list shows how many of the points are used, can add or
// remove points, and is saved only by its own Save terms button (Save business
// details doesn't touch terms). Each invoice keeps the terms it was issued
// with, so edits here only reach invoices issued afterwards.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { InfoTip } from "@/components/ui/info-tip";
import { INVOICE_TERMS_MAX, INVOICE_TERM_MAX_CHARS } from "@/lib/invoices/model";
import { cn } from "@/lib/utils";

const textareaCls =
  "field-sizing-content min-h-16 w-full resize-none rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

/** One kind of sale's points: numbered boxes, add up to the limit, remove any, save. */
export function InvoiceTermsEditor({
  label,
  terms,
  saved,
  onChange,
  onUpdate,
  emptyNote,
}: {
  label: string;
  terms: string[];
  /** The points as last saved. */
  saved: string[];
  onChange: (next: string[]) => void;
  onUpdate: (terms: string[]) => Promise<{ ok: boolean; error?: string }>;
  /** Shown when the list is empty. */
  emptyNote: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  // The point just added takes the cursor.
  const [added, setAdded] = useState(-1);
  const set = (i: number, v: string) => onChange(terms.map((t, j) => (j === i ? v : t)));
  const changed = JSON.stringify(terms) !== JSON.stringify(saved);
  const problem = invoiceTermsError(label, terms);
  const full = terms.length >= INVOICE_TERMS_MAX;

  async function update() {
    setBusy(true);
    setError("");
    setDone(false);
    const res = await onUpdate(terms).catch(() => ({ ok: false, error: "Couldn't save the terms. Try again." }));
    setBusy(false);
    if (!res.ok) return setError(res.error ?? "Couldn't save the terms. Try again.");
    setDone(true);
    router.refresh();
  }

  return (
    <fieldset className="space-y-2 rounded-xl border p-3">
      <legend className="px-1 text-sm font-medium">{label}</legend>
      <div className="flex items-center justify-end gap-1.5 text-xs text-muted-foreground">
        <span className={cn("rounded-full px-2 py-0.5 tabular-nums", full ? "bg-status-shortlisted/60 text-status-shortlisted-foreground" : "bg-muted")}>
          {terms.length} of {INVOICE_TERMS_MAX} points
        </span>
        <InfoTip label={`About ${label} invoice terms`}>
          Up to {INVOICE_TERMS_MAX} points of {INVOICE_TERM_MAX_CHARS} characters each, printed under every new invoice of
          this kind. Invoices already issued keep the terms they had. A long list can move the terms to the invoice&apos;s
          second page.
        </InfoTip>
      </div>
      {terms.length === 0 && <p className="text-xs text-muted-foreground">{emptyNote}</p>}
      <ol className="space-y-2">
        {terms.map((t, i) => {
          const tooLong = t.length > INVOICE_TERM_MAX_CHARS;
          return (
            <li key={i} className="flex items-start gap-2">
              <span className="mt-2 w-5 shrink-0 text-right text-sm text-muted-foreground">{i + 1}.</span>
              <div className="min-w-0 flex-1">
                <textarea
                  autoFocus={i === added}
                  className={cn(textareaCls, tooLong && "border-destructive")}
                  value={t}
                  onChange={(e) => {
                    setDone(false);
                    set(i, e.target.value);
                  }}
                  aria-label={`${label}, point ${i + 1}`}
                  aria-invalid={tooLong || !t.trim()}
                />
                <span className={cn("block text-right text-[11px]", tooLong ? "text-destructive" : "text-muted-foreground")}>
                  {!t.trim() ? "Write the point, or remove it." : `${t.length} / ${INVOICE_TERM_MAX_CHARS}`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDone(false);
                  onChange(terms.filter((_, j) => j !== i));
                }}
                aria-label={`Remove point ${i + 1}`}
                className="mt-1 inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-destructive sm:size-9"
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11 gap-1.5 sm:min-h-9"
          disabled={full}
          onClick={() => {
            setDone(false);
            setAdded(terms.length);
            onChange([...terms, ""]);
          }}
        >
          <Plus className="size-4" aria-hidden />
          Add a point
        </Button>
        <Button type="button" size="sm" className="min-h-11 sm:min-h-9" disabled={!changed || !!problem || busy} onClick={update}>
          {busy ? "Saving…" : "Save terms"}
        </Button>
        <span className="text-xs" role="status">
          {changed ? (
            <span className="text-muted-foreground">Not saved yet</span>
          ) : done ? (
            <span className="text-status-applied-foreground">Saved</span>
          ) : null}
        </span>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </fieldset>
  );
}

/** Problem with a set of terms, or "" when it's fine. */
export function invoiceTermsError(label: string, terms: string[]): string {
  if (terms.length > INVOICE_TERMS_MAX) return `${label}: at most ${INVOICE_TERMS_MAX} points.`;
  if (terms.some((t) => !t.trim())) return `${label}: a point is empty. Write it or remove it.`;
  if (terms.some((t) => t.length > INVOICE_TERM_MAX_CHARS)) return `${label}: keep each point under ${INVOICE_TERM_MAX_CHARS} characters.`;
  return "";
}

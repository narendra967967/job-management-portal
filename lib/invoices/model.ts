// Invoices (docs/invoices/spec.md). An InvoiceDoc is everything printed on one
// invoice, copied at the moment of payment and never changed afterwards (I3):
// the PDF is always drawn from this and nothing else. Amounts are in paise.

/** Bump when the layout changes; each invoice keeps the version that drew it. */
// 2: a discount code prints as a "Discount (CODE)" line (coupons spec C21).
export const INVOICE_TEMPLATE_VERSION = 2;

export interface StateRef {
  name: string;
  /** GST state code, "06" for Haryana. */
  code: string;
}

export interface InvoiceSeller {
  /** Business name as it should appear, e.g. "Jobtiva". */
  name: string;
  addressLines: string[];
  state: StateRef | null;
  pan: string | null;
  gstin: string | null;
  email: string;
  website: string;
}

export interface InvoiceBuyer {
  name: string;
  /** For a business (B2B) invoice: the registered business name. */
  businessName: string | null;
  addressLines: string[];
  state: StateRef;
  pin: string;
  email: string;
  mobile: string;
  gstin: string | null;
  pan: string | null;
}

export interface InvoiceLine {
  description: string;
  /** Second line, e.g. the plan's term dates. */
  detail: string | null;
  sac: string | null;
  quantity: number;
  /** Taxable value of the line (equals the amount when GST is off). */
  taxable: number;
}

export interface InvoiceDoc {
  templateVersion: number;
  number: string;
  /** ISO time the invoice was issued (the payment's confirmation). */
  issuedAt: string;
  currency: "INR";
  appName: string;
  /** PNG or JPEG data URI of the logo as it was at payment, or null for the name only. */
  logo: string | null;
  seller: InvoiceSeller;
  buyer: InvoiceBuyer;
  gst: {
    registered: boolean;
    /** Percent, e.g. 18. 0 when not registered. */
    rate: number;
    /** Buyer's state; printed only on a tax invoice. */
    placeOfSupply: StateRef | null;
    /** Same state as the seller: CGST + SGST. Different: IGST. */
    split: "intra" | "inter" | null;
    /** The state-level part is UTGST (seller in a union territory without its own legislature). */
    utgst?: boolean;
  };
  lines: InvoiceLine[];
  /** A discount code (template 2+): the lines are before it; totals.taxable is after it. */
  discount?: { code: string; amount: number } | null;
  totals: { taxable: number; cgst: number; sgst: number; igst: number; total: number };
  payment: { paidAt: string; method: string | null; paymentId: string; orderNumber: string; gateway: string };
  /** Up to INVOICE_TERMS_MAX short terms printed under the invoice, as they were at payment. */
  terms: string[];
  links: { terms: string; privacy: string; refunds: string };
  /** The exact declaration line(s) printed, as decided at payment. */
  declarations: string[];
}

export const invoiceTitle = (d: InvoiceDoc) => (d.gst.registered ? "Tax Invoice" : "Invoice");

/* ---------------- numbering (spec section 4) ---------------- */

/** Longest prefix that keeps the whole number within CGST Rule 46(b)'s 16 characters. */
export const INVOICE_PREFIX_MAX = 5;
const SEQ_DIGITS = 5;

/** India's financial year (April to March) for a date, as "26-27". Dated in IST. */
export function financialYear(at: Date | string): string {
  const d = new Date(new Date(at).toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
  const start = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  const yy = (n: number) => String(n % 100).padStart(2, "0");
  return `${yy(start)}-${yy(start + 1)}`;
}

/** "JT/" + "26-27" + "/" + "00001" → "JT/26-27/00001". */
export function formatInvoiceNumber(prefix: string, fy: string, seq: number): string {
  return `${prefix}${fy}/${String(seq).padStart(SEQ_DIGITS, "0")}`;
}

/** Problem with an invoice prefix, or "" when it's fine. Letters, digits, "-" and "/" only (Rule 46(b)). */
export function invoicePrefixError(prefix: string): string {
  if (!prefix) return "Enter a prefix, for example JT/.";
  if (!/^[A-Za-z0-9/-]+$/.test(prefix)) return "Use only letters, digits, - and /.";
  if (prefix.length > INVOICE_PREFIX_MAX) return `Keep it to ${INVOICE_PREFIX_MAX} characters, so the full number fits the 16-character limit.`;
  return "";
}

/** Points per kind of sale, and characters per point, printed under invoices. */
export const INVOICE_TERMS_MAX = 7;
export const INVOICE_TERM_MAX_CHARS = 300;

/**
 * The terms printed under every invoice until admin can edit them (phase 3).
 * Taken from the Terms and the Refund & cancellation policy as they stand on
 * November 18, 2026; each invoice keeps its own copy, so editing these later
 * never changes an invoice already issued.
 */
export const DEFAULT_INVOICE_TERMS: string[] = [
  "Plans don't renew automatically. Your plan runs for the period shown above and then ends. You're never charged again unless you choose to renew.",
  "A plan can't be refunded once it has started, including if you stop partway through. If you upgrade, the unused part of your old plan carries over as extra days, not as a refund.",
  "If a payment goes wrong, we put it right: a double charge, a payment that went through without your plan changing, or an amount different from the one shown is refunded in full once we've checked our records. Banks usually show a refund within 5 to 7 working days.",
  "Payments are handled by Razorpay. We never see or store your card, UPI or bank details.",
  "For anything about this payment, email us or use Help & support in the app, and quote the invoice number. The full rules are in the policies linked at the bottom of this page.",
];

/**
 * The terms printed under AI mock interview invoices until admin edits them.
 * Taken from how bookings work (docs/interview-prep/spec.md D13b; the admin
 * "Give interview back" action) and the Refund & cancellation policy (owner,
 * November 22, 2026: not refundable once paid, used or not; payment errors
 * refunded in full). Keep in step with /refunds.
 */
export const DEFAULT_AI_INTERVIEW_TERMS: string[] = [
  "This payment covers the one AI mock interview named above, at that level and length. The price shown is the full price.",
  "Start the interview any time up to the date shown above. A booking that isn't started by then expires.",
  "A paid interview can't be refunded, even if you don't use it before it expires. If a payment goes wrong, such as a double charge or an amount different from the one shown, we refund the extra in full once we've checked our records.",
  "If the interview stops because of a problem on our side, contact us and we'll set up the same interview again at no charge.",
  "Payments are handled by Razorpay, so we never see your card, UPI or bank details. For anything about this payment, use Help & support in the app or email us, and quote the invoice number.",
];

/**
 * The terms printed under AI interview package invoices until admin edits them.
 * Taken from docs/interview-packs/spec.md: exact-match credits (P3), no refunds
 * for unused credits (P4), validity per package (P5), plan allowance used before
 * credits (P17) and the give-back rule (P20). Keep in step with /refunds, the
 * package card and the checkout copy.
 */
export const DEFAULT_PACKAGE_TERMS: string[] = [
  "This payment buys the package named above, with one credit for each interview listed. A credit covers one AI mock interview of exactly its level and length, so a Medium 30 min credit can't be used for an Easy or a 15 min interview.",
  "Use your credits by the date shown above. Any credit still unused after that date expires. When you book, interviews included in your plan are used first, then package credits.",
  "A package can't be refunded once bought, and that includes credits you don't use before they expire. If a payment goes wrong, such as a double charge or an amount different from the one shown, we refund the extra in full once we've checked our records.",
  "If an interview stops because of a problem on our side, contact us and we'll set up the same interview again at no charge.",
  "Payments are handled by Razorpay, so we never see your card, UPI or bank details. For anything about this payment, use Help & support in the app or email us, and quote the invoice number.",
];

/** What's printed under the totals, decided at payment. Wording to be confirmed by the CA. */
export function defaultDeclarations(registered: boolean, sellerName: string): string[] {
  return registered
    ? ["Tax payable on reverse charge: No."]
    : [`${sellerName} is not registered under GST, so no GST has been charged on this invoice.`];
}

/** 49900 → "499.00", 12345600 → "1,23,456.00" (Indian grouping). */
export function formatPaise(paise: number): string {
  return (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** "November 18, 2026", in India time (invoices are dated in IST). */
export function invoiceDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Kolkata" });
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function belowHundred(n: number): string {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "");
}

function belowThousand(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES[h]} Hundred` : "", r ? belowHundred(r) : ""].filter(Boolean).join(" ");
}

/** Whole rupees in the Indian system: crore, lakh, thousand. */
function rupeesInWords(n: number): string {
  if (n === 0) return "Zero";
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1000);
  const rest = n % 1000;
  if (crore) parts.push(`${rupeesInWords(crore)} Crore`);
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`);
  if (rest) parts.push(belowThousand(rest));
  return parts.join(" ");
}

/** 58940 → "Rupees Five Hundred Eighty-Nine and Forty Paise Only". */
export function amountInWords(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const p = paise % 100;
  return `Rupees ${rupeesInWords(rupees)}${p ? ` and ${belowHundred(p)} Paise` : ""} Only`;
}

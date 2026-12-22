import "server-only";

// Email forwarding — process one received email (spec: docs/email-forwarding.md).
//
//   recipient check (RCPT) → size → parse MIME → Gmail confirmation (link/code)?
//   → sender allow-list (or the user's own address: a hand-forward, read from
//   the original inside it) → DKIM (or Gmail's ARC seal) for the signing
//   domain → dedupe (RFC Message-ID, shared with Connect Gmail) → built-in
//   reader → leads; no reader / no jobs + AI set up → AI queue (ai-queue.ts)
//   → address timestamps → log (metadata only).
//
// SMTP outcome policy (load-safe, no bounce spam):
//   - unknown recipient → 550 at RCPT (no body is ever received);
//   - forwarding switched off by the admin → 451 (senders retry later);
//   - forwarding switched off by the user → 250 and dropped, so Gmail neither
//     queues the mail nor sends the user a bounce for every alert;
//   - everything else that we could process → 250, including mail we drop by
//     policy (not allowed, failed signature) — dropping silently avoids
//     Gmail sending bounce notices to the user and gives probers no signal;
//   - unexpected errors → thrown → the route answers 451 so the sender retries.

import { eq, sql } from "drizzle-orm";
import { simpleParser, type ParsedMail } from "mailparser";
import { authenticate } from "mailauth";
import { db } from "@/lib/db";
import {
  gmailIngestErrors as errorsT,
  gmailProcessedMessages as processedT,
  inboundAddresses as addressesT,
  inboundEmailLog as logT,
  user as userT,
} from "@/db/schema";
import { getIntakeConfig, isForwardingOn, loadSenders, receivingDomain, userIdForToken } from "@/lib/email-intake-data";
import type { InboundSender, InboundStatus } from "@/lib/email-intake-model";
import { ALERT_PARSERS } from "@/lib/alert-parsers";
import { ingestAlertDrafts } from "@/lib/lead-ingest";
import { aiAvailable } from "@/lib/ai";
import { getFeatureAccess } from "@/lib/entitlements";
import { emailForAi } from "@/lib/inbound/ai-reader";
import { enqueueAiRead } from "@/lib/inbound/ai-queue";
import { forwardedOriginal } from "@/lib/inbound/hand-forward";
import { matchSender, signatureDeferred, signedFor } from "@/lib/inbound/trust";
import { confirmationText, describeConfirmationEmail, gmailConfirmation } from "@/lib/inbound/gmail-confirmation";
import { intakePausedReason } from "@/lib/intake-pause";

/** aiJobId: an email queued for the AI reader — the route runs it after answering. */
export type SmtpOutcome = { code: 250 | 451 | 550; message: string; aiJobId?: string };

/** The signature couldn't be checked (a DNS lookup failed): the sending server tries again later (pentest R2-I6). */
const RETRY_SIGNATURE: SmtpOutcome = { code: 451, message: "Couldn't check the signature, try again later" };
const RETRY_REASON = "Couldn't check the signature, asked to retry";

const GMAIL_CONFIRM_FROM = "forwarding-noreply@google.com";
const GMAIL_CONFIRM_DOMAIN = "google.com";

/** "Name <a@b.com>" / "a@b.com" → "a@b.com" (lowercase), or "" */
function bareAddress(v: string | undefined | null): string {
  const m = /<?([^<>\s@]+@[^<>\s@]+)>?\s*$/.exec((v ?? "").trim());
  return m ? m[1].toLowerCase() : "";
}

function domainOf(address: string): string {
  const at = address.lastIndexOf("@");
  return at >= 0 ? address.slice(at + 1).toLowerCase() : "unknown";
}

/** Local part of `<token>@<receiving domain>` when the domain is ours. */
export function tokenFromRecipient(recipient: string): string | null {
  const addr = bareAddress(recipient);
  const at = addr.lastIndexOf("@");
  if (at < 1) return null;
  if (addr.slice(at + 1) !== receivingDomain()) return null;
  return addr.slice(0, at);
}

async function log(entry: {
  userId: string | null;
  status: InboundStatus;
  reason: string;
  fromAddress?: string | null;
  fromDomain: string;
  /** The job site; defaults to the sender's domain. */
  site?: string | null;
  signingDomain?: string | null;
  sizeBytes?: number;
  messageId?: string | null;
  leadsCreated?: number;
}): Promise<string> {
  const [row] = await db.insert(logT).values({
    userId: entry.userId,
    status: entry.status,
    reason: entry.reason.slice(0, 400),
    // Full sender only for mail we accepted from a verified job site.
    fromAddress: entry.status === "rejected" ? null : (entry.fromAddress ?? null),
    fromDomain: entry.fromDomain.slice(0, 253),
    site: (entry.site === undefined ? entry.fromDomain : entry.site)?.slice(0, 253) ?? null,
    signingDomain: entry.signingDomain ?? null,
    sizeBytes: entry.sizeBytes ?? 0,
    messageId: entry.messageId?.slice(0, 300) ?? null,
    leadsCreated: entry.leadsCreated ?? 0,
  }).returning({ id: logT.id });
  return row.id;
}

/* ---------------- RCPT stage ---------------- */

/** Called by the mail receiver for each RCPT TO. Unknown → 550 before DATA. */
export async function checkRecipient(recipient: string, mailFrom: string): Promise<SmtpOutcome> {
  const config = await getIntakeConfig();
  const token = tokenFromRecipient(recipient);
  const userId = token ? await userIdForToken(token) : null;
  if (!userId) {
    await log({ userId: null, status: "rejected", reason: "Unknown address", fromDomain: domainOf(bareAddress(mailFrom)) });
    return { code: 550, message: "No such recipient" };
  }
  if (!config.forwardingEnabled) return { code: 451, message: "Forwarding is temporarily unavailable" };
  return { code: 250, message: "OK" };
}

type AuthResult = Awaited<ReturnType<typeof authenticate>>;

/* ---------------- DATA stage ---------------- */

export async function processInbound(raw: Buffer, recipient: string): Promise<SmtpOutcome> {
  const config = await getIntakeConfig();
  if (!config.forwardingEnabled) return { code: 451, message: "Forwarding is temporarily unavailable" };

  const token = tokenFromRecipient(recipient);
  const userId = token ? await userIdForToken(token) : null;
  if (!userId) {
    // Address reset between RCPT and DATA, or a direct call.
    await log({ userId: null, status: "rejected", reason: "Unknown address", fromDomain: "unknown", sizeBytes: raw.length });
    return { code: 550, message: "No such recipient" };
  }

  if (raw.length > config.maxBytes) {
    await log({ userId, status: "rejected", reason: "Too large", fromDomain: "unknown", sizeBytes: raw.length });
    return { code: 250, message: "Accepted" };
  }

  let parsed: ParsedMail;
  try {
    parsed = await simpleParser(raw, { skipImageLinks: true, skipTextToHtml: true });
  } catch {
    await log({ userId, status: "rejected", reason: "Malformed email", fromDomain: "unknown", sizeBytes: raw.length });
    return { code: 250, message: "Accepted" };
  }

  const from = bareAddress(parsed.from?.value?.[0]?.address);
  const fromDomain = domainOf(from);
  const messageId = (parsed.messageId ?? "").trim() || null;

  // The user's own switch stops everything, Gmail's confirmation email included.
  // The Message-ID isn't claimed, so the alert can still be forwarded by hand later.
  if (!(await isForwardingOn(userId))) {
    await log({ userId, status: "rejected", reason: "Forwarding turned off", fromDomain, sizeBytes: raw.length });
    return { code: 250, message: "Accepted" };
  }

  // Only DKIM + ARC are used; skip the DMARC/BIMI DNS lookups.
  const auth = await authenticate(raw, { trustReceived: false, disableDmarc: true, disableBimi: true });

  // Gmail's forwarding-confirmation email → show the link (or code) in Settings.
  if (from === GMAIL_CONFIRM_FROM) {
    const vouched = signedFor(auth, GMAIL_CONFIRM_DOMAIN);
    if (!vouched && signatureDeferred(auth, GMAIL_CONFIRM_DOMAIN)) {
      await log({ userId, status: "rejected", reason: RETRY_REASON, fromDomain, sizeBytes: raw.length });
      return RETRY_SIGNATURE;
    }
    if (!vouched) {
      await log({ userId, status: "rejected", reason: "Signature check failed", fromDomain, sizeBytes: raw.length });
      return { code: 250, message: "Accepted" };
    }
    // Keep the email itself (plain text) so the user can always confirm by
    // hand; the extracted link/code is the one-click shortcut on top.
    const confirm = gmailConfirmation(parsed);
    const gmailConfirmText = confirmationText(parsed);
    if (!confirm && !gmailConfirmText) {
      await log({ userId, status: "rejected", reason: `Empty confirmation email (${describeConfirmationEmail(parsed)})`, fromDomain, sizeBytes: raw.length });
      return { code: 250, message: "Accepted" };
    }
    await db
      .update(addressesT)
      .set({
        gmailCode: confirm?.gmailCode ?? null,
        gmailConfirmUrl: confirm?.gmailConfirmUrl ?? null,
        gmailConfirmFrom: confirm?.gmailConfirmFrom ?? null,
        gmailConfirmText,
        gmailCodeAt: new Date(),
      })
      .where(eq(addressesT.userId, userId));
    const how = confirm ? "link/code found" : `email shown only: ${describeConfirmationEmail(parsed)}`;
    await log({ userId, status: "gmail_code", reason: `Gmail confirmation shown to user (${how})`, fromAddress: from, fromDomain, signingDomain: vouched, sizeBytes: raw.length, messageId });
    return { code: 250, message: "Accepted" };
  }

  const senders = await loadSenders();
  const sender = matchSender(senders, from);
  if (!sender) {
    // The user forwarding an alert by hand comes from their own address.
    if ((await ownAddresses(userId)).has(from)) {
      return handForwarded({ userId, raw, parsed, from, fromDomain, auth, messageId, senders });
    }
    await log({ userId, status: "rejected", reason: "Sender not allowed", fromDomain, sizeBytes: raw.length });
    return { code: 250, message: "Accepted" };
  }

  const vouched = signedFor(auth, sender.signingDomain);
  if (!vouched && signatureDeferred(auth, sender.signingDomain)) {
    await log({ userId, status: "rejected", reason: RETRY_REASON, fromDomain, sizeBytes: raw.length });
    return RETRY_SIGNATURE;
  }
  if (!vouched) {
    await log({ userId, status: "rejected", reason: "Signature check failed", fromDomain, sizeBytes: raw.length });
    return { code: 250, message: "Accepted" };
  }

  await markReceived(userId);
  const base = { userId, fromAddress: from, fromDomain, site: fromDomain, signingDomain: vouched, sizeBytes: raw.length, messageId };
  if (await pausedForPlan(base, "")) return { code: 250, message: "Accepted" };
  if (!(await claimMessage(userId, messageId))) {
    await log({ ...base, status: "duplicate", reason: "Already processed" });
    return { code: 250, message: "Accepted" };
  }
  return readJobs({ userId, sender, mail: parsed, subject: parsed.subject ?? "", messageId, base, label: "" });
}

/* ---------------- shared steps ---------------- */

/** Plan ended or account deactivated: log it as paused and read nothing.
 *  Checked BEFORE the message is claimed, so the same alert forwarded again
 *  by hand after renewing isn't refused as a duplicate. Mail is still
 *  accepted (250) so Gmail never sees a bounce. */
async function pausedForPlan(base: LogBase, label: string): Promise<boolean> {
  const paused = await intakePausedReason(base.userId);
  if (!paused) return false;
  await log({ ...base, status: "paused", reason: `${label}${paused}` });
  return true;
}

/** A verified email arrived — forwarding works. */
async function markReceived(userId: string) {
  await db
    .update(addressesT)
    .set({
      lastReceivedAt: new Date(),
      firstReceivedAt: sql`coalesce(${addressesT.firstReceivedAt}, now())`,
      confirmedAt: sql`coalesce(${addressesT.confirmedAt}, now())`,
      gmailConfirmText: null,
    })
    .where(eq(addressesT.userId, userId));
}

/** Claim the RFC Message-ID (shared with Connect Gmail); false = already processed. */
async function claimMessage(userId: string, messageId: string | null): Promise<boolean> {
  if (!messageId) return true;
  const claimed = await db
    .insert(processedT)
    .values({ userId, messageId })
    .onConflictDoNothing()
    .returning({ messageId: processedT.messageId });
  return claimed.length > 0;
}

type LogBase = {
  userId: string;
  fromAddress: string;
  fromDomain: string;
  site: string;
  signingDomain: string;
  sizeBytes: number;
  messageId: string | null;
};

/** Built-in reader first; if there is none or it finds no jobs, the AI
 *  reader (queued) when the plan includes it and AI is set up; otherwise unsupported. */
async function readJobs(ctx: {
  userId: string;
  sender: InboundSender;
  mail: { html?: string | false; text?: string };
  subject: string;
  messageId: string | null;
  base: LogBase;
  /** Prefix for the log reason, e.g. "Hand-forwarded · ". */
  label: string;
}): Promise<SmtpOutcome> {
  const { userId, sender, mail, base, label } = ctx;
  const subject = ctx.subject.slice(0, 500);
  const sourceId = ctx.messageId ?? `fwd:${Date.now()}`;
  const html = typeof mail.html === "string" ? mail.html : "";
  const drafts = sender.parser === "none" ? [] : ALERT_PARSERS[sender.parser](html);

  if (drafts.length) {
    const r = await ingestAlertDrafts(userId, drafts, sourceId);
    const parts = [`${r.inserted} new`];
    if (r.renewed) parts.push(`${r.renewed} renewed`);
    if (r.overLimit) parts.push(`${r.overLimit} not added (plan limit)`);
    await log({ ...base, status: "accepted", reason: `${label}${drafts.length} jobs · ${parts.join(", ")}`, leadsCreated: r.inserted });
    return { code: 250, message: "Accepted" };
  }

  const why = sender.parser === "none" ? "no built-in reader" : "built-in reader found no jobs";
  // Reading these with AI is a plan feature; it runs on the App AI key (central AI).
  const aiAllowed = (await getFeatureAccess(userId)).aiEmailReading;
  if (aiAllowed && (await aiAvailable())) {
    const { body, links } = emailForAi(mail);
    if (body && links.length) {
      const logId = await log({ ...base, status: "queued", reason: `${label}Reading with AI (${why})` });
      const aiJobId = await enqueueAiRead({ userId, logId, messageId: sourceId, site: sender.signingDomain, subject, body, links });
      return { code: 250, message: "Accepted", aiJobId };
    }
  }

  const fix = aiAllowed
    ? "AI isn't available right now. Forward this alert again by hand a little later so AI can read it."
    : "AI can read alerts like this one on higher plans. After upgrading, forward this alert again by hand.";
  const issue =
    sender.parser === "none"
      ? `Jobtiva can't read this site's alerts on its own yet. ${fix}`
      : `Jobtiva couldn't find any jobs in this alert on its own. ${fix}`;
  await db.insert(errorsT).values({ userId, messageId: sourceId, reason: issue, rawExcerpt: subject });
  await log({ ...base, status: "unsupported", reason: `${label}${sender.parser === "none" ? "No reader for this sender" : "No job cards found"}` });
  return { code: 250, message: "Accepted" };
}

/* ---------------- hand-forwarded alerts ---------------- */

/** The user's own addresses: their login email and the Gmail account that
 *  confirmed forwarding (they can differ). */
async function ownAddresses(userId: string): Promise<Set<string>> {
  const [[u], [a]] = await Promise.all([
    db.select({ email: userT.email }).from(userT).where(eq(userT.id, userId)),
    db.select({ gmail: addressesT.gmailConfirmFrom }).from(addressesT).where(eq(addressesT.userId, userId)),
  ]);
  return new Set([u?.email, a?.gmail].filter((x): x is string => !!x).map((x) => x.toLowerCase()));
}

/** Trust comes from the user's own mail provider signing their email; the
 *  original inside must be from an allowed job site. The leads land in the
 *  user's own account — no more than adding them by hand. */
async function handForwarded(ctx: {
  userId: string;
  raw: Buffer;
  parsed: ParsedMail;
  from: string;
  fromDomain: string;
  auth: AuthResult;
  messageId: string | null;
  senders: InboundSender[];
}): Promise<SmtpOutcome> {
  const { userId, raw, parsed, from, fromDomain, auth, messageId, senders } = ctx;
  const vouched = signedFor(auth, fromDomain);
  if (!vouched && signatureDeferred(auth, fromDomain)) {
    await log({ userId, status: "rejected", reason: RETRY_REASON, fromDomain, site: null, sizeBytes: raw.length });
    return RETRY_SIGNATURE;
  }
  if (!vouched) {
    await log({ userId, status: "rejected", reason: "Hand-forwarded · signature check failed", fromDomain, site: null, sizeBytes: raw.length });
    return { code: 250, message: "Accepted" };
  }
  const original = await forwardedOriginal(parsed);
  if (!original) {
    await log({ userId, status: "rejected", reason: "Hand-forwarded · original sender not found", fromDomain, site: null, sizeBytes: raw.length });
    return { code: 250, message: "Accepted" };
  }
  const sender = matchSender(senders, original.from);
  if (!sender) {
    await log({ userId, status: "rejected", reason: "Hand-forwarded from a site that isn't allowed", fromDomain: domainOf(original.from), sizeBytes: raw.length });
    return { code: 250, message: "Accepted" };
  }

  await markReceived(userId);
  // The site is the original's (e.g. timesjobs.com), not the user's own domain.
  const base = { userId, fromAddress: from, fromDomain, site: domainOf(original.from), signingDomain: vouched, sizeBytes: raw.length, messageId };
  if (await pausedForPlan(base, "Hand-forwarded · ")) return { code: 250, message: "Accepted" };
  if (!(await claimMessage(userId, messageId))) {
    await log({ ...base, status: "duplicate", reason: "Hand-forwarded · already processed" });
    return { code: 250, message: "Accepted" };
  }
  return readJobs({
    userId,
    sender,
    mail: { html: original.html, text: original.text },
    subject: original.subject,
    messageId,
    base,
    label: "Hand-forwarded · ",
  });
}

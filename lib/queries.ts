import "server-only";

// Server-side read layer — the DB-backed replacement for the getters in
// lib/mock-data.ts. Returns the whole workspace for a user in the exact shapes
// lib/types.ts defines, so the existing UI/store can consume it unchanged.
//
// Dates are serialized to "YYYY-MM-DD" strings (matching the old mock data and
// keeping the payload serializable across the server→client boundary).

import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  account as accountT,
  contacts as contactsT,
  fitScores as fitScoresT,
  gmailConfig as gmailConfigT,
  gmailIngestErrors as errorsT,
  gmailSyncState as syncStateT,
  jobLeadDetails as detailsT,
  jobLeads as leadsT,
  outreachMessages as outreachT,
  plans as plansT,
  leadAutoActions,
  reminders as remindersT,
  resumes as resumesT,
  tasks as tasksT,
  user as userT,
  userSettings as settingsT,
} from "@/db/schema";
import { OUTREACH_KIND_LABELS, fitScoreKey } from "@/lib/types";
import { normalizeLeadRules, type LeadRules } from "@/lib/lead-rules-model";
import { listNotifications, type NotificationRow } from "@/lib/notifications";
import { getFeatureAccess, type FeatureAccess } from "@/lib/entitlements";
import { getIntakeConfig, getOrCreateForwarding, loadSenders } from "@/lib/email-intake-data";
import { acceptedSites, gmailFilterFrom, type MyForwarding } from "@/lib/email-intake-model";
import { leadPracticeFor } from "@/lib/mock-interviews/data";
import { leadReadiness, type WorkspacePractice } from "@/lib/lead-practice";
import type {
  LeadAutoAction,
  AiSettings,
  Contact,
  FitScore,
  GoogleConnection,
  JobLead,
  JobLeadDetail,
  LeadSource,
  OutreachMessage,
  Profile,
  Reminder,
  Resume,
  Task,
} from "@/lib/types";

export interface GmailConfigData {
  senders: string[];
  label: string;
  subjectKeywords: string;
  lookbackDays: number;
  connected: boolean;
}

export interface GmailSyncStatus {
  lastSyncedAt: string | null; // ISO
  lastRunAt: string | null; // ISO
  lastError: string | null;
  /** Set while the user has paused syncing (ISO); null = active. */
  pausedAt: string | null;
}

export interface IngestError {
  id: string;
  messageId: string;
  reason: string;
  rawExcerpt: string | null;
  createdAt: string; // ISO
}

/** Date/timestamp → "YYYY-MM-DD". */
function ymd(d: Date | string | null): string | null {
  if (d == null) return null;
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toISOString().slice(0, 10);
}

export interface WorkspaceData {
  /** Premium features this user's plan includes (server-decided). */
  features: FeatureAccess;
  leads: JobLead[];
  details: Record<string, JobLeadDetail>;
  contacts: Contact[];
  outreach: OutreachMessage[];
  reminders: Reminder[];
  autoActions: LeadAutoAction[];
  tasks: Task[];
  resumes: Resume[];
  defaultResumeId: string | null;
  reminderIntervalDays: number;
  staleLeadDays: number;
  autoStatus: boolean;
  /** Settings → Notifications: promotional messages turned off. */
  promoOptOut: boolean;
  maxFollowUps: number;
  leadRules: LeadRules;
  profile: Profile;
  google: GoogleConnection;
  aiSettings: AiSettings;
  gmailConfig: GmailConfigData;
  syncIntervalHours: number;
  gmailSync: GmailSyncStatus;
  ingestErrors: IngestError[];
  aiPrompts: { summary: string; draft: string; score: string };
  /** Cached fit scores keyed by fitScoreKey(leadId, resumeId). */
  fitScores: Record<string, FitScore>;
  /** Persistent notifications (newest first) for the dashboard bell. */
  notifications: NotificationRow[];
  /** Email intake: the admin switches + this user's forwarding address. */
  intake: WorkspaceIntake;
  /** Practice interviews by lead (empty while AI interviews are Coming soon). */
  practice: WorkspacePractice;
}

export interface WorkspaceIntake {
  gmailOAuthEnabled: boolean;
  forwardingEnabled: boolean;
  forwarding: MyForwarding;
  /** Exact text for Gmail's filter "From" box (from the enabled allowed senders). */
  filterFrom: string;
  /** Sites those senders belong to, e.g. ["linkedin.com"]. */
  acceptedSites: string[];
}

/** The admin switches + this user's forwarding address (created on first load,
 *  so it's ready to copy on the first visit). */
async function loadIntake(userId: string): Promise<WorkspaceIntake> {
  const [config, forwarding, senders] = await Promise.all([
    getIntakeConfig(),
    getOrCreateForwarding(userId),
    loadSenders(),
  ]);
  return {
    gmailOAuthEnabled: config.gmailOAuthEnabled,
    forwardingEnabled: config.forwardingEnabled,
    forwarding,
    filterFrom: gmailFilterFrom(senders),
    acceptedSites: acceptedSites(senders),
  };
}

/** Everything the dashboard needs for one user, in UI-ready shapes. */
export async function loadWorkspace(userId: string): Promise<WorkspaceData> {
  const [
    leadRows,
    detailRows,
    contactRows,
    outreachRows,
    reminderRows,
    autoActionRows,
    taskRows,
    resumeRows,
    settingsRow,
    gmailRow,
    userRow,
    googleAccountRows,
    syncStateRows,
    errorRows,
    fitScoreRows,
    notificationRows,
    practice,
  ] = await Promise.all([
    db.select().from(leadsT).where(eq(leadsT.userId, userId)),
    db.select().from(detailsT).where(eq(detailsT.userId, userId)),
    db
      .select()
      .from(contactsT)
      .where(eq(contactsT.userId, userId))
      .orderBy(desc(contactsT.addedAt)),
    db
      .select()
      .from(outreachT)
      .where(eq(outreachT.userId, userId))
      .orderBy(desc(outreachT.createdAt)),
    db.select().from(remindersT).where(eq(remindersT.userId, userId)),
    db.select().from(leadAutoActions).where(eq(leadAutoActions.userId, userId)),
    db.select().from(tasksT).where(eq(tasksT.userId, userId)),
    db
      .select()
      .from(resumesT)
      .where(eq(resumesT.userId, userId))
      .orderBy(asc(resumesT.createdAt)),
    db.select().from(settingsT).where(eq(settingsT.userId, userId)).limit(1),
    db.select().from(gmailConfigT).where(eq(gmailConfigT.userId, userId)).limit(1),
    db.select().from(userT).where(eq(userT.id, userId)).limit(1),
    db
      .select({ accountId: accountT.accountId })
      .from(accountT)
      .where(and(eq(accountT.userId, userId), eq(accountT.providerId, "google")))
      .limit(1),
    db.select().from(syncStateT).where(eq(syncStateT.userId, userId)).limit(1),
    db
      .select()
      .from(errorsT)
      .where(eq(errorsT.userId, userId))
      .orderBy(desc(errorsT.createdAt))
      .limit(20),
    db.select().from(fitScoresT).where(eq(fitScoresT.userId, userId)),
    listNotifications(userId),
    leadPracticeFor(userId),
  ]);

  // Per-lead derived fields (contactCount, hasDueReminder) — computed in JS
  // since we already hold every row.
  const contactCountByLead = new Map<string, number>();
  for (const c of contactRows)
    contactCountByLead.set(c.leadId, (contactCountByLead.get(c.leadId) ?? 0) + 1);
  const dueByLead = new Set(
    reminderRows.filter((r) => r.outcome === "pending").map((r) => r.leadId),
  );
  // Drafts don't count: nothing has reached anyone until it's marked sent.
  const outreachByLead = new Set(
    outreachRows.filter((m) => m.status === "sent").map((m) => m.leadId),
  );

  const leads: JobLead[] = leadRows.map((l) => ({
    id: l.id,
    title: l.title,
    company: l.company,
    location: l.location,
    remote: l.remote,
    tags: l.tags,
    postedRelative: l.postedRelative,
    canonicalJobUrl: l.canonicalJobUrl,
    linkedinJobId: l.linkedinJobId,
    status: l.status,
    closeOutcome: l.closeOutcome,
    source: l.source as LeadSource,
    origin: l.origin,
    topChoice: l.topChoice,
    capturedAt: ymd(l.capturedAt)!,
    lastActiveAt: ymd(l.updatedAt > l.capturedAt ? l.updatedAt : l.capturedAt)!,
    contactCount: contactCountByLead.get(l.id) ?? 0,
    hasDueReminder: dueByLead.has(l.id),
    hasOutreach: outreachByLead.has(l.id),
    practiced: leadReadiness(practice.byLead[l.id]).practiced > 0,
    interviewAt: l.interviewAt ? l.interviewAt.toISOString() : null,
    resumeId: l.resumeId,
  }));

  const details: Record<string, JobLeadDetail> = {};
  for (const d of detailRows) {
    details[d.leadId] = {
      leadId: d.leadId,
      jdText: d.jdText,
      aiSummary: d.aiSummary,
      notes: d.notes,
      salaryInsight: d.salaryInsight ?? null,
    };
  }

  const contacts: Contact[] = contactRows.map((c) => ({
    id: c.id,
    leadId: c.leadId,
    name: c.name,
    title: c.title,
    linkedinUrl: c.linkedinUrl,
    connectionType: c.connectionType,
    aiParsed: c.aiParsed,
    addedAt: ymd(c.addedAt)!,
  }));

  const outreach: OutreachMessage[] = outreachRows.map((m) => ({
    id: m.id,
    leadId: m.leadId,
    contactId: m.contactId,
    kind: m.kind,
    channel: m.channel,
    status: m.status,
    draftBody: m.draftBody,
    sentBody: m.sentBody,
    resumeId: m.resumeId,
    createdAt: ymd(m.createdAt)!,
    sentAt: ymd(m.sentAt),
  }));

  // Lookups for explaining why each reminder exists.
  const outreachById = new Map(outreachRows.map((m) => [m.id, m]));
  const contactById = new Map(contactRows.map((c) => [c.id, c]));
  const reminderReason = (r: (typeof reminderRows)[number]): string | undefined => {
    if (r.manual) return r.label ?? undefined;
    if (r.outreachMessageId) {
      const m = outreachById.get(r.outreachMessageId);
      if (m) {
        const kind = OUTREACH_KIND_LABELS[m.kind].toLowerCase();
        const c = m.contactId ? contactById.get(m.contactId) : undefined;
        return c
          ? `Follow-up on your ${kind} to ${c.name}`
          : `Follow-up on your ${kind}`;
      }
    }
    return undefined;
  };

  const reminders: Reminder[] = reminderRows.map((r) => ({
    id: r.id,
    outreachMessageId: r.outreachMessageId,
    leadId: r.leadId,
    sequence: r.sequence,
    dueDate: r.dueDate,
    outcome: r.outcome,
    label: r.label ?? undefined,
    manual: r.manual,
    reason: reminderReason(r),
  }));

  const tasks: Task[] = taskRows.map((t) => ({
    id: t.id,
    jobId: t.jobId,
    reminderId: t.reminderId,
    title: t.title,
    kind: t.kind,
    dueDate: t.dueDate,
    status: t.status,
    createdAt: ymd(t.createdAt)!,
    completedAt: ymd(t.completedAt),
  }));

  const resumes: Resume[] = resumeRows.map((r) => ({
    id: r.id,
    label: r.label,
    fileName: r.fileName,
    fileType: r.fileType,
    sizeKb: r.sizeKb,
    updatedAt: ymd(r.updatedAt)!,
    isDefault: r.isDefault,
    hasText: !!(r.resumeText && r.resumeText.trim()),
  }));

  const fitScores: Record<string, FitScore> = {};
  for (const f of fitScoreRows) {
    fitScores[fitScoreKey(f.leadId, f.resumeId)] = {
      score: f.score,
      rationale: f.rationale,
    };
  }

  const settings = settingsRow[0];
  const gmail = gmailRow[0];
  const u = userRow[0];

  // The user's current plan (name + accent) for the plan badge.
  let plan: Profile["plan"] = null;
  if (u?.planId) {
    const [p] = await db
      .select({ name: plansT.name, accent: plansT.accent })
      .from(plansT)
      .where(eq(plansT.id, u.planId))
      .limit(1);
    if (p) plan = { name: p.name, accent: p.accent };
  }

  const profile: Profile = {
    name: u?.name ?? "",
    email: u?.email ?? "",
    mobile: u?.mobile ?? "",
    country: u?.country ?? "",
    plan,
  };

  // "Connected" means a Google account is linked for this user (its refresh
  // token powers the Gmail sync). Login is separate (email+password).
  const googleLinked = googleAccountRows.length > 0;
  const google: GoogleConnection = {
    connected: googleLinked,
    email: googleLinked ? (u?.email ?? null) : null,
    scope: "gmail.readonly",
    configured:
      !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET,
  };

  const aiSettings: AiSettings = {
    provider: settings?.aiProvider ?? "openai",
    model: settings?.aiModel ?? "",
    keyConfigured: !!settings?.aiKeyCiphertext,
    keyLast4: settings?.aiKeyLast4 ?? null,
  };

  const gmailConfig: GmailConfigData = {
    senders: gmail?.senders ?? [],
    label: gmail?.label ?? "",
    subjectKeywords: gmail?.subjectKeywords ?? "",
    lookbackDays: gmail?.lookbackDays ?? 30,
    connected: gmail?.connected ?? false,
  };

  const ss = syncStateRows[0];
  const gmailSync: GmailSyncStatus = {
    lastSyncedAt: ss?.lastSyncedAt ? ss.lastSyncedAt.toISOString() : null,
    lastRunAt: ss?.lastRunAt ? ss.lastRunAt.toISOString() : null,
    lastError: ss?.lastError ?? null,
    pausedAt: gmail?.syncPausedAt ? gmail.syncPausedAt.toISOString() : null,
  };

  const ingestErrors: IngestError[] = errorRows.map((e) => ({
    id: e.id,
    messageId: e.messageId,
    reason: e.reason,
    rawExcerpt: e.rawExcerpt,
    createdAt: e.createdAt.toISOString(),
  }));

  const autoActions: LeadAutoAction[] = autoActionRows.map((a) => ({
    id: a.id,
    leadId: a.leadId,
    rule: a.rule,
    fromStatus: a.fromStatus,
    toStatus: a.toStatus,
    reason: a.reason,
    createdAt: a.createdAt.toISOString(),
    date: ymd(a.createdAt)!,
    undone: a.undoneAt !== null,
    cleared: a.clearedAt !== null,
  }));

  return {
    leads,
    details,
    contacts,
    outreach,
    reminders,
    autoActions,
    tasks,
    resumes,
    defaultResumeId: settings?.defaultResumeId ?? resumes.find((r) => r.isDefault)?.id ?? null,
    reminderIntervalDays: settings?.reminderIntervalDays ?? 3,
    staleLeadDays: settings?.staleLeadDays ?? 14,
    autoStatus: settings?.autoStatus ?? true,
    promoOptOut: settings?.promoOptOut ?? false,
    maxFollowUps: settings?.maxFollowUps ?? 2,
    leadRules: normalizeLeadRules(settings?.leadRules),
    profile,
    google,
    aiSettings,
    gmailConfig,
    syncIntervalHours: settings?.syncIntervalHours ?? 24,
    gmailSync,
    features: await getFeatureAccess(userId),
    intake: await loadIntake(userId),
    ingestErrors,
    aiPrompts: {
      summary: settings?.promptSummary ?? "",
      draft: settings?.promptDraft ?? "",
      score: settings?.promptScore ?? "",
    },
    fitScores,
    notifications: notificationRows,
    practice,
  };
}

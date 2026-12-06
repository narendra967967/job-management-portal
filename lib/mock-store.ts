"use client";

// Client workspace store — now DB-backed (the name is legacy; a rename is a
// later cleanup). It holds the current user's data, hydrated once from the
// server (via WorkspaceProvider using loadWorkspace), and exposes:
//   - selector hooks the UI reads (useLeads, useContactsForLead, useTodos, …)
//   - async mutations that call Server Actions then re-read the workspace so the
//     UI reflects the persisted truth. All jobs↔reminders↔tasks cascade logic
//     lives server-side in actions/data.ts now.
//
// Multi-user safety: the module-level state below is BROWSER-only (one tab =
// one signed-in user). On the server it is never written — each request renders
// from its own data via ServerWorkspaceContext (see useWs / WorkspaceProvider),
// so one user's render can never read another user's workspace.

import { createContext, createElement, useContext, useSyncExternalStore } from "react";
import {
  addContactAction,
  addReminderManualAction,
  completeTaskAction,
  createLeadAction,
  updateLeadAction,
  deleteContactAction,
  deleteLeadsAction,
  bulkSetLeadStatusAction,
  undoBulkLeadStatusAction,
  deleteReminderAction,
  getWorkspace,
  markSentAction,
  setLeadStatusAction,
  setInterviewDateAction,
  setLeadResumeAction,
  setLeadTopChoiceAction,
  undoAutoActionAction,
  undoAutoStatusAction,
  setReminderOutcomeAction,
  snoozeReminderAction,
  updateContactAction,
} from "@/actions/data";
import {
  clearIngestErrorsAction,
  deleteResumeAction,
  disconnectGoogleAction,
  getResumeFileAction,
  getResumeTextAction,
  uploadResumeAction,
  renameResumeAction,
  setDefaultResumeAction,
  updateFollowUpsAction,
  setPromoOptOutAction,
  updateAiPromptsAction,
  updateGmailConfigAction,
  updateProfileAction,
  updateResumeTextAction,
  updateSyncIntervalAction,
} from "@/actions/settings";
import { setSyncPausedAction, syncMyGmailAction } from "@/actions/gmail-sync";
import { generateSalaryInsightAction } from "@/actions/salary";
import { saveJdAction, summarizeJdAction, scoreFitAction } from "@/actions/ai";
import { markNotificationsReadAction } from "@/actions/notifications";
import { toast } from "@/components/ui/toast";
import type { SyncResult } from "@/lib/gmail-sync";
import type { GmailSyncStatus, IngestError } from "@/lib/queries";
import { contactPersonKey, isJobOpen, fitScoreKey, OPEN_LEAD_STATUSES, staleWarning, type StaleWarning } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";
import { useMounted } from "@/lib/use-mounted";
import {
  CLOSE_OUTCOME_LABELS,
  LEAD_STATUS_LABELS,
  OUTREACH_KIND_LABELS,
  REMINDER_OUTCOME_LABELS,
} from "@/lib/types";
import type {
  CloseOutcome,
  ConnectionType,
  Contact,
  FitScore,
  GoogleConnection,
  JobLead,
  JobLeadDetail,
  LeadStatus,
  OutreachKind,
  OutreachMessage,
  Profile,
  LeadAutoAction,
  Reminder,
  ReminderOutcome,
  Resume,
  Task,
} from "@/lib/types";
import type { GmailConfigData, WorkspaceData, WorkspaceIntake } from "@/lib/queries";
import { DEFAULT_LEAD_RULES, type LeadRules } from "@/lib/lead-rules-model";
import { NO_PRACTICE, practiceHref, type LeadPracticeRun, type WorkspacePractice } from "@/lib/lead-practice";
import type { MyForwardingState } from "@/actions/email-intake";

export interface AppSettings {
  reminderIntervalDays: number;
  staleLeadDays: number;
  /** Move lead status forward automatically from the user's actions (#14). */
  autoStatus: boolean;
  /** Follow-ups auto-scheduled after the first one (FR-5.4), 0–5. */
  maxFollowUps: number;
  /** Per-user automatic lead rules. */
  leadRules: LeadRules;
}

/* ---------------- state ---------------- */

let leads: JobLead[] = [];
let details: Record<string, JobLeadDetail> = {};
let contacts: Contact[] = [];
let outreach: OutreachMessage[] = [];
let reminders: Reminder[] = [];
let autoActions: LeadAutoAction[] = [];
let tasks: Task[] = [];
let resumes: Resume[] = [];
let defaultResumeId = "";
let features: WorkspaceData["features"] = {
  notes: false,
  salaryInsight: false,
  atsCheck: false,
  customPrompts: false,
  aiDrafts: false,
  aiEmailReading: false,
  prioritySupport: false,
};
let appSettings: AppSettings = {
  reminderIntervalDays: 3,
  staleLeadDays: 14,
  autoStatus: true,
  maxFollowUps: 2,
  leadRules: DEFAULT_LEAD_RULES,
};
let profile: Profile = { name: "", email: "", mobile: "", country: "", plan: null };
let google: GoogleConnection = {
  connected: false,
  email: null,
  scope: "gmail.readonly",
  configured: false,
};
let gmailConfig: GmailConfigData = {
  senders: [],
  label: "",
  subjectKeywords: "",
  lookbackDays: 30,
  connected: false,
};
let syncIntervalHours = 24;
let gmailSync: GmailSyncStatus = { lastSyncedAt: null, lastRunAt: null, lastError: null, pausedAt: null };
let ingestErrors: IngestError[] = [];
let aiPrompts = { summary: "", draft: "", score: "" };
let fitScores: Record<string, FitScore> = {};
let storedNotifications: WorkspaceData["notifications"] = [];
let promoOptOut = false;
let intake: WorkspaceIntake = {
  gmailOAuthEnabled: true,
  forwardingEnabled: true,
  forwarding: {
    address: "",
    enabled: true,
    gmailCode: null,
    gmailConfirmUrl: null,
    gmailConfirmFrom: null,
    gmailConfirmText: null,
    gmailCodeAt: null,
    confirmedAt: null,
    firstReceivedAt: null,
    lastReceivedAt: null,
  },
  filterFrom: "",
  acceptedSites: [],
};
let practice: WorkspacePractice = NO_PRACTICE;
let hydrated = false;

const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The store's shape, derived from the server workspace (one place for the
 *  mapping, used by both the browser store and per-request server renders). */
function stateFrom(data: WorkspaceData) {
  return {
    leads: data.leads,
    details: data.details,
    contacts: data.contacts,
    outreach: data.outreach,
    reminders: data.reminders,
    autoActions: data.autoActions,
    tasks: data.tasks,
    resumes: data.resumes,
    defaultResumeId:
      data.defaultResumeId ?? data.resumes.find((r) => r.isDefault)?.id ?? "",
    appSettings: {
      reminderIntervalDays: data.reminderIntervalDays,
      staleLeadDays: data.staleLeadDays,
      autoStatus: data.autoStatus,
      maxFollowUps: data.maxFollowUps,
      leadRules: data.leadRules,
    } as AppSettings,
    profile: data.profile,
    google: data.google,
    gmailConfig: data.gmailConfig,
    syncIntervalHours: data.syncIntervalHours,
    gmailSync: data.gmailSync,
    features: data.features,
    ingestErrors: data.ingestErrors,
    aiPrompts: data.aiPrompts,
    fitScores: data.fitScores,
    storedNotifications: data.notifications,
    promoOptOut: data.promoOptOut,
    intake: data.intake,
    practice: data.practice,
  };
}
type StoreState = ReturnType<typeof stateFrom>;

function apply(data: WorkspaceData) {
  const st = stateFrom(data);
  leads = st.leads;
  details = st.details;
  contacts = st.contacts;
  outreach = st.outreach;
  reminders = st.reminders;
  autoActions = st.autoActions;
  tasks = st.tasks;
  resumes = st.resumes;
  defaultResumeId = st.defaultResumeId;
  appSettings = st.appSettings;
  profile = st.profile;
  google = st.google;
  gmailConfig = st.gmailConfig;
  syncIntervalHours = st.syncIntervalHours;
  gmailSync = st.gmailSync;
  features = st.features;
  ingestErrors = st.ingestErrors;
  aiPrompts = st.aiPrompts;
  fitScores = st.fitScores;
  storedNotifications = st.storedNotifications;
  promoOptOut = st.promoOptOut;
  intake = st.intake;
  practice = st.practice;
}

/** Per-request workspace for server renders (and the browser's hydration pass,
 *  which must match the server HTML). Provided by WorkspaceProvider. */
const ServerWorkspaceContext = createContext<StoreState | null>(null);
const stateCache = new WeakMap<WorkspaceData, StoreState>();

/** Wraps the dashboard so every render reads THIS request's workspace. */
export function ServerWorkspace({ data, children }: { data: WorkspaceData; children: React.ReactNode }) {
  let st = stateCache.get(data);
  if (!st) {
    st = stateFrom(data);
    stateCache.set(data, st);
  }
  return createElement(ServerWorkspaceContext.Provider, { value: st }, children);
}

/** Read one slice: the live browser store after hydration, the request's own
 *  data on the server and during hydration. */
function useWs<K extends keyof StoreState>(key: K, get: () => StoreState[K]): StoreState[K] {
  const srv = useContext(ServerWorkspaceContext);
  return useSyncExternalStore(subscribe, get, () => (srv ? srv[key] : get()));
}

/** Called by WorkspaceProvider during render. Browser only: fill the store once
 *  (later navigations / refreshes must not be clobbered by the stale initial
 *  payload). On the server the shared module state is never written — server
 *  renders read their own request's data through ServerWorkspace. */
export function hydrateWorkspace(data: WorkspaceData) {
  if (typeof window === "undefined") return;
  if (!hydrated) {
    apply(data);
    hydrated = true;
  }
}

/** Re-read the persisted workspace after a mutation and notify subscribers. */
async function refresh() {
  const data = await getWorkspace();
  apply(data);
  emit();
}

/** Pull fresh data for changes made outside this tab — leads from forwarded
 *  emails or the AI reader, other devices. Used by WorkspaceRefresher. */
export const refreshWorkspace = refresh;

/* ---------------- reads ---------------- */

const getLeads = () => leads;
const getDetails = () => details;
const getContacts = () => contacts;
const getOutreach = () => outreach;
const getReminders = () => reminders;
const getAutoActions = () => autoActions;
const getTasks = () => tasks;
const getStoredNotifications = () => storedNotifications;

const getIntake = () => intake;
/** Admin email-intake switches + this user's forwarding address/progress. */
export function useIntake(): WorkspaceIntake {
  return useWs("intake", getIntake);
}
/** Apply a fresh forwarding state (after polling, reset or confirm) without a
 *  full workspace refresh. */
export function setForwardingState(state: MyForwardingState) {
  intake = { ...intake, forwardingEnabled: state.forwardingEnabled, forwarding: state.forwarding };
  emit();
}

const getFeatures = () => features;
/** Premium features the user's plan includes (mirrors the server's decision). */
export function useFeatures(): WorkspaceData["features"] {
  return useWs("features", getFeatures);
}

export function useLeads(): JobLead[] {
  return useWs("leads", getLeads);
}

const getPractice = () => practice;
/** Practice interviews by lead, and whether AI interviews are open at all. */
export function usePractice(): WorkspacePractice {
  return useWs("practice", getPractice);
}
const NO_RUNS: LeadPracticeRun[] = [];
/** One lead's practices, newest first. */
export function useLeadPractice(leadId: string): LeadPracticeRun[] {
  return usePractice().byLead[leadId] ?? NO_RUNS;
}

/* Moving a lead to Interview by hand asks, every time (owner, November 24,
   2026), when the interview is and, while AI interviews are open, whether to
   practice now. The host dialog (mounted in the dashboard layout) registers here. */
type InterviewPrompt = (lead: JobLead) => void;
let interviewPrompt: InterviewPrompt | null = null;
export function setInterviewPromptHost(fn: InterviewPrompt | null) {
  interviewPrompt = fn;
}
function useStoredNotifications(): WorkspaceData["notifications"] {
  return useWs("storedNotifications", getStoredNotifications);
}
const getPromoOptOut = () => promoOptOut;
/** Settings → Notifications: promotional messages turned off. */
export function usePromoOptOut(): [boolean, (optOut: boolean) => void] {
  const value = useWs("promoOptOut", getPromoOptOut);
  const set = (optOut: boolean) => {
    promoOptOut = optOut;
    emit();
    void (async () => {
      await setPromoOptOutAction(optOut);
      await refresh();
    })();
  };
  return [value, set];
}
/** All automatic status changes, for the card messages and Timeline. */
export function useAutoActions(): LeadAutoAction[] {
  return useWs("autoActions", getAutoActions);
}
export function useLead(id: string): JobLead | undefined {
  return useLeads().find((l) => l.id === id);
}
export function useLeadDetail(id: string): JobLeadDetail | undefined {
  return useWs("details", getDetails)[id];
}
export function useContacts(): Contact[] {
  return useWs("contacts", getContacts);
}
export function useContactsForLead(leadId: string): Contact[] {
  return useContacts().filter((c) => c.leadId === leadId);
}
export function useOutreach(): OutreachMessage[] {
  return useWs("outreach", getOutreach);
}
export function useOutreachForLead(leadId: string): OutreachMessage[] {
  return useOutreach().filter((m) => m.leadId === leadId);
}
export function useReminders(): Reminder[] {
  return useWs("reminders", getReminders);
}
export function useRemindersForLead(leadId: string): Reminder[] {
  return useReminders().filter((r) => r.leadId === leadId);
}
export function useTasks(): Task[] {
  return useWs("tasks", getTasks);
}

/** Current lead by id (non-hook), for use inside other selectors. */
function findLead(leadId: string): JobLead | undefined {
  return leads.find((l) => l.id === leadId);
}
export function getStatus(leadId: string): LeadStatus {
  return findLead(leadId)?.status ?? "new";
}

/** Live status for one lead. */
export function useLeadStatus(leadId: string): {
  status: LeadStatus;
  closeOutcome: CloseOutcome | null;
} {
  const lead = useLead(leadId);
  return {
    status: lead?.status ?? "new",
    closeOutcome: lead?.closeOutcome ?? null,
  };
}

/* ---------------- mutations (persist, then refresh) ---------------- */

/** Friendly toast message for a status change. */
function statusToast(status: LeadStatus, outcome: CloseOutcome | null) {
  if (status === "discarded") return toast.success("Lead discarded", "Moved to Archive.");
  if (status === "closed")
    return toast.success(
      "Lead closed",
      outcome ? CLOSE_OUTCOME_LABELS[outcome] : undefined,
    );
  return toast.success("Status updated", `Marked as ${LEAD_STATUS_LABELS[status]}.`);
}

/** Shape returned by actions that may move a lead's status automatically. */
interface AutoStatusChange {
  leadId: string;
  from: LeadStatus;
  to: LeadStatus;
}

/** Put a lead back after a move, from a toast's Undo button. */
async function undoStatusChange({ leadId, from, to }: AutoStatusChange) {
  try {
    await undoAutoStatusAction(leadId, from, to);
    await refresh();
    toast.success(`Back to ${LEAD_STATUS_LABELS[from]}`);
  } catch (e) {
    toast.error("Couldn't undo", e instanceof Error ? e.message : undefined);
  }
}

/** Tell the user a lead moved on its own, with an Undo button (#14). */
function announceAutoStatus(change: AutoStatusChange | null | undefined) {
  if (!change) return;
  const lead = findLead(change.leadId);
  toast.info(
    `Moved to ${LEAD_STATUS_LABELS[change.to]}`,
    lead ? `${lead.title} · ${lead.company}` : undefined,
    {
      label: "Undo",
      onClick: () => void undoStatusChange(change),
    },
  );
}

export async function setLeadStatus(
  leadId: string,
  status: LeadStatus,
  closeOutcome: CloseOutcome | null = null,
) {
  const original = findLead(leadId);
  const before = original?.status;
  // Show the move straight away (a card dropped on the board stays where it
  // was dropped); the save runs behind it, and a failed save puts it back.
  if (original) {
    leads = leads.map((l) => (l.id === leadId ? { ...l, status, closeOutcome: status === "closed" ? closeOutcome : null } : l));
    emit();
  }
  try {
    await setLeadStatusAction(leadId, status, closeOutcome, viewerTimeZone());
    await refresh();
    const lead = findLead(leadId);
    if (status === "interview" && before !== "interview" && lead && interviewPrompt) interviewPrompt(lead);
    else statusToast(status, closeOutcome);
  } catch (e) {
    if (original) {
      leads = leads.map((l) => (l.id === leadId ? original : l));
      emit();
    }
    toast.error("Couldn't move the lead", e instanceof Error ? e.message : "It's back where it was.");
  }
}

/** Discard from a card in one tap; the toast's Undo puts it back. */
/** Set or clear when the real interview is. Returns whether it saved. */
export async function setInterviewDate(leadId: string, at: string | null): Promise<boolean> {
  try {
    await setInterviewDateAction({ leadId, at, timeZone: viewerTimeZone() });
    await refresh();
    toast.success(at ? "Interview date saved" : "Interview date removed");
    return true;
  } catch (e) {
    toast.error("Couldn't save the date", e instanceof Error ? e.message : undefined);
    return false;
  }
}

export async function discardLead(leadId: string, from: LeadStatus) {
  try {
    await setLeadStatusAction(leadId, "discarded", null);
    await refresh();
    toast.success("Lead discarded", "Moved to Archive.", {
      label: "Undo",
      onClick: () => void undoStatusChange({ leadId, from, to: "discarded" }),
    });
  } catch (e) {
    toast.error("Couldn't update lead", e instanceof Error ? e.message : undefined);
  }
}

/** The moves the Select bar offers. */
export type BulkMove = "shortlisted" | "discarded" | "closed";

const BULK_DONE: Record<BulkMove, (n: number) => string> = {
  shortlisted: (n) => (n === 1 ? "1 lead shortlisted" : `${n} leads shortlisted`),
  discarded: (n) => (n === 1 ? "1 lead discarded" : `${n} leads discarded`),
  closed: (n) => (n === 1 ? "1 lead closed" : `${n} leads closed`),
};

/**
 * Move many leads at once (Select bar on Leads and the board). Sends them in
 * batches of 500, then one toast with Undo for the lot. Resolves true when at
 * least one lead moved.
 */
export async function bulkSetLeadStatus(
  ids: string[],
  status: BulkMove,
  closeOutcome: CloseOutcome | null = null,
): Promise<boolean> {
  if (ids.length === 0) return false;
  const moved: { leadId: string; from: LeadStatus }[] = [];
  let skipped = 0;
  try {
    for (let i = 0; i < ids.length; i += 500) {
      const res = await bulkSetLeadStatusAction({ ids: ids.slice(i, i + 500), status, closeOutcome });
      moved.push(...res.moved);
      skipped += res.skipped;
    }
  } catch (e) {
    toast.error("Couldn't move the leads", e instanceof Error ? e.message : undefined);
  }
  await refresh();
  if (moved.length === 0) {
    if (skipped > 0)
      toast.info(
        "Nothing to move",
        status === "shortlisted" ? "Only New leads can be shortlisted this way." : "Those leads are already closed or discarded.",
      );
    return false;
  }
  const note = [
    status === "discarded" ? "Moved to Archive." : status === "closed" && closeOutcome ? CLOSE_OUTCOME_LABELS[closeOutcome] + "." : "",
    skipped > 0 ? `${skipped} skipped (${status === "shortlisted" ? "not New" : "already closed or discarded"}).` : "",
  ]
    .filter(Boolean)
    .join(" ");
  toast.success(BULK_DONE[status](moved.length), note || undefined, {
    label: "Undo",
    onClick: () => void undoBulk(status, moved),
  });
  return true;
}

async function undoBulk(to: BulkMove, moves: { leadId: string; from: LeadStatus }[]) {
  try {
    for (let i = 0; i < moves.length; i += 500) {
      await undoBulkLeadStatusAction({ to, moves: moves.slice(i, i + 500) });
    }
    await refresh();
    toast.success(moves.length === 1 ? "Lead put back" : `${moves.length} leads put back`);
  } catch (e) {
    toast.error("Couldn't undo", e instanceof Error ? e.message : undefined);
  }
}

/** Undo a move from a card's automatic message. */
export async function undoAutoAction(id: string, from: LeadStatus) {
  try {
    await undoAutoActionAction(id);
    await refresh();
    toast.success(`Back to ${LEAD_STATUS_LABELS[from]}`);
  } catch (e) {
    toast.error("Couldn't undo", e instanceof Error ? e.message : undefined);
  }
}

/** Ask AI for a salary estimate for this job (premium); saved on the job. */
export async function generateSalaryInsight(leadId: string) {
  const res = await generateSalaryInsightAction(leadId);
  if (res.ok) await refresh();
  return res;
}

/** Remember the resume picked for a lead. Shown at once; saved quietly. */
export async function setLeadResume(leadId: string, resumeId: string | null) {
  const lead = findLead(leadId);
  if (!lead || lead.resumeId === resumeId) return;
  const before = lead.resumeId;
  leads = leads.map((l) => (l.id === leadId ? { ...l, resumeId } : l));
  emit();
  try {
    await setLeadResumeAction({ leadId, resumeId });
  } catch (e) {
    leads = leads.map((l) => (l.id === leadId ? { ...l, resumeId: before } : l));
    emit();
    toast.error("Couldn't save the resume for this lead", e instanceof Error ? e.message : undefined);
  }
}

/** Star / unstar a lead as a Top Choice. */
export async function setLeadTopChoice(leadId: string, topChoice: boolean) {
  try {
    const { autoStatus } = await setLeadTopChoiceAction(leadId, topChoice);
    await refresh();
    toast.success(topChoice ? "Marked as Top Choice" : "Removed from Top Choices");
    announceAutoStatus(autoStatus);
  } catch (e) {
    toast.error("Couldn't update lead", e instanceof Error ? e.message : undefined);
  }
}

/** Create a lead manually (Add-lead modal); refreshes on success so the new
 *  lead appears. Returns the action result so the dialog can surface errors. */
export async function createLead(input: {
  title: string;
  company: string;
  location: string;
  remote: boolean;
  jobUrl: string;
  status: LeadStatus;
  tags: string[];
  jdText: string;
  topChoice?: boolean;
  contact?: {
    name: string;
    title: string;
    linkedinUrl: string;
    connectionType: ConnectionType;
  };
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const res = await createLeadAction(input);
  if (res.ok) await refresh();
  return res;
}

/** Edit a lead's core fields + job description. Refreshes on success; returns the
 *  result so the dialog can surface validation / duplicate-URL errors. */
export async function updateLead(
  leadId: string,
  input: {
    title: string;
    company: string;
    location: string;
    remote: boolean;
    jobUrl: string;
    status: LeadStatus;
    tags: string[];
    jdText: string;
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await updateLeadAction(leadId, input);
  if (res.ok) await refresh();
  return res;
}

/** Permanently delete one or more leads (Archive trash). */
export async function deleteLeads(ids: string[]) {
  if (ids.length === 0) return;
  try {
    await deleteLeadsAction(ids);
    await refresh();
    toast.success(
      ids.length === 1 ? "Lead deleted" : `${ids.length} leads deleted`,
      "This can't be undone.",
    );
  } catch (e) {
    toast.error("Couldn't delete", e instanceof Error ? e.message : undefined);
  }
}

export async function addContact(input: {
  leadId: string;
  name: string;
  title: string;
  linkedinUrl: string;
  connectionType: ConnectionType;
  aiParsed: boolean;
}) {
  try {
    const { autoStatus } = await addContactAction(input);
    await refresh();
    toast.success("Contact added", input.name);
    announceAutoStatus(autoStatus);
  } catch (e) {
    toast.error("Couldn't add contact", e instanceof Error ? e.message : undefined);
  }
}

export async function updateContact(
  id: string,
  patch: {
    name: string;
    title: string;
    linkedinUrl: string;
    connectionType: ConnectionType;
  },
) {
  try {
    await updateContactAction(id, patch);
    await refresh();
    toast.success("Contact updated", patch.name);
  } catch (e) {
    toast.error("Couldn't update contact", e instanceof Error ? e.message : undefined);
  }
}

export async function deleteContact(id: string) {
  try {
    await deleteContactAction(id);
    await refresh();
    toast.success("Contact removed");
  } catch (e) {
    toast.error("Couldn't remove contact", e instanceof Error ? e.message : undefined);
  }
}

/** The browser's IANA time zone. Sent with reminder actions so the server can
 *  store a follow-up task's due date as the user's local calendar day. */
function viewerTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Mark a drafted message sent + schedule the follow-up reminder/task. The
 *  follow-up interval is read from saved settings server-side. */
export async function markSent(input: {
  leadId: string;
  contactId: string;
  kind: OutreachKind;
  channel: string;
  draftBody: string;
}) {
  try {
    const { autoStatus } = await markSentAction({ ...input, timeZone: viewerTimeZone() });
    await refresh();
    toast.success("Message marked as sent", "Follow-up reminder scheduled.");
    announceAutoStatus(autoStatus);
  } catch (e) {
    toast.error("Couldn't mark as sent", e instanceof Error ? e.message : undefined);
  }
}

export async function addReminderManual(input: {
  leadId: string;
  dueDate: string;
  label: string;
  outreachMessageId: string | null;
}) {
  try {
    await addReminderManualAction({ ...input, timeZone: viewerTimeZone() });
    await refresh();
    toast.success("Reminder added");
  } catch (e) {
    toast.error("Couldn't add reminder", e instanceof Error ? e.message : undefined);
  }
}

export async function setReminderOutcome(id: string, outcome: ReminderOutcome) {
  try {
    const leadId = reminders.find((r) => r.id === id)?.leadId;
    const { nextFollowUp } = await setReminderOutcomeAction(id, outcome, viewerTimeZone());
    await refresh();
    toast.success(
      "Reminder updated",
      nextFollowUp
        ? `Follow-up ${nextFollowUp.number} scheduled for ${formatDateTime(nextFollowUp.dueDate)}.`
        : REMINDER_OUTCOME_LABELS[outcome],
    );
    // A reply might be an interview invite — or a rejection — so ask (#14).
    const lead = leadId ? findLead(leadId) : undefined;
    if (
      outcome === "response-received" &&
      lead &&
      appSettings.autoStatus &&
      isJobOpen(lead.status) &&
      OPEN_LEAD_STATUSES.indexOf(lead.status) < OPEN_LEAD_STATUSES.indexOf("interview")
    ) {
      toast.info("Got a reply — move to Interview?", `${lead.title} · ${lead.company}`, {
        label: "Move to Interview",
        onClick: () => void setLeadStatus(lead.id, "interview"),
      });
    }
  } catch (e) {
    toast.error("Couldn't update reminder", e instanceof Error ? e.message : undefined);
  }
}

export async function snoozeReminder(id: string, newDueDate: string) {
  try {
    await snoozeReminderAction(id, newDueDate, viewerTimeZone());
    await refresh();
    toast.success("Reminder snoozed");
  } catch (e) {
    toast.error("Couldn't snooze reminder", e instanceof Error ? e.message : undefined);
  }
}

export async function deleteReminder(id: string) {
  try {
    await deleteReminderAction(id);
    await refresh();
    toast.success("Reminder deleted");
  } catch (e) {
    toast.error("Couldn't delete reminder", e instanceof Error ? e.message : undefined);
  }
}

export async function completeTask(id: string) {
  try {
    await completeTaskAction(id);
    await refresh();
    toast.success("Task completed");
  } catch (e) {
    toast.error("Couldn't complete task", e instanceof Error ? e.message : undefined);
  }
}

/* ---------------- settings & resumes (persist, then refresh) -------------- */

const getResumes = () => resumes;
const getDefaultResumeId = () => defaultResumeId;
const getAppSettings = () => appSettings;
const getProfile = () => profile;
const getGoogle = () => google;
const getGmailConfig = () => gmailConfig;

export function useResumes(): Resume[] {
  return useWs("resumes", getResumes);
}

/** [id, setDefault] — matches the old localStorage hook's shape. */
export function useDefaultResumeId(): [string, (id: string) => void] {
  const id = useWs("defaultResumeId", getDefaultResumeId);
  const setDefault = (next: string) => {
    void (async () => {
      await setDefaultResumeAction(next);
      await refresh();
    })();
  };
  return [id, setDefault];
}

/** Local YYYY-MM-DD before which a quiet lead counts as stale. */
export function useStaleCutoff(): string {
  const { staleLeadDays } = useWs("appSettings", getAppSettings);
  const d = new Date();
  d.setDate(d.getDate() - staleLeadDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** How close this lead is to going stale, by the user's own stale setting. */
export function useStaleWarning(lead: JobLead): StaleWarning | null {
  const { staleLeadDays } = useWs("appSettings", getAppSettings);
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return staleWarning(lead, staleLeadDays, today);
}

export function useAppSettings(): [
  AppSettings,
  (patch: Partial<AppSettings>) => void,
] {
  const settings = useWs("appSettings", getAppSettings);
  const update = (patch: Partial<AppSettings>) => {
    const next = { ...settings, ...patch };
    void (async () => {
      await updateFollowUpsAction(next);
      await refresh();
    })();
  };
  return [settings, update];
}

export function useGmailSettings(): [
  GmailConfigData,
  (patch: Partial<GmailConfigData>) => void,
] {
  const cfg = useWs("gmailConfig", getGmailConfig);
  const update = (patch: Partial<GmailConfigData>) => {
    const next = { ...cfg, ...patch };
    void (async () => {
      await updateGmailConfigAction({
        senders: next.senders,
        label: next.label,
        subjectKeywords: next.subjectKeywords,
        lookbackDays: next.lookbackDays,
      });
      await refresh();
    })();
  };
  return [cfg, update];
}

export function useProfile(): Profile {
  return useWs("profile", getProfile);
}
export function useGoogle(): GoogleConnection {
  return useWs("google", getGoogle);
}

export async function updateProfile(input: { name: string; mobile: string; country: string }) {
  await updateProfileAction(input);
  await refresh();
}

/** Upload a résumé file (server extracts + stores text). Returns the result. */
export async function uploadResume(file: File, label: string) {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("label", label);
  const res = await uploadResumeAction(fd);
  if (res.ok) await refresh();
  return res;
}

/** Fetch a stored résumé file for download. */
export function getResumeFile(id: string) {
  return getResumeFileAction(id);
}

export async function renameResume(id: string, label: string) {
  await renameResumeAction(id, label);
  await refresh();
}

export async function deleteResume(id: string) {
  await deleteResumeAction(id);
  await refresh();
}

export async function disconnectGoogle() {
  await disconnectGoogleAction();
  await refresh();
}

/** Save a lead's JD (no AI), then refresh so the saved detail reflects live. */
export async function saveJd(
  leadId: string,
  jdText: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await saveJdAction(leadId, jdText);
  await refresh();
  if (res.ok) announceAutoStatus(res.autoStatus);
  return res;
}

/** Summarize a lead's JD with AI; also persists the JD (+ summary) to the lead
 *  and refreshes so the saved detail reflects live. */
export async function summarizeJd(
  leadId: string,
  jdText: string,
): Promise<{ ok: true; summary: string } | { ok: false; error: string }> {
  const res = await summarizeJdAction(leadId, jdText);
  await refresh();
  announceAutoStatus(res.autoStatus);
  return res;
}

/** Manually run the Gmail sync for the current user, then refresh so newly
 *  ingested leads appear. */
export async function syncGmail(): Promise<SyncResult> {
  const result = await syncMyGmailAction();
  await refresh();
  return result;
}

/* ---------------- sync schedule + ingestion issues ---------------- */

const getSyncInterval = () => syncIntervalHours;
const getGmailSync = () => gmailSync;
const getIngestErrors = () => ingestErrors;

export function useSyncInterval(): [number, (hours: number) => void] {
  const hours = useWs("syncIntervalHours", getSyncInterval);
  const set = (h: number) => {
    void (async () => {
      await updateSyncIntervalAction(h);
      await refresh();
    })();
  };
  return [hours, set];
}

export function useGmailSync(): GmailSyncStatus {
  return useWs("gmailSync", getGmailSync);
}

export function useIngestErrors(): IngestError[] {
  return useWs("ingestErrors", getIngestErrors);
}

export async function clearIngestErrors() {
  await clearIngestErrorsAction();
  await refresh();
}

const getAiPrompts = () => aiPrompts;
export function useAiPrompts(): { summary: string; draft: string; score: string } {
  return useWs("aiPrompts", getAiPrompts);
}
export async function updateAiPrompts(input: {
  summary: string;
  draft: string;
  score: string;
}) {
  await updateAiPromptsAction(input);
  await refresh();
}

/* ---------------- fit scores (AI, on-demand) ---------------- */

const getFitScores = () => fitScores;
/** Cached fit score for a (lead, resume) pair, or null if not calculated. */
export function useFitScore(
  leadId: string,
  resumeId: string,
): FitScore | null {
  const all = useWs("fitScores", getFitScores);
  return all[fitScoreKey(leadId, resumeId)] ?? null;
}

/** The whole fit-scores map (keyed by fitScoreKey) — for sorting a column by
 *  score without a hook per card. */
export function useAllFitScores(): Record<string, FitScore> {
  return useWs("fitScores", getFitScores);
}

/** Compute/refresh the AI fit score for a (lead, resume) pair. */
export async function scoreFit(leadId: string, resumeId: string) {
  const res = await scoreFitAction(leadId, resumeId);
  if (res.ok) {
    await refresh();
    announceAutoStatus(res.autoStatus);
  }
  return res;
}

/* ---------------- resume text (for AI scoring) ---------------- */

export function getResumeText(id: string): Promise<string> {
  return getResumeTextAction(id);
}
export async function updateResumeText(id: string, text: string) {
  await updateResumeTextAction(id, text);
  await refresh();
}

/** Read the current sync schedule imperatively (for the auto-sync timer). */
export function currentSyncInfo(): {
  intervalHours: number;
  lastRunAt: string | null;
  connected: boolean;
  paused: boolean;
} {
  return {
    intervalHours: syncIntervalHours,
    lastRunAt: gmailSync.lastRunAt,
    connected: google.connected,
    paused: !!gmailSync.pausedAt,
  };
}

/** Pause / resume job-alert syncing (stays connected). */
export async function setSyncPaused(paused: boolean) {
  try {
    await setSyncPausedAction(paused);
    await refresh();
    toast.success(
      paused ? "Sync paused" : "Sync resumed",
      paused
        ? "No new job alerts will be fetched until you resume."
        : "Job alerts will sync again on your schedule.",
    );
  } catch (e) {
    toast.error("Couldn't change sync", e instanceof Error ? e.message : undefined);
  }
}

/* ---------------- derived: per-contact history across leads (FR-6.1) ------- */

export interface PersonLead {
  lead: JobLead;
  contact: Contact;
  messages: OutreachMessage[];
}

export interface Person {
  key: string;
  name: string;
  title: string;
  linkedinUrl: string | null;
  connectionTypes: ConnectionType[];
  aiParsed: boolean;
  leads: PersonLead[];
  messageCount: number;
  lastActivity: string;
}

export function usePeople(): Person[] {
  const allContacts = useContacts();
  const allOutreach = useOutreach();
  const allLeads = useLeads();

  const byKey = new Map<string, Contact[]>();
  for (const c of allContacts) {
    const key = contactPersonKey(c);
    const list = byKey.get(key);
    if (list) list.push(c);
    else byKey.set(key, [c]);
  }

  const people: Person[] = [];
  for (const [key, records] of byKey) {
    const sorted = [...records].sort((a, b) => b.addedAt.localeCompare(a.addedAt));
    const personLeads: PersonLead[] = [];
    for (const contact of sorted) {
      const lead = allLeads.find((l) => l.id === contact.leadId);
      if (!lead) continue;
      const messages = allOutreach
        .filter((m) => m.contactId === contact.id)
        .sort((a, b) => (b.sentAt ?? b.createdAt).localeCompare(a.sentAt ?? a.createdAt));
      personLeads.push({ lead, contact, messages });
    }
    if (personLeads.length === 0) continue;

    const connectionTypes = [...new Set(sorted.map((c) => c.connectionType))];
    const messageCount = personLeads.reduce((n, l) => n + l.messages.length, 0);
    const dates = [
      ...sorted.map((c) => c.addedAt),
      ...personLeads.flatMap((l) => l.messages.map((m) => m.sentAt ?? m.createdAt)),
    ];
    const lastActivity = dates.sort().at(-1) ?? sorted[0].addedAt;

    people.push({
      key,
      name: sorted[0].name,
      title: sorted.find((c) => c.title.trim())?.title ?? "",
      linkedinUrl: sorted.find((c) => c.linkedinUrl)?.linkedinUrl ?? null,
      connectionTypes,
      aiParsed: sorted.some((c) => c.aiParsed),
      leads: personLeads,
      messageCount,
      lastActivity,
    });
  }

  people.sort((a, b) => b.lastActivity.localeCompare(a.lastActivity));
  return people;
}

export function usePerson(key: string | null): Person | null {
  const people = usePeople();
  if (!key) return null;
  return people.find((p) => p.key === key) ?? null;
}

/* ---------------- derived: per-lead timeline (FR-6.2) ---------------- */

export type TimelineKind =
  | "captured"
  | "contact-added"
  | "message"
  | "reminder"
  | "reminder-resolved"
  | "auto"
  | "practice"
  | "interview"
  | "status";

export interface TimelineEvent {
  id: string;
  kind: TimelineKind;
  date: string;
  title: string;
  detail?: string;
  /** Extra short lines under the detail (a practice's things to work on). */
  points?: string[];
  /** Where the entry opens (a practice's report). */
  href?: string;
  hrefLabel?: string;
}

export function useLeadTimeline(leadId: string): TimelineEvent[] {
  const leadContacts = useContactsForLead(leadId);
  const leadOutreach = useOutreachForLead(leadId);
  const leadReminders = useRemindersForLead(leadId);
  const lead = useLead(leadId);
  const { status, closeOutcome } = useLeadStatus(leadId);
  const allAutoActions = useAutoActions();
  const practiceRuns = useLeadPractice(leadId);
  const { open: practiceOpen } = usePractice();

  const events: TimelineEvent[] = [];

  if (lead) {
    events.push({
      id: "captured",
      kind: "captured",
      date: lead.capturedAt,
      title: "Lead captured",
      detail: `${lead.company} · ${lead.title}`,
    });
  }

  for (const c of leadContacts) {
    events.push({
      id: `contact-${c.id}`,
      kind: "contact-added",
      date: c.addedAt,
      title: `Contact added — ${c.name}`,
      detail: c.title || undefined,
    });
  }

  for (const m of leadOutreach) {
    const when = m.status === "sent" ? (m.sentAt ?? m.createdAt) : m.createdAt;
    events.push({
      id: `msg-${m.id}`,
      kind: "message",
      date: when,
      title: `${OUTREACH_KIND_LABELS[m.kind]} ${m.status === "sent" ? "sent" : "drafted"} · ${m.channel}`,
    });
  }

  for (const r of leadReminders) {
    const label =
      r.reason ?? (r.manual ? r.label || "Manual reminder" : `Reminder ${r.sequence}`);
    events.push({
      id: `rem-${r.id}`,
      kind: "reminder",
      date: r.dueDate,
      title:
        r.outcome === "pending"
          ? `${label} due`
          : `${label} · ${REMINDER_OUTCOME_LABELS[r.outcome]}`,
    });
  }

  for (const a of allAutoActions) {
    if (a.leadId !== leadId) continue;
    events.push({
      id: `auto-${a.id}`,
      kind: "auto",
      date: a.date,
      title: a.reason,
      detail: a.undone ? "You undid this" : undefined,
    });
  }

  // The real interview, once the user has given its date (roadmap item 7).
  if (lead?.interviewAt) {
    events.push({
      id: "interview",
      kind: "interview",
      date: lead.interviewAt.slice(0, 10),
      title: new Date(lead.interviewAt).getTime() > Date.now() ? "Interview coming up" : "Interview",
    });
  }

  // Practice interviews for this lead (roadmap item 10), built from the
  // interview and report rows: nothing extra is stored.
  if (practiceOpen) {
    for (const p of practiceRuns) {
      const what = `${p.difficulty}, ${p.durationMin} min`;
      const base = { id: `practice-${p.id}`, kind: "practice" as const, date: p.date.slice(0, 10), href: practiceHref(p) };
      if (p.state === "completed")
        events.push({
          ...base,
          title: `Practiced: ${what}, scored ${p.score}`,
          detail: p.fixes.length ? "To work on:" : undefined,
          points: p.fixes,
          hrefLabel: "View report",
        });
      else if (p.state === "awaiting_report")
        events.push({ ...base, title: `Practiced: ${what}`, detail: "Report on its way", hrefLabel: "Open" });
      else if (p.state === "ended")
        events.push({ ...base, title: `Practice ended early: ${what}`, hrefLabel: "History" });
      else
        events.push({
          ...base,
          title: p.state === "booked" ? `Practice booked: ${what}` : `Practice paused: ${what}`,
          hrefLabel: p.state === "booked" ? "Start" : "Resume",
        });
    }
  }

  events.push({
    id: "status",
    kind: "status",
    date: "9999-12-31",
    title: `Status: ${LEAD_STATUS_LABELS[status]}`,
    detail:
      status === "closed" && closeOutcome
        ? CLOSE_OUTCOME_LABELS[closeOutcome]
        : undefined,
  });

  events.sort((a, b) => a.date.localeCompare(b.date));
  return events;
}

/* ---------------- derived: To-do ---------------- */

export interface TodoItem {
  task: Task;
  lead: JobLead;
  overdue: boolean;
}
export interface TodoNudge {
  lead: JobLead;
  message: string;
}
export interface TodoGroups {
  overdue: TodoItem[];
  today: TodoItem[];
  upcoming: TodoItem[];
  noDate: TodoItem[];
  nudges: TodoNudge[];
  openCount: number;
  /**
   * False during SSR and the first client render: the buckets depend on the
   * viewer's local "today", so they're only filled in after mount.
   */
  ready: boolean;
}

/**
 * The viewer's local calendar day as "YYYY-MM-DD" — the same basis due dates
 * are created on (see reminder-actions). Not toISOString(): that's the UTC day,
 * which lags local midnight in UTC+ zones (00:00–05:30 in India).
 */
function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

function nudgeMessage(status: LeadStatus): string {
  if (status === "offer-received") return "Decide on the offer, then close this lead";
  if (status === "interview") return "Prepare, then log how the interview went";
  if (status === "applied") return "Follow up or close this lead";
  if (status === "shortlisted") return "Decide next step or close";
  return "Review — add a contact, or discard";
}

export function useTodos(): TodoGroups {
  const allTasks = useTasks();
  const allLeads = useLeads();
  const mounted = useMounted();

  // The server's time zone may differ from the viewer's, so don't bucket
  // until mount (avoids a hydration mismatch).
  if (!mounted) {
    return {
      overdue: [],
      today: [],
      upcoming: [],
      noDate: [],
      nudges: [],
      openCount: 0,
      ready: false,
    };
  }

  const today = todayISO();
  const overdue: TodoItem[] = [];
  const todayItems: TodoItem[] = [];
  const upcoming: TodoItem[] = [];
  const noDate: TodoItem[] = [];
  const openTaskJobIds = new Set<string>();

  for (const task of allTasks) {
    if (task.status !== "open") continue;
    const lead = allLeads.find((l) => l.id === task.jobId);
    if (!lead || !isJobOpen(lead.status)) continue;
    openTaskJobIds.add(lead.id);
    const item: TodoItem = {
      task,
      lead,
      overdue: !!task.dueDate && task.dueDate < today,
    };
    if (!task.dueDate) noDate.push(item);
    else if (task.dueDate < today) overdue.push(item);
    else if (task.dueDate === today) todayItems.push(item);
    else upcoming.push(item);
  }

  const byDate = (a: TodoItem, b: TodoItem) =>
    (a.task.dueDate ?? "").localeCompare(b.task.dueDate ?? "");
  overdue.sort(byDate);
  todayItems.sort(byDate);
  upcoming.sort(byDate);

  const nudges: TodoNudge[] = [];
  for (const lead of allLeads) {
    if (isJobOpen(lead.status) && !openTaskJobIds.has(lead.id)) {
      nudges.push({ lead, message: nudgeMessage(lead.status) });
    }
  }

  const openCount =
    overdue.length + todayItems.length + upcoming.length + noDate.length;
  return { overdue, today: todayItems, upcoming, noDate, nudges, openCount, ready: true };
}

/* ---------------- derived: notifications (top-bar bell) ---------------- */

export interface StoreNotification {
  id: string;
  kind: "new-lead" | "reminder-due" | "system" | "broadcast";
  title: string;
  detail: string;
  /** Lead-linked (derived) items click through to the lead. */
  leadId?: string;
  /** Persistent items may click through to this path instead. */
  href?: string;
  /** Persistent items carry a read state; derived items are always shown. */
  read?: boolean;
}

/** Mark all persistent notifications read (called when the bell opens). */
export function markNotificationsRead() {
  if (!storedNotifications.some((n) => !n.read)) return;
  storedNotifications = storedNotifications.map((n) => (n.read ? n : { ...n, read: true }));
  emit();
  void markNotificationsReadAction().catch(() => {});
}

export function useNotifications(): StoreNotification[] {
  const allLeads = useLeads();
  const allReminders = useReminders();
  const dbNotifications = useStoredNotifications();
  const items: StoreNotification[] = [];

  // Persistent (DB) notifications first — newest first already.
  for (const n of dbNotifications) {
    items.push({
      id: n.id,
      kind: n.broadcastCategory ? "broadcast" : "system",
      title: n.title,
      detail: n.body,
      // A broadcast opens its full message; other notices go where they point.
      href: n.broadcastCategory ? `/notifications/${n.id}` : (n.href ?? undefined),
      read: n.read,
    });
  }

  for (const r of allReminders) {
    if (r.outcome !== "pending") continue;
    const lead = allLeads.find((l) => l.id === r.leadId);
    if (!lead) continue;
    items.push({
      id: `rem-${r.id}`,
      kind: "reminder-due",
      title: "Follow-up due",
      detail: `${lead.title} · ${lead.company}`,
      leadId: lead.id,
    });
  }
  // Newest leads first, so the panel's top entries are the most recent
  // captures (and shift down as new alerts arrive).
  const newLeads = allLeads
    .filter((l) => l.status === "new")
    .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
  for (const l of newLeads) {
    items.push({
      id: `lead-${l.id}`,
      kind: "new-lead",
      title: "New lead captured",
      detail: `${l.title} · ${l.company}`,
      leadId: l.id,
    });
  }
  return items;
}

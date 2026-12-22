// Data retention — what log-like data is kept and for how long (admin
// Settings → Data retention). Client-safe: labels, limits and defaults shared by
// the settings form, its validation and the purge job (lib/retention.ts).

export type RetentionKey =
  | "inboundLogDays"
  | "ingestIssueDays"
  | "processedLedgerDays"
  | "leadPurgeLogDays"
  | "notificationDays"
  | "autoActionDays"
  | "kbConversationDays"
  | "broadcastQueueDays"
  | "sentEmailLogDays"
  | "aiInterviewEventDays"
  | "aiUsageLogDays"
  | "couponAttemptDays"
  | "signInFailureDays"
  | "unconfirmedSignupDays";

export type RetentionConfig = Record<RetentionKey, number>;

export interface RetentionType {
  key: RetentionKey;
  label: string;
  hint: string;
  min: number;
  max: number;
  default: number;
  /** 0 is also allowed and turns this clean-up off. */
  allowOff?: boolean;
}

/** Whether a value is allowed for this setting (its range, or 0 when it can be turned off). */
export const retentionValueOk = (t: RetentionType, n: number) => Number.isInteger(n) && ((t.allowOff && n === 0) || (n >= t.min && n <= t.max));

export const RETENTION_TYPES: RetentionType[] = [
  {
    key: "inboundLogDays",
    label: "Forwarded email log",
    hint: "Admin log of forwarded emails (metadata only)",
    min: 1,
    max: 365,
    default: 30,
  },
  {
    key: "ingestIssueDays",
    label: "Ingestion issues",
    hint: "Users' “couldn't read this email” list",
    min: 7,
    max: 365,
    default: 30,
  },
  {
    key: "processedLedgerDays",
    label: "Processed-email ledger",
    hint: "Stops one email being read twice · at least 60 days, so re-sent alerts aren't read again",
    min: 60,
    max: 730,
    default: 180,
  },
  {
    key: "leadPurgeLogDays",
    label: "Lead purge history",
    hint: "Record of leads removed by Lead retention",
    min: 30,
    max: 1095,
    default: 365,
  },
  {
    key: "notificationDays",
    label: "Notifications",
    hint: "The bell's notifications, read or not",
    min: 7,
    max: 365,
    default: 90,
  },
  {
    key: "autoActionDays",
    label: "Automatic move history",
    hint: "Why the system moved a lead, shown on its card and Timeline · moves a user undid are kept with the lead, so that rule stays off it",
    min: 90,
    max: 1095,
    default: 365,
  },
  {
    key: "broadcastQueueDays",
    label: "Broadcast email lists",
    hint: "Who each broadcast was emailed to, and whether it arrived · the totals on the broadcast stay",
    min: 30,
    max: 365,
    default: 90,
  },
  {
    key: "sentEmailLogDays",
    label: "Sent emails",
    hint: "Every email the app sent: who to, which email, the channel and the result · never the content",
    min: 7,
    max: 365,
    default: 30,
  },
  {
    key: "aiInterviewEventDays",
    label: "AI interview event logs",
    hint: "What happened during each mock interview (start, disconnects, errors), read before giving one back · the interview and its report stay",
    min: 90,
    max: 1095,
    default: 365,
  },
  {
    key: "aiUsageLogDays",
    label: "AI usage log",
    hint: "One line per AI call: which feature, which key, the model, tokens and the result · never the prompt or the answer · at least 35 days, since users' monthly AI limits are counted from it",
    // Users' monthly AI token limits are summed from this log (central AI D11), so it must outlast a month.
    min: 35,
    max: 730,
    default: 180,
  },
  {
    key: "couponAttemptDays",
    label: "Discount codes typed",
    hint: "Every code typed at checkout, accepted or not, for the Coupons & discounts charts · at least 2 days, since the guessing limit counts the last hour · the uses of codes are payment records and stay",
    min: 2,
    max: 730,
    default: 90,
  },
  {
    key: "signInFailureDays",
    label: "Wrong password sign-ins",
    hint: "Each wrong password for an email, user and partner sign-in, with no password or address in readable form · only the last 15 minutes pause sign-in, so a day is plenty",
    min: 1,
    max: 90,
    default: 7,
  },
  {
    key: "unconfirmedSignupDays",
    label: "Unconfirmed sign-ups",
    hint: "Accounts made on the sign-up page that never confirmed their email and never signed in, counted from sign-up · anyone who confirmed or signed in even once is never removed · 0 turns it off",
    min: 7,
    max: 365,
    default: 30,
    allowOff: true,
  },
  {
    key: "kbConversationDays",
    label: "Knowledge base conversations",
    hint: "Admins' chats with the knowledge base agent, counted from the last message",
    min: 7,
    max: 365,
    default: 60,
  },
];

export const RETENTION_DEFAULTS = Object.fromEntries(
  RETENTION_TYPES.map((t) => [t.key, t.default]),
) as RetentionConfig;

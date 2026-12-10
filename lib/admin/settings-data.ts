import "server-only";

// Read side of the admin Settings page — loads every config row (+ the admin's
// profile). Mutations live in actions/admin-settings.ts. Secrets are returned only
// as a "configured" flag / last4, never decrypted.

import { countDistinct, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  appSettings,
  securityConfig,
  cronConfig,
  billingConfig,
  appAiConfig,
  smtpConfig,
  user,
  account,
} from "@/db/schema";
import { getBranding } from "@/lib/branding";
import { getIntakeConfig, loadSenders } from "@/lib/email-intake-data";
import { getRetentionConfig } from "@/lib/retention";
import { loadAiPrices, type AiPricesData } from "@/lib/admin/ai-prices-data";
import { loadAiAreas } from "@/lib/admin/ai-keys-data";
import { getActionLimits } from "@/lib/ai-action-limits";
import type { ActionLimits } from "@/lib/ai-action-limits-model";
import type { AiArea, AiAreaSettings } from "@/lib/central-ai-model";
import type { RetentionConfig } from "@/lib/retention-model";
import type { EmailIntakeConfig, InboundSender } from "@/lib/email-intake-model";
import { listGatewaySettings } from "@/lib/payments/gateways";
import type { GatewaySettings } from "@/lib/billing-model";
import { getEmailDelivery, type EmailDeliveryState } from "@/lib/email-delivery";

export interface AdminSettings {
  profile: { name: string; email: string; mobile: string };
  general: { appName: string; tagline: string; showTagline: boolean; supportEmail: string; allowSignup: boolean; maintenance: boolean };
  branding: { hasLogo: boolean; logoVersion: number; hasFavicon: boolean; faviconVersion: number };
  security: {
    pwMinLength: number;
    pwRequireUpper: boolean;
    pwRequireLower: boolean;
    pwRequireNumber: boolean;
    pwRequireSpecial: boolean;
    sessionValue: number;
    sessionUnit: string;
  };
  /** Google reCAPTCHA v3 (lib/captcha.ts). The secret itself never leaves the server. */
  captcha: {
    enabled: boolean;
    siteKey: string;
    secretLast4: string | null;
    /** RECAPTCHA_FORCE_OFF=true on the server overrides the switch. */
    forcedOff: boolean;
  };
  cron: {
    quietEnabled: boolean;
    quietFrom: string;
    quietTo: string;
    quietTz: string;
    quietDays: string[];
    purgeEnabled: boolean;
    purgeDays: number;
    purgeStatuses: string[];
  };
  billing: {
    currency: string;
    gstin: string;
    gstRegistered: boolean | null;
    pan: string;
    sacCode: string;
    taxRate: number;
    pricesIncludeTax: boolean;
    companyName: string;
    companyAddress: string;
    invoicePrefix: string;
    businessState: string;
    invoiceTerms: { plan: string[]; ai_interview: string[]; package?: string[] } | null;
  };
  /** Tries per AI button (Settings → AI → Button limits). */
  aiActionLimits: ActionLimits;
  /** Default user prompts; the keys are in aiAreas (central AI). */
  ai: {
    defaultPromptSummary: string;
    defaultPromptDraft: string;
    defaultPromptScore: string;
  };
  smtp: {
    enabled: boolean;
    host: string;
    port: number;
    encryption: string;
    username: string;
    hasPassword: boolean;
    fromEmail: string;
    fromName: string;
    replyTo: string;
  };
  /** Settings → Email delivery: the service that sends, and the SES details (no secret). */
  delivery: EmailDeliveryState;
  retention: RetentionConfig;
  /** Settings → AI model prices (estimates on Monitoring → AI usage). */
  aiPrices: AiPricesData;
  aiAreas: Record<AiArea, AiAreaSettings>;
  /** Settings → Payments (no secrets, only whether each is set). */
  gateways: GatewaySettings[];
  intake: {
    config: EmailIntakeConfig;
    senders: InboundSender[];
    /** Users with a linked Google account (what turning Connect Gmail off breaks). */
    gmailConnectedUsers: number;
  };
}

export async function loadAdminSettings(adminId: string): Promise<AdminSettings> {
  const [u, gen, sec, cron, bill, ai, smtp, branding, intakeConfig, senders, google, retention, gateways, delivery, aiPrices, aiAreas] = await Promise.all([
    db.select({ name: user.name, email: user.email, mobile: user.mobile }).from(user).where(eq(user.id, adminId)).limit(1),
    db.select().from(appSettings).limit(1),
    // No *Ciphertext column is ever selected here: in development React sends awaited
    // server values to the browser as debug info. "Is it set" is answered in SQL.
    db
      .select({
        pwMinLength: securityConfig.pwMinLength,
        pwRequireUpper: securityConfig.pwRequireUpper,
        pwRequireLower: securityConfig.pwRequireLower,
        pwRequireNumber: securityConfig.pwRequireNumber,
        pwRequireSpecial: securityConfig.pwRequireSpecial,
        sessionValue: securityConfig.sessionValue,
        sessionUnit: securityConfig.sessionUnit,
        captchaEnabled: securityConfig.captchaEnabled,
        captchaSiteKey: securityConfig.captchaSiteKey,
        hasCaptchaSecret: sql<boolean>`${securityConfig.captchaSecretCiphertext} is not null`,
        captchaSecretLast4: securityConfig.captchaSecretLast4,
      })
      .from(securityConfig)
      .limit(1),
    db.select().from(cronConfig).limit(1),
    db.select().from(billingConfig).limit(1),
    // Prompts only: the admin key column stays out of the page.
    db
      .select({
        defaultPromptSummary: appAiConfig.defaultPromptSummary,
        defaultPromptDraft: appAiConfig.defaultPromptDraft,
        defaultPromptScore: appAiConfig.defaultPromptScore,
      })
      .from(appAiConfig)
      .limit(1),
    db
      .select({
        enabled: smtpConfig.enabled,
        host: smtpConfig.host,
        port: smtpConfig.port,
        encryption: smtpConfig.encryption,
        username: smtpConfig.username,
        hasPassword: sql<boolean>`${smtpConfig.passwordCiphertext} is not null`,
        fromEmail: smtpConfig.fromEmail,
        fromName: smtpConfig.fromName,
        replyTo: smtpConfig.replyTo,
      })
      .from(smtpConfig)
      .limit(1),
    getBranding(),
    getIntakeConfig(),
    loadSenders(),
    db.select({ n: countDistinct(account.userId) }).from(account).where(eq(account.providerId, "google")),
    getRetentionConfig(),
    listGatewaySettings(),
    getEmailDelivery(),
    loadAiPrices(),
    loadAiAreas(),
  ]);
  const g = gen[0];
  const s = sec[0];
  const c = cron[0];
  const b = bill[0];
  const a = ai[0];
  const m = smtp[0];

  return {
    profile: { name: u[0]?.name ?? "", email: u[0]?.email ?? "", mobile: u[0]?.mobile ?? "" },
    branding,
    general: {
      appName: g?.appName ?? "Jobtiva",
      tagline: g?.tagline ?? "",
      showTagline: g?.showTagline ?? false,
      supportEmail: g?.supportEmail ?? "",
      allowSignup: g?.allowSignup ?? false,
      maintenance: g?.maintenance ?? false,
    },
    security: {
      pwMinLength: s?.pwMinLength ?? 8,
      pwRequireUpper: s?.pwRequireUpper ?? true,
      pwRequireLower: s?.pwRequireLower ?? true,
      pwRequireNumber: s?.pwRequireNumber ?? true,
      pwRequireSpecial: s?.pwRequireSpecial ?? true,
      sessionValue: s?.sessionValue ?? 7,
      sessionUnit: s?.sessionUnit ?? "days",
    },
    captcha: {
      enabled: s?.captchaEnabled ?? false,
      siteKey: s?.captchaSiteKey ?? "",
      secretLast4: s?.hasCaptchaSecret ? (s.captchaSecretLast4 ?? "····") : null,
      forcedOff: process.env.RECAPTCHA_FORCE_OFF === "true",
    },
    cron: {
      quietEnabled: c?.quietEnabled ?? false,
      quietFrom: c?.quietFrom ?? "22:00",
      quietTo: c?.quietTo ?? "07:00",
      quietTz: c?.quietTz ?? "Asia/Kolkata",
      quietDays: c?.quietDays ?? [],
      purgeEnabled: c?.purgeEnabled ?? false,
      purgeDays: c?.purgeDays ?? 90,
      purgeStatuses: c?.purgeStatuses ?? [],
    },
    billing: {
      currency: b?.currency ?? "INR",
      gstin: b?.gstin ?? "",
      gstRegistered: b?.gstRegistered ?? null,
      pan: b?.pan ?? "",
      sacCode: b?.sacCode ?? "",
      taxRate: b?.taxRate ?? 18,
      pricesIncludeTax: b?.pricesIncludeTax ?? false,
      companyName: b?.companyName ?? "",
      companyAddress: b?.companyAddress ?? "",
      invoicePrefix: b?.invoicePrefix ?? "JOB-",
      businessState: b?.businessState ?? "",
      invoiceTerms: b?.invoiceTerms ?? null,
    },
    ai: {
      defaultPromptSummary: a?.defaultPromptSummary ?? "",
      defaultPromptDraft: a?.defaultPromptDraft ?? "",
      defaultPromptScore: a?.defaultPromptScore ?? "",
    },
    smtp: {
      enabled: m?.enabled ?? false,
      host: m?.host ?? "",
      port: m?.port ?? 587,
      encryption: m?.encryption ?? "starttls",
      username: m?.username ?? "",
      hasPassword: m?.hasPassword ?? false,
      fromEmail: m?.fromEmail ?? "",
      fromName: m?.fromName ?? "",
      replyTo: m?.replyTo ?? "",
    },
    delivery,
    retention,
    aiPrices,
    aiAreas,
    aiActionLimits: await getActionLimits(),
    gateways,
    intake: {
      config: { ...intakeConfig, gmailToggledBy: await toggledByName(intakeConfig.gmailToggledBy) },
      senders,
      gmailConnectedUsers: google[0]?.n ?? 0,
    },
  };
}

/** The config stores the admin's id; show their name. */
async function toggledByName(id: string | null): Promise<string | null> {
  if (!id) return null;
  const [u] = await db.select({ name: user.name, email: user.email }).from(user).where(eq(user.id, id));
  return u ? u.name || u.email : null;
}

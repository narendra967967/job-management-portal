"use server";

// Admin Settings Server Actions — persist each Settings section. Admin-guarded,
// Zod-validated. Secrets (SMTP password, billing key, admin AI key) are encrypted
// at rest (lib/crypto); only a "configured" flag / last4 is read back.

import { eq } from "drizzle-orm";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/current-user";
import { authAdmin } from "@/lib/auth-admin";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { siteVerify } from "@/lib/captcha";
import { validatePassword } from "@/lib/admin/password-policy-server";
import { getAppName } from "@/lib/branding";
import { LEAD_STATUSES, type LeadStatus } from "@/lib/types";
import { sendAppEmail, SMTP_NOT_CONFIGURED } from "@/lib/email";
import {
  appAssets,
  appSettings,
  securityConfig,
  cronConfig,
  billingConfig,
  appAiConfig,
  smtpConfig,
  user,
} from "@/db/schema";
import {
  DEFAULT_AI_INTERVIEW_TERMS,
  DEFAULT_INVOICE_TERMS,
  DEFAULT_PACKAGE_TERMS,
  INVOICE_TERMS_MAX,
  INVOICE_TERM_MAX_CHARS,
  invoicePrefixError,
} from "@/lib/invoices/model";
import { stateByCode } from "@/lib/india-states";

/** What a form action answers when it's sent something that isn't a form. */
const NOT_A_FORM = "Something went wrong. Reload the page and try again.";

// Points printed under invoices (docs/invoices/spec.md 10a).
const zTerms = z
  .array(
    z
      .string()
      .trim()
      .min(1, "An invoice term is empty. Write it or remove it.")
      .max(INVOICE_TERM_MAX_CHARS, `Keep each invoice term under ${INVOICE_TERM_MAX_CHARS} characters.`),
  )
  .max(INVOICE_TERMS_MAX, `At most ${INVOICE_TERMS_MAX} invoice terms for each kind of sale.`);
import { isValidGstin, isValidPan, isValidSac } from "@/lib/billing-model";

type Result = { ok: true } | { ok: false; error: string };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fail(e: z.ZodError): Result {
  return { ok: false, error: e.issues[0]?.message ?? "Invalid input." };
}
function revalidate() {
  revalidatePath("/jmp-admin/settings");
}

/* ---------------- Profile ---------------- */

export async function updateAdminProfileAction(input: unknown): Promise<Result> {
  const adminId = await requireAdmin();
  const p = z
    .object({
      name: z.string().trim().min(1, "Name is required.").max(120),
      mobile: z.string().trim().max(24, "Contact number is too long.").optional().default(""),
    })
    .safeParse(input);
  if (!p.success) return fail(p.error);
  await db.update(user).set({ name: p.data.name, mobile: p.data.mobile || null }).where(eq(user.id, adminId));
  revalidate();
  return { ok: true };
}

/* ---------------- Password (admin's own) ---------------- */

export async function updateAdminPasswordAction(input: unknown): Promise<Result> {
  await requireAdmin();
  const p = z
    .object({
      currentPassword: z.string().min(1, "Enter your current password."),
      newPassword: z.string().min(1, "Enter a new password."),
    })
    .safeParse(input);
  if (!p.success) return fail(p.error);

  // Enforce the configured policy here (Better Auth only checks min length).
  const pwError = await validatePassword(p.data.newPassword);
  if (pwError) return { ok: false, error: pwError };

  try {
    await authAdmin.api.changePassword({
      body: {
        currentPassword: p.data.currentPassword,
        newPassword: p.data.newPassword,
        revokeOtherSessions: true,
      },
      headers: await headers(),
    });
    return { ok: true };
  } catch {
    // Wrong current password (or any auth failure) — stay generic.
    return { ok: false, error: "Current password is incorrect." };
  }
}

/* ---------------- General ---------------- */

export async function updateGeneralAction(input: unknown): Promise<Result> {
  await requireAdmin();
  const p = z
    .object({
      appName: z.string().trim().min(1, "App name is required.").max(120),
      tagline: z.string().trim().max(160, "Keep the tagline under 160 characters."),
      showTagline: z.boolean(),
      supportEmail: z.string().trim().refine((v) => v === "" || EMAIL_RE.test(v), "Enter a valid support email."),
      allowSignup: z.boolean(),
      maintenance: z.boolean(),
    })
    .safeParse(input);
  if (!p.success) return fail(p.error);
  const v = p.data;
  const data = {
    appName: v.appName,
    tagline: v.tagline || null,
    showTagline: v.showTagline,
    supportEmail: v.supportEmail || null,
    allowSignup: v.allowSignup,
    maintenance: v.maintenance,
  };
  await db.insert(appSettings).values({ id: "app", ...data }).onConflictDoUpdate({ target: appSettings.id, set: data });
  revalidate();
  // App name + tagline drive the site-wide <title> and brand surfaces, so refresh
  // the whole app layout too.
  revalidatePath("/", "layout");
  return { ok: true };
}

/* ---------------- Branding (logo + favicon) ---------------- */

const BRANDING_MAX_BYTES = 512 * 1024; // 512 KB — plenty for a logo/favicon
// Extension → served Content-Type. SVG is intentionally excluded (script-in-SVG
// XSS vector when served from our own origin).
const LOGO_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};
const FAVICON_TYPES: Record<string, string> = {
  png: "image/png",
  ico: "image/x-icon",
};

export async function uploadBrandingAction(formData: FormData): Promise<Result> {
  await requireAdmin();
  // A form action sent anything but a form is refused before it's read (pentest R2-L3).
  if (!(formData instanceof FormData)) return { ok: false, error: NOT_A_FORM };
  const kind = String(formData.get("kind") ?? "");
  if (kind !== "logo" && kind !== "favicon") return { ok: false, error: "Invalid asset." };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a file to upload." };
  if (file.size > BRANDING_MAX_BYTES) return { ok: false, error: "File must be under 512 KB." };

  const ext = (file.name.split(".").pop() ?? "").toLowerCase();
  const allowed = kind === "logo" ? LOGO_TYPES : FAVICON_TYPES;
  const contentType = allowed[ext];
  if (!contentType) {
    return {
      ok: false,
      error: kind === "logo" ? "Upload a PNG, JPG, or WebP image." : "Upload a PNG or ICO file.",
    };
  }

  const data = Buffer.from(await file.arrayBuffer());
  const row = { contentType, data, updatedAt: new Date() };
  await db.insert(appAssets).values({ kind, ...row }).onConflictDoUpdate({ target: appAssets.kind, set: row });
  revalidatePath("/", "layout");
  revalidate();
  return { ok: true };
}

export async function removeBrandingAction(kind: unknown): Promise<Result> {
  await requireAdmin();
  const k = z.enum(["logo", "favicon"]).safeParse(kind);
  if (!k.success) return { ok: false, error: "Invalid asset." };
  await db.delete(appAssets).where(eq(appAssets.kind, k.data));
  revalidatePath("/", "layout");
  revalidate();
  return { ok: true };
}

/* ---------------- reCAPTCHA ---------------- */

const keySchema = z
  .string()
  .trim()
  .regex(/^[\w-]{20,100}$/, "That doesn't look like a reCAPTCHA key.");

/** Save the reCAPTCHA settings. Turning it on requires a live test token from
 *  the admin's browser that Google accepts with these exact keys — so a typo
 *  can't lock everyone (including this admin) out of signing in. */
export async function updateCaptchaAction(input: unknown): Promise<Result> {
  await requireAdmin();
  const p = z
    .object({
      enabled: z.boolean(),
      siteKey: z.union([keySchema, z.literal("")]),
      secret: z.union([keySchema, z.literal("")]).optional(),
      testToken: z.string().max(4000).optional(),
    })
    .safeParse(input);
  if (!p.success) return fail(p.error);
  const v = p.data;

  const [cur] = await db
    .select({ secret: securityConfig.captchaSecretCiphertext })
    .from(securityConfig)
    .where(eq(securityConfig.id, "app"));
  const secret = v.secret || (cur?.secret ? decryptSecret(cur.secret) : "");

  if (v.enabled) {
    if (!v.siteKey || !secret) return { ok: false, error: "Add both the site key and the secret key first." };
    if (!v.testToken) {
      return { ok: false, error: "Couldn't load reCAPTCHA with this site key. Check the key and that this domain is added in the reCAPTCHA console." };
    }
    const h = await headers();
    const r = await siteVerify(secret, v.testToken, "admin_test", h.get("x-real-ip"));
    if (!r.ok) {
      const codes = r.codes?.length ? ` (${r.codes.join(", ")})` : "";
      return { ok: false, error: `Google didn't accept these keys${codes}. Check the secret key and the domains in the reCAPTCHA console.` };
    }
  }

  const set = {
    captchaEnabled: v.enabled,
    captchaSiteKey: v.siteKey || null,
    ...(v.secret ? { captchaSecretCiphertext: encryptSecret(v.secret), captchaSecretLast4: v.secret.slice(-4) } : {}),
  };
  await db.insert(securityConfig).values({ id: "app", ...set }).onConflictDoUpdate({ target: securityConfig.id, set });
  revalidate();
  return { ok: true };
}

/* ---------------- Security ---------------- */

export async function updateSecurityAction(input: unknown): Promise<Result> {
  await requireAdmin();
  const p = z
    .object({
      pwMinLength: z.number().int().min(6, "Minimum length must be at least 6.").max(128),
      pwRequireUpper: z.boolean(),
      pwRequireLower: z.boolean(),
      pwRequireNumber: z.boolean(),
      pwRequireSpecial: z.boolean(),
      sessionValue: z.number().int().min(1).max(3650),
      sessionUnit: z.enum(["hours", "days"]),
    })
    .safeParse(input);
  if (!p.success) return fail(p.error);
  const v = p.data;
  await db.insert(securityConfig).values({ id: "app", ...v }).onConflictDoUpdate({ target: securityConfig.id, set: v });
  // The client PasswordField policy store is synced in the Security card (client).
  revalidate();
  return { ok: true };
}

/* ---------------- Cron & schedule ---------------- */

export async function updateCronAction(input: unknown): Promise<Result> {
  await requireAdmin();
  const p = z
    .object({
      quietEnabled: z.boolean(),
      quietFrom: z.string().regex(/^\d{2}:\d{2}$/),
      quietTo: z.string().regex(/^\d{2}:\d{2}$/),
      quietTz: z.string().min(1),
      quietDays: z.array(z.enum(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"])).max(7),
      purgeEnabled: z.boolean(),
      purgeDays: z.number().int().min(1).max(3650),
      purgeStatuses: z
        .array(z.enum(LEAD_STATUSES as [LeadStatus, ...LeadStatus[]]))
        .max(10),
    })
    .safeParse(input);
  if (!p.success) return fail(p.error);
  const v = p.data;
  await db.insert(cronConfig).values({ id: "app", ...v }).onConflictDoUpdate({ target: cronConfig.id, set: v });
  revalidate();
  return { ok: true };
}

/* ---------------- Billing ---------------- */

export async function updateBillingAction(input: unknown): Promise<Result> {
  await requireAdmin();
  const p = z
    .object({
      currency: z.enum(["INR", "USD"]),
      gstRegistered: z.boolean().nullable().optional().default(null),
      pan: z.string().max(10).optional().default(""),
      gstin: z.string().max(15).optional().default(""),
      sacCode: z.string().max(6).optional().default(""),
      taxRate: z.number().int().min(0, "Tax rate 0–100.").max(100, "Tax rate 0–100."),
      pricesIncludeTax: z.boolean(),
      companyName: z.string().optional().default(""),
      companyAddress: z.string().optional().default(""),
      invoicePrefix: z.string().optional().default(""),
      businessState: z.string().max(2).optional().default(""),
    })
    .safeParse(input);
  if (!p.success) return fail(p.error);
  const v = p.data;
  // Partial details may be saved (filled in over time); whatever is entered
  // must be well-formed. Completeness only decides whether online payment runs.
  const gstin = v.gstin.trim().toUpperCase();
  const pan = v.pan.trim().toUpperCase();
  const sacCode = v.sacCode.trim();
  // The prefix starts every invoice number, which must stay within 16 characters (CGST Rule 46(b)).
  const prefixError = v.invoicePrefix.trim() ? invoicePrefixError(v.invoicePrefix.trim()) : "";
  if (prefixError) return { ok: false, error: `Invoice number prefix: ${prefixError}` };
  if (v.businessState && !stateByCode(v.businessState)) return { ok: false, error: "Choose the business state from the list." };
  if (gstin && !isValidGstin(gstin)) return { ok: false, error: "That GSTIN isn't valid. Check all 15 characters." };
  if (pan && !isValidPan(pan)) return { ok: false, error: "That PAN isn't valid. It's 5 letters, 4 digits, 1 letter." };
  if (sacCode && !isValidSac(sacCode)) return { ok: false, error: "A SAC code for services is 6 digits starting with 99." };
  const data: Record<string, unknown> = {
    currency: v.currency,
    gstRegistered: v.gstRegistered,
    pan: pan || null,
    gstin: gstin || null,
    sacCode: sacCode || null,
    taxRate: v.taxRate,
    pricesIncludeTax: v.pricesIncludeTax,
    companyName: v.companyName || null,
    companyAddress: v.companyAddress || null,
    invoicePrefix: v.invoicePrefix.trim() || "JOB-",
    businessState: v.businessState || null,

  };
  await db.insert(billingConfig).values({ id: "app", ...data }).onConflictDoUpdate({ target: billingConfig.id, set: data });
  revalidate();
  return { ok: true };
}

/** Save one kind of sale's invoice terms, leaving the rest of Billing as it is
 *  (Settings → Billing → Invoice terms → Save terms). The only way terms are
 *  written: updateBillingAction saves the business and tax details. */
export async function updateInvoiceTermsAction(input: unknown): Promise<Result> {
  await requireAdmin();
  const p = z.object({ kind: z.enum(["plan", "ai_interview", "package"]), terms: zTerms }).safeParse(input);
  if (!p.success) return fail(p.error);
  const [row] = await db.select({ terms: billingConfig.invoiceTerms }).from(billingConfig).where(eq(billingConfig.id, "app"));
  const invoiceTerms = {
    plan: row?.terms?.plan ?? DEFAULT_INVOICE_TERMS,
    ai_interview: row?.terms?.ai_interview ?? DEFAULT_AI_INTERVIEW_TERMS,
    package: row?.terms?.package ?? DEFAULT_PACKAGE_TERMS,
    [p.data.kind]: p.data.terms,
  };
  await db.insert(billingConfig).values({ id: "app", invoiceTerms }).onConflictDoUpdate({ target: billingConfig.id, set: { invoiceTerms } });
  revalidate();
  return { ok: true };
}

/* ---------------- AI ---------------- */

export async function updateAiAction(input: unknown): Promise<Result> {
  await requireAdmin();
  const p = z
    .object({
      defaultPromptSummary: z.string().max(8000).optional().default(""),
      defaultPromptDraft: z.string().max(8000).optional().default(""),
      defaultPromptScore: z.string().max(8000).optional().default(""),
    })
    .safeParse(input);
  if (!p.success) return fail(p.error);
  const v = p.data;
  // Default user prompts only: the AI keys are saved by actions/admin-ai-keys.ts.
  const data = {
    defaultPromptSummary: v.defaultPromptSummary || null,
    defaultPromptDraft: v.defaultPromptDraft || null,
    defaultPromptScore: v.defaultPromptScore || null,
  };
  await db.insert(appAiConfig).values({ id: "app", ...data }).onConflictDoUpdate({ target: appAiConfig.id, set: data });
  revalidate();
  return { ok: true };
}

/* ---------------- Email delivery: SMTP ---------------- */

const emailSchema = z.object({
  enabled: z.boolean(),
  host: z.string().optional().default(""),
  port: z.number().int().min(1).max(65535),
  encryption: z.enum(["none", "starttls", "ssl", "tls"]),
  username: z.string().optional().default(""),
  password: z.string().optional().default(""),
  fromName: z.string().optional().default(""),
  fromEmail: z.string().optional().default(""),
  replyTo: z.string().optional().default(""),
});

export async function updateEmailAction(input: unknown): Promise<Result> {
  await requireAdmin();
  const p = emailSchema.safeParse(input);
  if (!p.success) return fail(p.error);
  const v = p.data;
  if (v.enabled) {
    if (!v.host.trim()) return { ok: false, error: "SMTP host is required." };
    if (!EMAIL_RE.test(v.fromEmail.trim())) return { ok: false, error: "Enter a valid “From” email." };
  }
  if (v.replyTo.trim() && !EMAIL_RE.test(v.replyTo.trim())) return { ok: false, error: "Enter a valid reply-to email." };
  const data = {
    enabled: v.enabled,
    host: v.host || "",
    port: v.port,
    encryption: v.encryption,
    secure: v.encryption === "ssl" || v.encryption === "tls",
    username: v.username || null,
    fromEmail: v.fromEmail || "",
    fromName: v.fromName || null,
    replyTo: v.replyTo || null,
    // Only overwrite the stored password when a new one was typed.
    ...(v.password ? { passwordCiphertext: encryptSecret(v.password) } : {}),
  };
  await db.insert(smtpConfig).values({ id: "app", ...data }).onConflictDoUpdate({ target: smtpConfig.id, set: data });
  revalidate();
  return { ok: true };
}

export async function sendTestEmailAction(to: unknown): Promise<Result> {
  await requireAdmin();
  const p = z.string().trim().refine((v) => EMAIL_RE.test(v), "Enter a valid email address.").safeParse(to);
  if (!p.success) return fail(p.error);
  const appName = await getAppName();
  try {
    // Always through SMTP, even while Amazon SES is the service in use.
    await sendAppEmail({
      via: "smtp",
      tag: { kind: "test", label: "SMTP test email" },
      to: p.data,
      subject: `${appName}: SMTP test email`,
      heading: "Your SMTP is working",
      lines: [
        "This is a test email from your admin settings.",
        "If it landed in your inbox, outbound email is configured correctly.",
      ],
    });
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg === SMTP_NOT_CONFIGURED) return { ok: false, error: "Save your SMTP settings first." };
    return { ok: false, error: "Couldn't send. Check the SMTP settings." };
  }
}

import "server-only";

// Payment gateway config (admin Settings → Payments), stored in
// payment_gateways with the secrets encrypted (lib/crypto). Secrets are only
// decrypted here, on the server, to call the gateway; the admin screen only
// ever learns whether each one is set.

import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { paymentGateways } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import type { GatewayId, GatewaySettings } from "@/lib/billing-model";
import type { RazorpayCreds } from "@/lib/payments/razorpay";

export const GATEWAY_IDS: GatewayId[] = ["razorpay"];

type Row = typeof paymentGateways.$inferSelect;

// Everything a page needs, with "is the secret saved" worked out in SQL. Pages
// read through these columns, never the whole row: in development React sends
// awaited server values to the browser as debug info.
const PUBLIC_COLUMNS = {
  id: paymentGateways.id,
  enabled: paymentGateways.enabled,
  mode: paymentGateways.mode,
  keyId: paymentGateways.keyId,
  hasKeySecret: sql<boolean>`${paymentGateways.keySecretCiphertext} is not null`,
  hasWebhookSecret: sql<boolean>`${paymentGateways.webhookSecretCiphertext} is not null`,
  lastTestOk: paymentGateways.lastTestOk,
  lastTestAt: paymentGateways.lastTestAt,
};

/** The whole row, secrets included: for server actions and the webhook only, never a page. */
export async function getGatewayRow(id: GatewayId): Promise<Row | undefined> {
  const [r] = await db.select().from(paymentGateways).where(eq(paymentGateways.id, id));
  return r;
}

/** Admin view of every gateway (no secrets). */
export async function listGatewaySettings(): Promise<GatewaySettings[]> {
  const rows = await db.select(PUBLIC_COLUMNS).from(paymentGateways);
  return GATEWAY_IDS.map((id) => {
    const r = rows.find((x) => x.id === id);
    return {
      id,
      enabled: r?.enabled ?? false,
      mode: r?.mode ?? "test",
      keyId: r?.keyId ?? "",
      hasKeySecret: r?.hasKeySecret ?? false,
      hasWebhookSecret: r?.hasWebhookSecret ?? false,
      lastTestOk: r?.lastTestOk ?? null,
      lastTestAt: r?.lastTestAt ? r.lastTestAt.toISOString() : null,
    };
  });
}

/** Whether checkout has a gateway to use (switched on, all three credentials
 *  saved), without reading or decrypting a secret. For pages; activeGateway()
 *  is for actually taking a payment. */
export async function gatewayAvailable(): Promise<boolean> {
  const [r] = await db.select(PUBLIC_COLUMNS).from(paymentGateways).where(eq(paymentGateways.id, "razorpay"));
  return !!(r?.enabled && r.keyId && r.hasKeySecret && r.hasWebhookSecret);
}

/** All three credentials saved (needed before a gateway can be switched on). */
export function gatewayComplete(r: Row | undefined): boolean {
  return !!(r?.keyId && r.keySecretCiphertext && r.webhookSecretCiphertext);
}

export function credsOf(r: Row): RazorpayCreds | null {
  if (!r.keyId || !r.keySecretCiphertext) return null;
  try {
    return { keyId: r.keyId, keySecret: decryptSecret(r.keySecretCiphertext) };
  } catch {
    return null; // APP_ENCRYPTION_KEY changed: the admin re-enters the secret
  }
}

export function webhookSecretOf(r: Row): string | null {
  if (!r.webhookSecretCiphertext) return null;
  try {
    return decryptSecret(r.webhookSecretCiphertext);
  } catch {
    return null;
  }
}

/** The gateway checkout uses: switched on with complete credentials, or null
 *  (then users get the "request through support" flow). */
export async function activeGateway(): Promise<{ id: GatewayId; row: Row; creds: RazorpayCreds } | null> {
  const r = await getGatewayRow("razorpay");
  if (!r?.enabled || !gatewayComplete(r)) return null;
  const creds = credsOf(r);
  return creds ? { id: "razorpay", row: r, creds } : null;
}

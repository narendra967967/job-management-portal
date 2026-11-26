import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { aiKeys, aiSettings } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import type { AiArea, AiSlot } from "@/lib/central-ai-model";
import { AI_PROVIDER_DEFAULT_MODEL, type AiProvider } from "@/lib/types";

// Central AI keys (docs/central-ai/spec.md): the primary and backup key of each
// area, decrypted for a call, and the "skip the primary" window after a
// key-level failure (D6). Read at most every 30 seconds per server; a save in
// Settings → AI clears it.

export interface AreaKey {
  slot: AiSlot;
  provider: AiProvider;
  key: string;
  /** Group (App AI) or "default" (Mock interviews AI) → model; blank = provider default. */
  models: Record<string, string>;
}

export interface AreaKeys {
  primary: AreaKey | null;
  backup: AreaKey | null;
  skipPrimaryUntil: Date | null;
}

const TTL_MS = 30_000;
let cache: { at: number; areas: Record<AiArea, AreaKeys> } | null = null;

const SKIP_COLUMN = { app: "appSkipPrimaryUntil", interviews: "interviewsSkipPrimaryUntil" } as const;

async function load(): Promise<Record<AiArea, AreaKeys>> {
  const [rows, [state]] = await Promise.all([db.select().from(aiKeys), db.select().from(aiSettings).where(eq(aiSettings.id, "app"))]);
  const area = (a: AiArea): AreaKeys => {
    const slot = (s: AiSlot): AreaKey | null => {
      const r = rows.find((x) => x.area === a && x.slot === s);
      if (!r?.keyCiphertext) return null;
      return { slot: s, provider: r.provider, key: decryptSecret(r.keyCiphertext), models: r.models ?? {} };
    };
    return { primary: slot("primary"), backup: slot("backup"), skipPrimaryUntil: state?.[SKIP_COLUMN[a]] ?? null };
  };
  return { app: area("app"), interviews: area("interviews") };
}

export async function getAreaKeys(area: AiArea): Promise<AreaKeys> {
  if (!cache || Date.now() - cache.at > TTL_MS) cache = { at: Date.now(), areas: await load() };
  return cache.areas[area];
}

/** Forget cached keys (after a save in Settings → AI, or a skip window starting). */
export function clearAiKeyCache() {
  cache = null;
}

/** The model a key uses for a group: the one set for it, or the provider's default. */
export function modelFor(k: Pick<AreaKey, "provider" | "models">, group: string): string {
  return k.models[group]?.trim() || AI_PROVIDER_DEFAULT_MODEL[k.provider];
}

/** Start skipping the primary key for a while (D6). */
export async function skipPrimary(area: AiArea, minutes: number): Promise<void> {
  const until = new Date(Date.now() + minutes * 60_000);
  try {
    await db
      .insert(aiSettings)
      .values({ id: "app", [SKIP_COLUMN[area]]: until })
      .onConflictDoUpdate({ target: aiSettings.id, set: { [SKIP_COLUMN[area]]: until } });
  } catch (e) {
    console.error("[ai-keys] couldn't record the skip window:", e instanceof Error ? e.message : e);
  }
  if (cache) cache.areas[area] = { ...cache.areas[area], skipPrimaryUntil: until };
}

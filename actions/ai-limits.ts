"use server";

// How many tries the signed-in user has left on an AI button (shown beside it).

import { z } from "zod";
import { getActiveUserId } from "@/lib/current-user";
import { aiTriesLeft } from "@/lib/ai-action-limits";
import { AI_ACTION_KEYS, type AiAction } from "@/lib/ai-action-limits-model";

const schema = z.object({
  action: z.enum(AI_ACTION_KEYS as [AiAction, ...AiAction[]]),
  leadId: z.string().uuid().nullable().optional(),
});

export async function getAiTriesLeftAction(input: unknown): Promise<{ left: number; limit: number } | null> {
  const userId = await getActiveUserId();
  const p = schema.safeParse(input);
  if (!p.success) return null;
  return aiTriesLeft(userId, p.data.action, p.data.leadId ?? null);
}

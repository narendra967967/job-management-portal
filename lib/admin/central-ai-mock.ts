// Central AI (docs/central-ai/spec.md): mock data the token limit screens use
// until phase 4 counts real usage. Delete with the phase 4 commit.

/** A user's AI tokens today and this month (Free: in total), for the meter in their Settings. */
export const MOCK_USER_TOKENS = {
  today: { used: 41_000, limit: 150_000 as number | null },
  month: { used: 1_240_000, limit: 2_200_000 as number | null },
  isFree: false,
};

/** Real cost per million tokens over the last 30 days, in rupees (phase 4 reads AI usage). */
export const MOCK_COST_PER_MTOK = 15;

import "server-only";

import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/lib/db";
import { aiInterviews, paymentOrders, user } from "@/db/schema";
import { MAX_EVALUATION_TRIES } from "./model";
import type { AdminSession, AdminSessionStatus } from "./admin-model";
import type { Difficulty } from "./model";

/** Newest started AI interviews for admin (the screen filters by date). */
const MAX_ROWS = 2000;

const STATUS: Record<string, AdminSessionStatus> = {
  completed: "completed",
  stopped: "stopped",
  failed: "failed",
  in_progress: "in_progress",
  interrupted: "in_progress",
};

export async function loadAdminSessions(): Promise<{ rows: AdminSession[]; capped: boolean }> {
  const replacement = alias(aiInterviews, "replacement");
  const list = await db
    .select({
      i: aiInterviews,
      name: user.name,
      email: user.email,
      creditNote: replacement.creditNote,
      // The same rule as the dashboard's "Reports that failed".
      // What was really paid (after any discount code), from the paid order.
      paidTotal: paymentOrders.totalAmount,
      reportFailed: sql<boolean>`${aiInterviews.status} in ('completed', 'stopped')
        and not exists (select 1 from interview_evaluations v where v.ai_interview_id = ${aiInterviews.id} and v.status = 'submitted')
        and (select count(*) from ai_interview_events e where e.interview_id = ${aiInterviews.id} and e.kind = 'evaluation_failed') >= ${MAX_EVALUATION_TRIES}`,
    })
    .from(aiInterviews)
    .innerJoin(user, eq(user.id, aiInterviews.userId))
    .leftJoin(replacement, eq(replacement.creditedFromId, aiInterviews.id))
    .leftJoin(paymentOrders, and(eq(paymentOrders.aiInterviewId, aiInterviews.id), eq(paymentOrders.status, "paid")))
    .where(and(isNotNull(aiInterviews.startedAt)))
    .orderBy(desc(aiInterviews.startedAt))
    .limit(MAX_ROWS + 1);

  const rows = list.slice(0, MAX_ROWS).flatMap(({ i, name, email, creditNote, reportFailed, paidTotal }): AdminSession[] => {
    const status = STATUS[i.status];
    if (!status || !i.startedAt) return [];
    const payment: AdminSession["payment"] =
      i.coverage === "paid"
        ? { kind: "paid", paise: paidTotal ?? i.pricePaise }
        : i.coverage === "plan"
          ? { kind: "plan" }
          : i.coverage === "credit"
            ? { kind: "credit" }
            : i.coverage === "pack"
              ? { kind: "pack" }
              : i.coverage === "coupon"
                ? { kind: "coupon" }
                : { kind: "free" };
    return [
      {
        id: i.id,
        startedAt: i.startedAt.toISOString(),
        user: { name, email },
        role: i.role,
        category: i.category,
        difficulty: i.difficulty as Difficulty,
        durationMin: i.durationMin,
        status,
        questions: i.questionsAsked,
        tokensIn: i.tokensIn,
        tokensOut: i.tokensOut,
        costPaise: i.aiCostPaise,
        payment,
        ...(creditNote ? { credited: { note: creditNote } } : {}),
        paused: i.status === "interrupted",
        problem: i.status === "failed" && !(i.endReason ?? "").endsWith("_no_answers") && i.endReason !== "abandoned",
        reportFailed: !!reportFailed,
      },
    ];
  });
  return { rows, capped: list.length > MAX_ROWS };
}

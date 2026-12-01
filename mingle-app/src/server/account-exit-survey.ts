import { prisma } from "@/lib/prisma";
import {
  sanitizeAccountExitSurvey,
  type AccountExitAction,
  type AccountExitSurveyAnswer,
} from "@/lib/account-exit-survey";

/**
 * Where the answers to the leaving questions are kept (@/lib/account-exit-survey):
 * one event-log row per delete or deactivate request that came with an answer.
 * An old app sends none, and then nothing is written.
 */
export const ACCOUNT_EXIT_SURVEY_EVENT = "account_exit_survey";

export type StoredAccountExitSurvey = AccountExitSurveyAnswer & {
  action: AccountExitAction;
  answeredAt: string;
};

/** Reads the answer from a delete/deactivate request body; never fails the request. */
export async function readAccountExitSurveyFromRequest(request: Request | undefined): Promise<AccountExitSurveyAnswer | null> {
  if (!request) return null;
  try {
    const body = await request.json() as { exitSurvey?: unknown } | null;
    return sanitizeAccountExitSurvey(body?.exitSurvey);
  } catch {
    return null;
  }
}

export async function recordAccountExitSurvey(input: {
  userId: string;
  action: AccountExitAction;
  answer: AccountExitSurveyAnswer | null;
  locale?: string | null;
}): Promise<void> {
  if (!input.answer || !input.userId) return;
  try {
    await prisma.appEventLog.create({
      data: {
        userId: input.userId,
        eventType: ACCOUNT_EXIT_SURVEY_EVENT,
        locale: input.locale ?? undefined,
        metadata: {
          action: input.action,
          satisfied: input.answer.satisfied,
          reasons: input.answer.reasons,
          ...(input.answer.feedback ? { feedback: input.answer.feedback } : {}),
        },
      },
    });
  } catch (error) {
    // Leaving must work even when the answer cannot be kept.
    console.warn("[account-exit-survey] record_failed", error instanceof Error ? error.name : "unknown");
  }
}

/** The account's most recent answer, for staff. */
export async function readLatestAccountExitSurvey(userId: string): Promise<StoredAccountExitSurvey | null> {
  const row = await prisma.appEventLog.findFirst({
    where: { userId, eventType: ACCOUNT_EXIT_SURVEY_EVENT },
    orderBy: { createdAt: "desc" },
    select: { metadata: true, createdAt: true },
  });
  const answer = sanitizeAccountExitSurvey(row?.metadata);
  if (!row || !answer) return null;
  const action = (row.metadata as { action?: unknown }).action === "deactivate" ? "deactivate" : "withdraw";
  return { ...answer, action, answeredAt: row.createdAt.toISOString() };
}

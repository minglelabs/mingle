import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PRIMARY_UI_LOCALES } from '@/i18n/mingle-locales'
import { resolveAccountExitSurveyCopy } from '@/i18n/account-exit-survey-copy'
import { ACCOUNT_EXIT_REASONS, sanitizeAccountExitSurvey, toggleAccountExitReason } from '@/lib/account-exit-survey'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

// Owner, 2026-12-01: before deleting or deactivating, ask "satisfied?" and then why.
describe('leaving questions (delete / deactivate account)', () => {
  it('keeps only a real answer: a yes/no and known reasons, each once', () => {
    expect(sanitizeAccountExitSurvey({ satisfied: true, reasons: ['expensive', 'made_up', 'expensive', 'ui'] }))
      .toEqual({ satisfied: true, reasons: ['expensive', 'ui'] })
    expect(sanitizeAccountExitSurvey({ satisfied: false })).toEqual({ satisfied: false, reasons: [] })
    expect(sanitizeAccountExitSurvey({ reasons: ['expensive'] })).toBeNull()
    expect(sanitizeAccountExitSurvey(null)).toBeNull()
  })

  it('picks and unpicks a reason', () => {
    expect(toggleAccountExitReason([], 'expensive')).toEqual(['expensive'])
    expect(toggleAccountExitReason(['expensive', 'ui'], 'expensive')).toEqual(['ui'])
  })

  it('has every question and every reason in every app language', () => {
    for (const locale of PRIMARY_UI_LOCALES) {
      const copy = resolveAccountExitSurveyCopy(locale)
      for (const text of [copy.satisfiedTitle, copy.satisfiedYes, copy.satisfiedNo, copy.reasonTitle, copy.next]) {
        expect(text.trim(), locale).not.toBe('')
      }
      for (const reason of ACCOUNT_EXIT_REASONS) expect(copy.reasons[reason]?.trim(), `${locale}/${reason}`).toBeTruthy()
    }
    expect(resolveAccountExitSurveyCopy('ko').satisfiedTitle).toBe('HashChat에 만족하셨나요?')
  })

  it('comes before the confirm step for both, and the answer goes with the request', () => {
    const page = read('../components/my-page.tsx')
    expect(page).toContain('setExitSurveyAction("withdraw");')
    expect(page).toContain('setExitSurveyAction("deactivate");')
    expect(page.match(/body: JSON\.stringify\(\{ exitSurvey: exitSurveyAnswerRef\.current \}\)/g)).toHaveLength(2)
    // Two buttons only on the first screen; the reasons are asked of satisfied people too.
    const survey = read('../components/account/account-exit-survey.tsx')
    expect(survey).toContain('data-qa="account-exit-satisfied-yes"')
    expect(survey).toContain('data-qa="account-exit-satisfied-no"')
    expect(survey).toContain('onClick={() => setSatisfied(true)}')
    for (const action of ['withdraw', 'deactivate']) {
      const route = read(`../app/api/account/${action}/route.ts`)
      expect(route).toContain(`action: "${action}",`)
      expect(route).toContain('answer: await readAccountExitSurveyFromRequest(request),')
    }
  })

  it('is kept in the event log and shown to staff on the profile', () => {
    expect(read('../server/account-exit-survey.ts')).toContain('eventType: ACCOUNT_EXIT_SURVEY_EVENT,')
    expect(read('../app/api/users/[userId]/route.ts')).toContain('exitSurvey: await readLatestAccountExitSurvey(user.id).catch(() => null),')
    expect(read('../components/staff-account-status-note.tsx')).toContain('data-testid="staff-exit-survey"')
  })
})

// Owner, 2026-12-02: a last, skippable plea for one line of feedback.
describe("exit feedback", () => {
  it("keeps the trimmed text, capped, and drops an empty one", async () => {
    const { sanitizeAccountExitSurvey, ACCOUNT_EXIT_FEEDBACK_MAX } = await import("./account-exit-survey");
    expect(sanitizeAccountExitSurvey({ satisfied: false, reasons: ["ui"], feedback: "  too slow  " })).toEqual({ satisfied: false, reasons: ["ui"], feedback: "too slow" });
    expect(sanitizeAccountExitSurvey({ satisfied: false, reasons: ["ui"], feedback: "   " })).toEqual({ satisfied: false, reasons: ["ui"] });
    expect(sanitizeAccountExitSurvey({ satisfied: true, reasons: [], feedback: "x".repeat(5000) })?.feedback).toHaveLength(ACCOUNT_EXIT_FEEDBACK_MAX);
  });

  it("has the plea in every app language", async () => {
    const { PRIMARY_UI_LOCALES } = await import("@/i18n/mingle-locales");
    const { resolveAccountExitSurveyCopy } = await import("@/i18n/account-exit-survey-copy");
    const en = resolveAccountExitSurveyCopy("en");
    for (const locale of PRIMARY_UI_LOCALES) {
      const copy = resolveAccountExitSurveyCopy(locale);
      for (const key of ["feedbackTitle", "feedbackBody", "feedbackPlaceholder", "feedbackSend", "feedbackSkip"] as const) {
        expect(copy[key], `${locale} ${key}`).toBeTruthy();
        if (locale !== "en") expect(copy[key], `${locale} ${key}`).not.toBe(en[key]);
      }
    }
    expect(resolveAccountExitSurveyCopy("ko").feedbackTitle).toBe("저희 아직 많이 부족하죠.");
  });
});

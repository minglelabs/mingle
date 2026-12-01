"use client";

import { Check, X } from "lucide-react";
import { useMemo, useState } from "react";
import { resolveAccountExitSurveyCopy } from "@/i18n/account-exit-survey-copy";
import {
  ACCOUNT_EXIT_REASONS,
  toggleAccountExitReason,
  type AccountExitReason,
  type AccountExitSurveyAnswer,
} from "@/lib/account-exit-survey";

/**
 * Asked before an account is deleted or deactivated (@/lib/account-exit-survey):
 * first only two big buttons, satisfied or not; then the reasons, several at
 * once, asked of satisfied people too. `onDone` hands the answer on to the
 * confirm step; closing asks nothing more and deletes nothing.
 */
export default function AccountExitSurvey({
  locale,
  onDone,
  onClose,
}: {
  locale: string;
  onDone: (answer: AccountExitSurveyAnswer) => void;
  onClose: () => void;
}) {
  const copy = useMemo(() => resolveAccountExitSurveyCopy(locale), [locale]);
  const [satisfied, setSatisfied] = useState<boolean | null>(null);
  const [reasons, setReasons] = useState<AccountExitReason[]>([]);

  return (
    <div
      data-qa="account-exit-survey"
      role="dialog"
      aria-modal="true"
      aria-label={satisfied === null ? copy.satisfiedTitle : copy.reasonTitle}
      className="keyboard-safe fixed inset-0 z-[125] flex flex-col bg-white px-5 text-slate-950"
      style={{
        paddingTop: "calc(env(safe-area-inset-top, 0px) + 12px)",
        paddingBottom: "max(calc(env(safe-area-inset-bottom, 0px) + 16px), 20px)",
      }}
    >
      <div className="flex justify-end">
        <button
          type="button"
          data-qa="account-exit-survey-close"
          onClick={onClose}
          aria-label={copy.close}
          className="flex h-10 w-10 items-center justify-center rounded-full text-gray-400 active:bg-gray-100"
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      {satisfied === null ? (
        <div className="flex min-h-0 flex-1 flex-col justify-center pb-10">
          <p className="text-center text-[1.5rem] font-extrabold leading-snug">{copy.satisfiedTitle}</p>
          <div className="mt-8 grid gap-3">
            <button
              type="button"
              data-qa="account-exit-satisfied-yes"
              onClick={() => setSatisfied(true)}
              className="flex h-[4.5rem] items-center justify-center rounded-2xl bg-amber-500 px-4 text-[1.2rem] font-bold text-white shadow-sm active:bg-amber-600"
            >
              {copy.satisfiedYes}
            </button>
            <button
              type="button"
              data-qa="account-exit-satisfied-no"
              onClick={() => setSatisfied(false)}
              className="flex h-[4.5rem] items-center justify-center rounded-2xl border border-gray-200 bg-gray-50 px-4 text-[1.2rem] font-bold text-slate-800 active:bg-gray-100"
            >
              {copy.satisfiedNo}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <p className="mt-2 text-[1.35rem] font-extrabold leading-snug">{copy.reasonTitle}</p>
          <p className="mt-1.5 text-[0.9rem] text-gray-500">{copy.reasonHint}</p>
          <div className="mt-5 min-h-0 flex-1 space-y-2 overflow-y-auto pb-3">
            {ACCOUNT_EXIT_REASONS.map((reason) => {
              const picked = reasons.includes(reason);
              return (
                <button
                  key={reason}
                  type="button"
                  data-qa={`account-exit-reason-${reason}`}
                  aria-pressed={picked}
                  onClick={() => setReasons((current) => toggleAccountExitReason(current, reason))}
                  className={`flex min-h-[3.4rem] w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left text-[1rem] font-semibold leading-snug ${
                    picked ? "border-amber-500 bg-amber-50 text-slate-950" : "border-gray-200 bg-white text-slate-700"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                      picked ? "border-amber-500 bg-amber-500 text-white" : "border-gray-300 bg-white text-transparent"
                    }`}
                  >
                    <Check size={15} strokeWidth={3} />
                  </span>
                  <span className="min-w-0 flex-1">{copy.reasons[reason]}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            data-qa="account-exit-survey-next"
            disabled={reasons.length === 0}
            onClick={() => onDone({ satisfied, reasons })}
            className="mt-2 flex h-14 shrink-0 items-center justify-center rounded-2xl bg-amber-500 text-[1.05rem] font-bold text-white shadow-sm active:bg-amber-600 disabled:bg-gray-200 disabled:text-gray-400 disabled:shadow-none"
          >
            {copy.next}
          </button>
        </div>
      )}
    </div>
  );
}

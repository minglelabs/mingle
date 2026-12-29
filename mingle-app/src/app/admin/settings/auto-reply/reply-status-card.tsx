import type { AutoReplyStatus } from '@/server/operator-auto-reply/status'
import { describeReplyStatus, type ReplyStatusTone } from '../_lib/reply-status-copy'

const DOT: Record<ReplyStatusTone, string> = {
  good: 'bg-emerald-500',
  waiting: 'bg-amber-500',
  bad: 'bg-rose-500',
  off: 'bg-slate-300',
}

/** Whether the replies are going out right now (owner, 2026-12-30: "중간중간에 어떻게 확인하지.."). */
export function ReplyStatusCard({ status, now }: { status: AutoReplyStatus; now: Date }) {
  const { tone, headline, hint, rows } = describeReplyStatus(status, now)
  return (
    <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="지금 상태" data-qa="reply-status">
      <p className="flex items-center gap-2 text-[17px] font-bold text-slate-900">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${DOT[tone]}`} aria-hidden="true" />
        {headline}
      </p>
      {hint ? <p className="mt-1 break-words text-sm leading-6 text-slate-600">{hint}</p> : null}
      <dl className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-3 py-2 text-sm">
            <dt className="shrink-0 text-slate-500">{label}</dt>
            <dd className="min-w-0 break-words text-right font-medium text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 break-words text-sm leading-6 text-slate-500">
        답장이 15분 넘게 밀리면 알림 설정에 있는 계정으로 알림이 갑니다. 맥은 화면을 잠가도 계속 답하고, 잠들거나 꺼지면 깨어날 때까지 기다립니다.
      </p>
    </section>
  )
}

import type { AutoReplyStatus } from '@/server/operator-auto-reply/status'

export type ReplyStatusTone = 'good' | 'waiting' | 'bad' | 'off'

function ago(at: Date | null, now: Date): string {
  if (!at) return '없음'
  const minutes = Math.max(0, Math.floor((now.getTime() - at.getTime()) / 60_000))
  if (minutes < 1) return '방금'
  if (minutes < 60) return `${minutes}분 전`
  return minutes < 24 * 60 ? `${Math.floor(minutes / 60)}시간 전` : '하루 넘게 전'
}

/** The state in one line, and the numbers under it. */
export function describeReplyStatus(status: AutoReplyStatus, now: Date): {
  tone: ReplyStatusTone
  headline: string
  hint: string | null
  lastReply: string
  rows: Array<[label: string, value: string]>
} {
  const { cli, api } = status.today
  const [tone, headline, hint]: [ReplyStatusTone, string, string | null] = !status.enabled
    ? ['off', 'AI 자동 답장이 꺼져 있어요', null]
    : (status.late ?? 0) > 0
      ? ['bad', '답장이 밀리고 있어요', status.writer === 'alive'
        ? '맥은 켜져 있어요. 클로드 사용 한도나 로그인을 확인해 주세요.'
        : '맥이 꺼졌거나 잠들었어요. 맥을 켜면 이어서 나가요.']
      : status.writer === 'alive'
        ? ['good', '잘 나가고 있어요', null]
        : status.writer === 'away'
          ? ['waiting', '맥이 조용해요', '맥이 꺼졌거나 잠들었어요. 답할 메시지가 오면 맥이 켜질 때까지 기다려요.']
          : ['waiting', 'Haiku가 대신 답하고 있어요', '맥이 2시간 넘게 꺼져 있어요. 맥을 켜면 클로드 CLI가 다시 답해요.']
  return {
    tone,
    headline,
    hint,
    lastReply: ago(status.lastReplyAt, now),
    rows: [
      ['마지막 답장', ago(status.lastReplyAt, now)],
      ['오늘 나간 답장', api > 0 ? `${cli + api}개 (클로드 CLI ${cli} · Haiku ${api})` : `${cli}개 (모두 클로드 CLI)`],
      ...(status.late === null ? [] : [['15분 넘게 밀린 답장', `${status.late}개`] as [string, string]]),
      ['맥의 마지막 신호', ago(status.heardAt, now)],
    ],
  }
}

import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { generateAutoReply, type AutoReplyContext } from './generate'
import { FAMILIAR_TURNS, accountTone, readMoment, replyTone, toneInstruction } from './tone'

const ids = Array.from({ length: 600 }, (_, i) => `op_${i}`)
const share = (gender: string, tone: number) => ids.filter((id) => accountTone(id, gender) === tone).length / ids.length

const context = (last: string) => ({
  profile: { language: 'ko', languageName: 'Korean', gender: 'male' }, shape: 'plain', sleepPhase: 'awake', baseTone: 0,
  transcript: [{ from: 'them', at: 'x', text: 'hi' }, { from: 'me', at: 'x', text: 'hi' }, { from: 'them', at: 'y', text: last }],
}) as unknown as AutoReplyContext

describe('how dry a reply is (owner, 2026-12-25: not the same for everyone, and by the moment)', () => {
  it('gives each account its own temperature, men mostly flat', () => {
    expect(accountTone('op_1', 'male')).toBe(accountTone('op_1', 'male'))
    expect(share('male', 0)).toBeGreaterThan(0.45)
    expect(share('male', 2)).toBeLessThan(0.12)
    expect(share('female', 0)).toBeLessThan(0.35)
    expect(share('female', 2)).toBeGreaterThan(0.15)
  })

  it('warms up when it matters, and a little once the two know each other', () => {
    expect(replyTone(0, 'ordinary', 1)).toBe(0)
    expect(replyTone(0, 'ordinary', FAMILIAR_TURNS)).toBe(1)
    expect(replyTone(2, 'ordinary', 1)).toBe(2)
    expect(replyTone(0, 'hard_time', 1)).toBe(1)
    expect(replyTone(1, 'good_news', 1)).toBe(2)
    expect(replyTone(0, 'joke', 1)).toBe(0)
  })

  it('takes anything it cannot read as ordinary', () => {
    expect(readMoment({ moment: 'hard_time' })).toBe('hard_time')
    expect(readMoment({ moment: 'party' })).toBe('ordinary')
    expect(readMoment(null)).toBe('ordinary')
    expect(toneInstruction(1, 'ordinary')).not.toContain('\n')
  })

  it('tells the writer the one tone, in place of the usual form', async () => {
    const generate = vi.fn().mockResolvedValueOnce('hard_time').mockResolvedValueOnce('헐 괜찮아?')
    expect(await generateAutoReply(context('강아지가 아파'), { generate, model: 'm' })).toBe('헐 괜찮아?')
    const { instructions } = generate.mock.calls[1][0]
    expect(instructions).toContain('Tone: relaxed')
    expect(instructions).toContain('Something is hard for them')
    expect(instructions).not.toContain('This time:')
  })

  it('still answers when the moment cannot be read', async () => {
    const generate = vi.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce('ㅇㅇ')
    expect(await generateAutoReply(context('밥 먹었어'), { generate, model: 'm' })).toBe('ㅇㅇ')
    expect(generate.mock.calls[1][0].instructions).toContain('Tone: flat')
  })
})

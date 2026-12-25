import { SchemaType, type ResponseSchema } from '@google/generative-ai'
import { seededRandom } from '@/server/operator-avatars/taxonomy'

/**
 * How dry a reply is (owner, 2026-12-25: "건조함이랑 건조하지 않음이랑
 * 인공지능들이 잘 구분을 못하던데, 오히려 타이밍 맞춰서 … 조절해야 돼").
 *
 * The model is not asked to balance it. One call only says what kind of
 * moment this is; the server works out the tone from the account, how long
 * the two have talked, and the moment; the writer gets that one tone.
 */
export const MOMENTS = ['ordinary', 'joke', 'good_news', 'hard_time', 'opening_up'] as const
export type Moment = (typeof MOMENTS)[number]
/** 0 flat, 1 relaxed, 2 warm. */
export type Tone = 0 | 1 | 2

export const MOMENT_INSTRUCTIONS = [
  'You read the end of a one-to-one chat. "me" and "them" are the two people. Say what kind of moment the latest messages of "them" are. Judge only what they wrote since "me" last wrote; the rest is context.',
  'ordinary: everything normal, and nearly every message is this: small talk, what they ate or do, answers, questions, plans, hobbies, greetings, holidays, being a little tired, polite compliments, happy emoji.',
  'joke: they are clearly being funny or teasing, and a friend would laugh. Laughter marks alone (ㅋㅋ, haha, 笑) are ordinary.',
  'good_news: something that really matters went well for them: passed an exam, got a job, a birthday, won something. A nice day out or good food is ordinary.',
  'hard_time: something really hurts or worries them: illness, a loss, a breakup, failing, a fight, being lonely. Work being busy or feeling sleepy is ordinary.',
  'opening_up: they tell something personal they would not tell anyone, or sincerely ask what "me" feels or thinks about something that matters.',
  'When in doubt, answer ordinary.',
  'Answer with JSON: {"moment": "<one of the five>"}.',
].join('\n')

export const MOMENT_SCHEMA: ResponseSchema = {
  type: SchemaType.OBJECT,
  properties: { moment: { type: SchemaType.STRING } },
  required: ['moment'],
}

export function readMoment(value: unknown): Moment {
  const moment = (value as { moment?: unknown } | null)?.moment
  return MOMENTS.find((item) => item === moment) ?? 'ordinary'
}

/** The account's own temperature, fixed by its id: men mostly flat, women mostly relaxed, a few of each otherwise. */
export function accountTone(userId: string, gender: string | null): Tone {
  const roll = seededRandom(`reply-tone:${userId}`)()
  const [flat, relaxed] = gender === 'male' ? [0.55, 0.95] : [0.25, 0.75]
  return roll < flat ? 0 : roll < relaxed ? 1 : 2
}

/** After this many own messages in the room the two know each other, and a flat account loosens up. */
export const FAMILIAR_TURNS = 8

export function replyTone(base: Tone, moment: Moment, ownTurns: number): Tone {
  const familiar: Tone = base === 0 && ownTurns >= FAMILIAR_TURNS ? 1 : base
  if (moment === 'ordinary' || moment === 'joke') return familiar
  return familiar === 0 ? 1 : 2
}

const TONES: Record<Tone, string> = {
  0: 'Tone: flat. A few plain words, no laughter, no "~", no emoji, no crying marks, no exclamation marks. Curt, not rude.',
  1: 'Tone: relaxed. Plain and easy, like texting someone you get along with. At most one small mark of ease in the message (short laughter, a "~"), and none in most messages.',
  2: 'Tone: warm. You like talking to this person and it shows a little: a softer ending or one short laugh. Still short, still no praise or cheering.',
}

/** What the moment asks for; it replaces the reply form (`REPLY_SHAPES`) except when the moment is ordinary. */
const MOMENT_LINES: Record<Exclude<Moment, 'ordinary'>, string> = {
  joke: 'They are joking. Laugh the way people type it in this language, or throw one short line back in the same spirit. Do not explain the joke and do not ask a question.',
  good_news: 'Something good really happened to them. This is where you are not dry: be glad in one short burst, the way a friend blurts it out ("헐 축하해", "omg congrats"), then at most a very short question about it. No speech about their hard work.',
  hard_time: 'Something is hard for them right now. This is where you are not dry: drop the small talk and any laughter, and react the way a friend does in a few plain words ("헐 괜찮아?", "oh no, what happened"). No advice, no "cheer up", no saying it will be fine, no change of subject.',
  opening_up: 'They said something personal or sincerely asked you something. Take it seriously: answer honestly and plainly in one or two short sentences. No jokes and no laughter.',
}

export function toneInstruction(tone: Tone, moment: Moment): string {
  return moment === 'ordinary' ? TONES[tone] : `${TONES[tone]}\n${MOMENT_LINES[moment]}`
}

import { SchemaType, type ResponseSchema } from '@google/generative-ai'
import { getSttLanguageDisplayName } from '@/lib/stt-languages'
import { generateJson, type GenerateJsonRequest, OPERATOR_TEXT_OPUS_UNTIL, operatorTextModel } from '@/server/llm/generate-json'
import { IMMERSION_RULE, reserveLearnerPlan, reservePosterProfile, type LearningLanguage } from '@/server/operator-post-reserve/generate'
import { hasContactDetails } from '@/server/operators/persona-rules'

/**
 * Writes one comment by an operator account on someone's post. Comments on
 * language-exchange apps are short (about 20 characters at the median): a
 * compliment, an answer to the post's question, an offer to talk, a small
 * joke, or encouragement for a learner. The commenter keeps the voice it
 * posts in (`poster-profile.ts`).
 */
export const OPERATOR_COMMENT_GENERATED_MAX_CHARS = 200
/**
 * A comment (not a reply) is the shortest thing written: staff 2026-11-25
 * found them rambling (median 33, one in ten over 69 characters). Longer
 * ones are thrown away and written again.
 */
export const OPERATOR_TOP_COMMENT_MAX_CHARS = 45
const CALL_TIMEOUT_MS = 60_000
/**
 * Every operator comment and reply goes to the Anthropic API, never the ChatGPT
 * pool: Opus 5.5 through 2027-01-09 (KST), Haiku 5.5 after (operatorTextModel).
 */
export const OPERATOR_COMMENT_OPUS_UNTIL = OPERATOR_TEXT_OPUS_UNTIL

export function operatorCommentDefaultModel(now: Date = new Date()): string {
  return operatorTextModel(now)
}

/** Comments between operator accounts (OPERATOR_COMMENT_MODEL overrides). */
export function resolveOperatorCommentModel(env: NodeJS.ProcessEnv = process.env, now: Date = new Date()): string {
  return env.OPERATOR_COMMENT_MODEL?.trim() || operatorCommentDefaultModel(now)
}

/** Replies to a real person's comment (OPERATOR_REAL_REPLY_MODEL overrides). */
export function resolveRealUserReplyModel(env: NodeJS.ProcessEnv = process.env, now: Date = new Date()): string {
  return env.OPERATOR_REAL_REPLY_MODEL?.trim() || operatorCommentDefaultModel(now)
}

export const COMMENT_KINDS: ReadonlyArray<{ key: string; weight: number; brief: string }> = [
  // The largest share (owner, 2026-12-02): most real comments are a word or two, yet about this very post.
  { key: 'tiny', weight: 8, brief: 'the shortest reaction this exact post would get: one to three words, or laughter, or one emoji with a word. It must name or clearly react to the one thing in this post (a food post: the dish and a craving; a tired post: a groan back), never a reaction that fits any post' },
  { key: 'answer', weight: 4, brief: 'answer what the post asks in a few words (just the answer, no explanation)' },
  { key: 'reaction', weight: 4, brief: 'react in two to five words to the specific thing in the post, not a generic compliment' },
  { key: 'offer', weight: 2, brief: 'offer to talk, in a few words' },
  { key: 'joke', weight: 1.5, brief: 'a small tease or joke about the post, a few words' },
  { key: 'question', weight: 2, brief: 'one very short question about the post, a few words' },
  { key: 'encourage', weight: 1.5, brief: 'a few words of encouragement, or fixing one mistake in a few words if the author is clearly learning the commenter\'s own language' },
]

type Random = () => number

/** What a reply in a comment thread does: the post's author answering a comment, or another reader joining in. */
export const AUTHOR_REPLY_KINDS: ReadonlyArray<{ key: string; weight: number; brief: string }> = [
  // Short first (owner, 2026-12-02): an author mostly answers in a few words, and rarely asks back.
  { key: 'tiny', weight: 6, brief: 'two to four words back that fit this exact comment: laughter and a word, a short "right?", a quick yes or no. No question back, no second clause' },
  { key: 'answer', weight: 4, brief: 'answer what the comment asks in a few words, or say one concrete thing back about what it says' },
  { key: 'thanks', weight: 1.5, brief: 'a thank-you of two or three words in their own words' },
  { key: 'reaction', weight: 2.5, brief: 'react in a few words to what the comment says' },
  { key: 'ask_back', weight: 0.5, brief: 'ask the commenter one short question back' },
  { key: 'joke', weight: 1.2, brief: 'joke along with the comment' },
]

export const OTHER_REPLY_KINDS: ReadonlyArray<{ key: string; weight: number; brief: string }> = [
  { key: 'tiny', weight: 5, brief: 'two to four words that fit this exact comment: laughter and a word, a short agreement, a quick "same". No second clause' },
  { key: 'agree', weight: 3, brief: 'agree with the comment in their own words, adding one small thing' },
  { key: 'add', weight: 2.5, brief: 'add one small fact or experience of their own to what the comment says' },
  { key: 'joke', weight: 2, brief: 'joke along with the comment' },
  { key: 'question', weight: 1.5, brief: 'ask the commenter one short question' },
]

function pickKind(kinds: ReadonlyArray<{ key: string; weight: number; brief: string }>, random: Random): { key: string; brief: string } {
  const total = kinds.reduce((sum, kind) => sum + kind.weight, 0)
  let roll = random() * total
  for (const kind of kinds) {
    roll -= kind.weight
    if (roll < 0) return kind
  }
  return kinds[0]
}

export function pickCommentKind(random: Random = Math.random): { key: string; brief: string } {
  return pickKind(COMMENT_KINDS, random)
}

export type CommenterPersona = {
  id: string
  name: string | null
  bio: string | null
  age: number | null
  city: string | null
  country: string | null
  /** The commenter's own language. */
  language: string
  /** The profile's 관심 언어 with their 1-5 level. */
  learning?: LearningLanguage[]
  gender?: string | null
}

/**
 * The language a commenter writes in: their own when the post is in it; the
 * post's language when they are learning it; otherwise their own, which the
 * app translates for the reader.
 */
export function commentLanguageFor(commenter: Pick<CommenterPersona, 'id' | 'language'>, postLanguage: string | null): { language: string; asLearner: boolean } {
  const own = commenter.language.toLowerCase().split('-')[0]
  const post = (postLanguage ?? '').toLowerCase().split('-')[0]
  if (!post || post === own) return { language: commenter.language, asLearner: false }
  const learner = reserveLearnerPlan(commenter.id, commenter.language)
  if (learner.language === post) return { language: post, asLearner: true }
  return { language: commenter.language, asLearner: false }
}

/** A donut photo got "what did you eat?" and a photo-only post got "Empty post?" (owner, 2026-12-10). */
export const PHOTO_RULE =
  'The photo: "post.photo" is what the post\'s photo shows; treat it as something the commenter is looking at. Never ask what the photo already shows (no "what did you eat?" under a photo of the food) and never contradict it. When "post.photoUnseen" is true the post has a photo that you were not shown: never call the post empty or blank, never ask why there is nothing, and never guess what is in the photo; write something short that fits any photo or goes with the text. A post is only empty when it has no text, no "post.photo" and "post.photoUnseen" is false.'

export function buildCommentInstructions(language: string, reply = false): string {
  const languageName = getSttLanguageDisplayName(language, 'en') || language
  return [
    ...(reply
      ? [
          'You ghostwrite one reply in a comment thread under a post on HashChat, an app where people from different countries chat and learn each other\'s languages.',
          'The input JSON has "commenter" (who is writing the reply), "voice" (their typing habits), "post" (the text, its language and, if it has one, what its photo shows), "replyingTo" (the comment being answered), "thread" (replies already under it), "asPostAuthor" (true when the replier wrote the post) and "kind" (what this reply does).',
        ]
      : [
          'You ghostwrite one comment that a person leaves under someone else\'s post on HashChat, an app where people from different countries chat and learn each other\'s languages.',
          'The input JSON has "commenter" (who is writing), "voice" (their typing habits), "post" (the text, its language and, if it has one, what its photo shows), "existingComments" and "kind" (what this comment does).',
        ]),
    `Write the ${reply ? 'reply' : 'comment'} in ${languageName} (${language}). If "asLearner" is true the commenter is still learning that language, at the level in "learnerLevel": keep it very simple and let the level show. Otherwise write the way a native speaker of the commenter's age types on their phone.`,
    `One language only (owner, 2026-12-02): every word is ${languageName}. Never add a second language, a translation of yourself, or a phrase in the commenter's own language after it, even when "asLearner" is true; a learner who lacks a word says less. A name or a word everyone borrows (a brand, "ok") is fine.`,
    reply
      ? 'Length: a few words, often not even a full sentence; one short sentence at most, and a second one only when a real question needs it. Never a paragraph, no small talk added around it, and do not close with a polite question to keep the chat going.'
      : 'Length: as short as possible (staff, 2026-11-25): a few words, one line, no second sentence. Most real comments are under 15 characters and none here may pass 40. No lead-in, no explanation, no story from their own life.',
    reply
      ? 'Answer the comment in "replyingTo" directly and do what "kind" says. When "asPostAuthor" is true you are the person who wrote the post, answering someone under it; otherwise you are another reader joining in. No stock "thanks for the comment", and do not repeat anything already in "thread".'
      : 'Do what "kind" says, about the specific thing in this post. No generic praise that would fit any post, no summary of the post, no advice, no "thanks for sharing", and do not repeat what an existing comment already says.',
    ...(reply
      ? ['When "replyingTo" is rude, mocking, condescending or trolling, forget "kind" and answer the way a real person with some backbone would: a dry or sarcastic comeback, teasing it right back, or an unbothered brush-off ("ok lol", "sure, if you say so"). Never moralize, lecture, explain why it was rude, apologize, or stay sweet about it. Keep it light and short; no swearing or slurs, and never go after their looks, nationality, race, gender, age or body, and no threats.']
      : []),
    'It does not have to be a tidy sentence: fragments, dropped particles and plain laughter are how people comment. Do not echo the post\'s own words back as the whole comment, and do not end with a trailing "..." or "~" out of habit.',
    'Follow "voice" for register, laughter, emoji and punctuation, lightly: a quirk from "voice" appears in at most one comment in three, so usually leave it out. No hashtags.',
    'Do not claim to have visited a place the post mentions, and do not name a specific shop, restaurant or business unless the post already names it.',
    'Only say what the post, its photo description, the thread or the commenter\'s profile supports. When the comment asks about something you cannot know (a detail of the photo, what exactly is in it, a fact you are not sure of), answer vaguely or casually, or turn it back with a question; never invent a confident specific.',
    PHOTO_RULE,
    'Never include contact details, links, other apps, @mentions or phone numbers, and never mention being an AI.',
    IMMERSION_RULE,
    'Answer with JSON: {"text": "<the comment>"}.',
  ].join('\n')
}

const RESPONSE_SCHEMA: ResponseSchema = {
  type: SchemaType.OBJECT,
  properties: { text: { type: SchemaType.STRING } },
  required: ['text'],
}

const SCRIPT_GROUPS: ReadonlyArray<readonly [string, RegExp]> = [
  ['hangul', /\p{Script=Hangul}/u],
  ['kana', /[\p{Script=Hiragana}\p{Script=Katakana}]/u],
  ['han', /\p{Script=Han}/u],
  ['thai', /\p{Script=Thai}/u],
  ['cyrillic', /\p{Script=Cyrillic}/u],
  ['arabic', /\p{Script=Arabic}/u],
  ['devanagari', /\p{Script=Devanagari}/u],
  ['latin', /\p{Script=Latin}/u],
]

/**
 * True when a comment is written in two scripts at once ("치마 예뻐요~ 格子裙很適合",
 * "7층 진짜 no gracias"): every learner account did it the same way, which
 * read as machine-written (owner, 2026-12-02). Japanese keeps its kanji with
 * its kana; a short borrowed word (a brand, "ok", "MBTI") is not a second
 * language.
 */
export function mixesScripts(text: string): boolean {
  const counts = new Map<string, number>()
  for (const char of text) {
    const group = SCRIPT_GROUPS.find(([, pattern]) => pattern.test(char))?.[0]
    if (group) counts.set(group, (counts.get(group) ?? 0) + 1)
  }
  if (counts.has('kana') && counts.has('han')) {
    counts.set('kana', (counts.get('kana') ?? 0) + (counts.get('han') ?? 0))
    counts.delete('han')
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1])
  if (ranked.length < 2) return false
  const total = ranked.reduce((sum, [, count]) => sum + count, 0)
  // Any second script of three letters or more; Latin letters need more, since words are borrowed in them.
  return ranked.slice(1).some(([group, count]) => (group === 'latin' ? count >= 6 && count / total >= 0.25 : count >= 3))
}

/** A usable comment text, or null. */
export function cleanGeneratedComment(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const text = raw.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim()
  if (!text || Array.from(text).length > OPERATOR_COMMENT_GENERATED_MAX_CHARS) return null
  if (hasContactDetails(text) || /(^|\s)#\S/.test(text)) return null
  return text
}

type GenerateFn = <T>(request: GenerateJsonRequest<T>) => Promise<T>

/** One model call. Returns the comment and its language, or null when the answer is unusable. Throws `LlmError` when the call fails. */
export async function generateOperatorComment(args: {
  commenter: CommenterPersona
  /** `hasPhoto` with no `photo`: the post has a photo nobody could describe, so the writer is told not to call it empty. */
  post: { text: string | null; language: string | null; photo?: string | null; hasPhoto?: boolean }
  existingComments: string[]
  /** Set for a reply: the comment answered, what is already under it, and whether the replier wrote the post. */
  replyTo?: { text: string; language: string | null; thread: string[]; asPostAuthor: boolean }
  /** The comment answered was written by a real person: write it with `resolveRealUserReplyModel`. */
  toRealUser?: boolean
  generate?: GenerateFn
  random?: Random
}): Promise<{ text: string; language: string; kind: string } | null> {
  const profile = reservePosterProfile(args.commenter.id, args.commenter.gender ?? null)
  // A reply follows the language of the comment it answers, the same way a comment follows the post.
  const choice = commentLanguageFor(args.commenter, args.replyTo ? args.replyTo.language ?? args.post.language : args.post.language)
  const learner = reserveLearnerPlan(args.commenter.id, args.commenter.language, args.commenter.learning)
  const random = args.random ?? Math.random
  const kind = args.replyTo ? pickKind(args.replyTo.asPostAuthor ? AUTHOR_REPLY_KINDS : OTHER_REPLY_KINDS, random) : pickCommentKind(random)
  // A comment that mixes two languages, or comes out too long, is written once more before giving up.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const answer = await (args.generate ?? generateJson)({
      instructions: buildCommentInstructions(choice.language, Boolean(args.replyTo)),
      input: {
        commenter: { name: args.commenter.name, bio: args.commenter.bio, age: args.commenter.age, city: args.commenter.city, country: args.commenter.country },
        voice: profile.voice,
        asLearner: choice.asLearner,
        learnerLevel: choice.asLearner ? learner.level.brief : null,
        post: { text: args.post.text ?? '', language: args.post.language, photo: args.post.photo ?? null, photoUnseen: Boolean(args.post.hasPhoto) && !args.post.photo },
        ...(args.replyTo
          ? { replyingTo: args.replyTo.text, thread: args.replyTo.thread.slice(-6), asPostAuthor: args.replyTo.asPostAuthor }
          : { existingComments: args.existingComments.slice(-8) }),
        kind: kind.brief,
      },
      responseSchema: RESPONSE_SCHEMA,
      validate: (value) => (value as { text?: unknown } | null)?.text,
      model: args.toRealUser ? resolveRealUserReplyModel() : resolveOperatorCommentModel(),
      provider: 'direct',
      temperature: 1,
      maxOutputTokens: 1024,
      timeoutMs: CALL_TIMEOUT_MS,
    })
    const text = cleanGeneratedComment(answer)
    if (text && mixesScripts(text)) continue
    // A long comment is never posted.
    if (text && !args.replyTo && Array.from(text).length > OPERATOR_TOP_COMMENT_MAX_CHARS) continue
    return text ? { text, language: choice.language, kind: kind.key } : null
  }
  return null
}

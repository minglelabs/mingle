import { SchemaType, type ResponseSchema } from '@google/generative-ai'
import { prisma } from '@/lib/prisma'
import { zipInterestLanguages } from '@/lib/interest-languages'
import { getSttLanguageDisplayName, sanitizeSttLanguageSelection } from '@/lib/stt-languages'
import { reserveLearnerPlan, reservePosterProfile } from '@/server/operator-post-reserve/generate'
import { generateJson, type GenerateJsonRequest, OPERATOR_TEXT_MODEL } from '@/server/llm/generate-json'
import { CliReplyMissed } from '@/server/llm/cli-writer'
import { isPhotoMessageMetadata } from '@/server/operator-inbox/staff-translate'
import { isWordlessVoiceMessageMetadata } from '@/lib/voice-message'
import { usesLettersOf } from '@/server/llm/language-letters'
import { MOMENT_INSTRUCTIONS, MOMENT_SCHEMA, accountTone, readMoment, replyTone, toneInstruction, type Moment, type Tone } from './tone'
import { seededRandom } from '@/server/operator-avatars/taxonomy'
import { describeLocalTime, operatorSleepState, operatorTimeZone, type SleepPhase } from './sleep'

/**
 * Writes one chat reply as an operator account when staff did not answer in
 * time. The model sees everything known about the account (its whole profile,
 * the posting voice its posts are written in, its posts and its own recent
 * comments), the public profile and recent posts of the person it is talking
 * to, and the last 30 messages of the room. Nothing here sends
 * anything; `./worker.ts` decides when to call it and sends the result
 * through the same path as a staff reply.
 */
export const AUTO_REPLY_TRANSCRIPT_TURNS = 30
export const AUTO_REPLY_MAX_POSTS = 50
export const AUTO_REPLY_MAX_COMMENTS = 20
export const AUTO_REPLY_MAX_REPLY_CHARS = 600
/** Public posts of the other person the model may look at, newest first. */
export const AUTO_REPLY_MAX_COUNTERPART_POSTS = 10
const POST_MAX_CHARS = 500
const COMMENT_MAX_CHARS = 200
const MESSAGE_MAX_CHARS = 1000
const CALL_TIMEOUT_MS = 30_000

/** For when the Claude CLI on the staff Mac (Opus 5.6, llm/cli-writer.ts) has been gone too long: GPT-6 Luna on the OpenAI API (OPERATOR_AUTO_REPLY_MODEL overrides). */
export function resolveAutoReplyModel(env: NodeJS.ProcessEnv = process.env): string {
  return env.OPERATOR_AUTO_REPLY_MODEL?.trim() || OPERATOR_TEXT_MODEL
}

export type AutoReplyContext = {
  profile: {
    name: string | null
    handle: string | null
    bio: string | null
    age: number | null
    nationality: string | null
    city: string | null
    country: string | null
    /** The language the reply must be written in (primaryLanguages[0]). */
    language: string
    languageName: string
    gender: string | null
    /** ISO country of the persona (nationality shown as the flag). */
    nationalityCountry: string | null
    primaryLanguages: string[]
    /** Languages the persona is learning, with the 1-5 level shown on the profile. */
    learningLanguages: Array<{ language: string; level: number | null }>
    usagePurpose: string | null
    joinedAt: string
  }
  /** How this persona types: its register, and one habit now and then (`replyHabits`). */
  voice: { habits: string[]; learner: { language: string; level: string } | null }
  /** The account's own posts, newest first. */
  posts: Array<{ publishedAt: string; text: string }>
  /** Comments the account left on posts, newest first, with the post they answer. */
  comments: Array<{ at: string; text: string; onPost: string }>
  counterpartName: string | null
  /**
   * What the other person shows on their own profile, and their latest public
   * posts: what anyone opening the profile would see. Null when it cannot be read.
   */
  counterpart: {
    name: string | null
    bio: string | null
    age: number | null
    gender: string | null
    nationalityCountry: string | null
    city: string | null
    country: string | null
    primaryLanguages: string[]
    learningLanguages: Array<{ language: string; level: number | null }>
    usagePurpose: string | null
    joinedAt: string
    posts: Array<{ publishedAt: string; text: string }>
  } | null
  /** Oldest first; `me` is the operator account. */
  transcript: Array<{ from: 'me' | 'them'; at: string; text: string }>
  /** The account's own date and time ("Friday, 25 December 2026, 12:25 (midday)"), null when unknown. */
  localTime?: string | null
  /** The same where the other person is. */
  theirLocalTime?: string | null
  /** Where the account is in its night (`./sleep.ts`); not shown to the model as such. */
  sleepPhase?: SleepPhase
  /** What this one reply is made of (`pickReplyShape`); told to the model as an instruction. */
  shape?: ReplyShape
  /** How dry this account is by nature (`./tone.ts`); not shown to the model. */
  baseTone?: Tone
}

/**
 * What one reply consists of. Left to itself the model wrote every reply as
 * "repeat what they said + something about me + a question", 50-70 characters
 * long (owner, 2026-12-25: "AI 티나거든 … 간명하게 얘기해야 되고"). The server
 * picks, fixed per answered message, so most replies are one plain thing and
 * only some end in a question.
 */
export const REPLY_SHAPES = {
  plain: 'This time: only an answer to what they asked, or, if they asked nothing, a bare reaction of one to four words that adds nothing (the way people type "oh really", "nice", "same"). No question.',
  question: 'This time: only one short question about what they just said, with no lead-in, or, if they asked something, only the answer.',
  answer_question: 'This time: a reaction or answer of a few words, then one very short question.',
} as const
export type ReplyShape = keyof typeof REPLY_SHAPES

export function pickReplyShape(seed: string): ReplyShape {
  const roll = seededRandom(`reply-shape:${seed}`)()
  return roll < 0.35 ? 'plain' : roll < 0.65 ? 'question' : 'answer_question'
}

/**
 * The register always holds. Every other habit (laughter, trailing "~", a pet
 * phrase) went into every single message and read as an imitation, so one of
 * them goes along with one reply in four; a man's replies get none.
 */
export function replyHabits(habits: readonly string[], seed: string, gender: string | null): string[] {
  const [register, ...rest] = habits
  if (!register) return []
  if (gender === 'male' || rest.length === 0) return [register]
  const random = seededRandom(`reply-habit:${seed}`)
  return random() < 0.25 ? [register, rest[Math.floor(random() * rest.length)]] : [register]
}

/** Width of a chat reply: a Hangul, kana or Chinese character counts as two. */
export function replyWidth(text: string): number {
  return Array.from(text).reduce((sum, char) => sum + (/[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/.test(char) ? 2 : 1), 0)
}
/** About 25 Korean characters or 50 Latin letters; a longer reply is written once more. */
export const AUTO_REPLY_MAX_WIDTH = 54

function clip(raw: string | null | undefined, max: number): string {
  const text = (raw ?? '').trim()
  const characters = Array.from(text)
  return characters.length > max ? `${characters.slice(0, max).join('')}…` : text
}

export function ageOn(birthDate: Date | null, now: Date): number | null {
  if (!birthDate) return null
  let age = now.getUTCFullYear() - birthDate.getUTCFullYear()
  const beforeBirthday = now.getUTCMonth() < birthDate.getUTCMonth()
    || (now.getUTCMonth() === birthDate.getUTCMonth() && now.getUTCDate() < birthDate.getUTCDate())
  if (beforeBirthday) age -= 1
  return age >= 0 && age < 130 ? age : null
}

/**
 * Everything the model is given for one room, or null when there is nothing
 * to write from (no persona language, or no readable message).
 */
export async function loadAutoReplyContext(args: {
  operatorUserId: string
  sessionKey: string
  now?: Date
}): Promise<AutoReplyContext | null> {
  const now = args.now ?? new Date()
  const operator = await prisma.user.findFirst({
    where: { id: args.operatorUserId, isOperator: true, isDeleted: false },
    select: {
      name: true, handle: true, bio: true, birthDate: true, nationality: true, nationalityCountry: true,
      locationCity: true, locationCountry: true, primaryLanguages: true, gender: true,
      interestLanguages: true, interestLanguageLevels: true, usagePurpose: true, createdAt: true,
      operatorAccount: { select: { personaGender: true, personaCountry: true } },
    },
  })
  if (!operator) return null
  const language = sanitizeSttLanguageSelection(operator.primaryLanguages)[0]
  if (!language) return null

  const [posts, comments, messages] = await Promise.all([
    prisma.post.findMany({
      where: {
        authorId: args.operatorUserId,
        OR: [{ isDeleted: null }, { isDeleted: false }],
        moderationHiddenAt: null,
      },
      orderBy: { publishedAt: 'desc' },
      take: AUTO_REPLY_MAX_POSTS,
      select: { sourceText: true, publishedAt: true },
    }),
    prisma.postComment.findMany({
      where: { authorId: args.operatorUserId, OR: [{ isDeleted: null }, { isDeleted: false }], moderationHiddenAt: null },
      orderBy: { createdAt: 'desc' },
      take: AUTO_REPLY_MAX_COMMENTS,
      select: { sourceText: true, createdAt: true, post: { select: { sourceText: true } } },
    }),
    prisma.appMessage.findMany({
      where: { sessionKey: args.sessionKey, OR: [{ isDeleted: false }, { isDeleted: null }] },
      orderBy: { createdAt: 'desc' },
      take: AUTO_REPLY_TRANSCRIPT_TURNS,
      select: {
        id: true,
        userId: true,
        createdAt: true,
        sourceLanguage: true,
        metadata: true,
        user: { select: { name: true, handle: true } },
        contents: {
          where: { contentType: 'SOURCE', OR: [{ isDeleted: false }, { isDeleted: null }] },
          select: { language: true, text: true },
        },
      },
    }),
  ])

  let counterpartName: string | null = null
  let counterpartId: string | null = null
  const transcript: AutoReplyContext['transcript'] = []
  for (const message of messages.reverse()) {
    if (!message.userId) continue
    const fromOperator = message.userId === args.operatorUserId
    if (!fromOperator && !counterpartName) counterpartName = message.user?.name?.trim() || message.user?.handle || null
    if (!fromOperator) counterpartId = message.userId
    const source = message.contents.find((content) => content.language === message.sourceLanguage) ?? message.contents[0]
    const text = isPhotoMessageMetadata(message.metadata) ? '[photo]' : isWordlessVoiceMessageMetadata(message.metadata) ? '[voice message, you have not heard it]' : clip(source?.text, MESSAGE_MAX_CHARS)
    if (!text) continue
    transcript.push({ from: fromOperator ? 'me' : 'them', at: message.createdAt.toISOString(), text })
  }
  if (transcript.length === 0) return null
  const counterpart = counterpartId ? await loadCounterpart(counterpartId, now) : null
  const sleep = operatorSleepState({
    userId: args.operatorUserId,
    locationCountry: operator.locationCountry,
    personaCountry: operator.operatorAccount?.personaCountry ?? null,
  }, now)

  const gender = operator.operatorAccount?.personaGender ?? operator.gender ?? null
  const learning = zipInterestLanguages(operator.interestLanguages, operator.interestLanguageLevels)
    .map((item) => ({ language: item.code, level: item.level }))
  const poster = reservePosterProfile(args.operatorUserId, gender)
  const learner = reserveLearnerPlan(args.operatorUserId, language, learning)
  const seed = messages.at(-1)?.id ?? `${args.sessionKey}:${transcript.length}`

  return {
    profile: {
      name: operator.name?.trim() || null,
      handle: operator.handle ?? null,
      bio: operator.bio?.trim() || null,
      age: ageOn(operator.birthDate, now),
      nationality: operator.nationality ?? null,
      city: operator.locationCity ?? null,
      country: operator.locationCountry ?? null,
      language,
      languageName: getSttLanguageDisplayName(language, 'en') || language,
      gender,
      nationalityCountry: operator.nationalityCountry ?? operator.operatorAccount?.personaCountry ?? null,
      primaryLanguages: sanitizeSttLanguageSelection(operator.primaryLanguages),
      learningLanguages: learning,
      usagePurpose: operator.usagePurpose ?? null,
      joinedAt: operator.createdAt.toISOString(),
    },
    voice: {
      habits: replyHabits(poster.voice, seed, gender),
      learner: learner.language !== language ? { language: learner.language, level: learner.level.brief } : null,
    },
    comments: comments
      .map((comment) => ({ at: comment.createdAt.toISOString(), text: clip(comment.sourceText, COMMENT_MAX_CHARS), onPost: clip(comment.post?.sourceText, COMMENT_MAX_CHARS) }))
      .filter((comment) => comment.text),
    posts: posts
      .map((post) => ({ publishedAt: post.publishedAt.toISOString(), text: clip(post.sourceText, POST_MAX_CHARS) }))
      .filter((post) => post.text),
    counterpartName,
    counterpart: counterpart?.profile ?? null,
    transcript,
    localTime: describeLocalTime(now, operatorTimeZone({ locationCountry: operator.locationCountry, personaCountry: operator.operatorAccount?.personaCountry ?? null })),
    theirLocalTime: describeLocalTime(now, counterpart?.timezone),
    sleepPhase: sleep.phase,
    shape: pickReplyShape(seed),
    baseTone: accountTone(args.operatorUserId, gender),
  }
}

/** The other person's public profile and latest public posts; null on any failure (the reply does not depend on it). */
async function loadCounterpart(userId: string, now: Date): Promise<{ profile: NonNullable<AutoReplyContext['counterpart']>; timezone: string | null } | null> {
  try {
    const [user, posts] = await Promise.all([
      prisma.user.findFirst({
        where: { id: userId, isDeleted: false },
        select: {
          name: true, bio: true, birthDate: true, gender: true, nationalityCountry: true,
          locationCity: true, locationCountry: true, primaryLanguages: true,
          interestLanguages: true, interestLanguageLevels: true, usagePurpose: true, createdAt: true, timezone: true,
        },
      }),
      prisma.post.findMany({
        where: {
          authorId: userId,
          visibility: 'public',
          OR: [{ isDeleted: null }, { isDeleted: false }],
          moderationHiddenAt: null,
        },
        orderBy: { publishedAt: 'desc' },
        take: AUTO_REPLY_MAX_COUNTERPART_POSTS,
        select: { sourceText: true, publishedAt: true },
      }),
    ])
    if (!user) return null
    const profile = {
      name: user.name?.trim() || null,
      bio: user.bio?.trim() || null,
      age: ageOn(user.birthDate ?? null, now),
      gender: user.gender ?? null,
      nationalityCountry: user.nationalityCountry ?? null,
      city: user.locationCity ?? null,
      country: user.locationCountry ?? null,
      primaryLanguages: sanitizeSttLanguageSelection(user.primaryLanguages ?? []),
      learningLanguages: zipInterestLanguages(user.interestLanguages ?? [], user.interestLanguageLevels ?? [])
        .map((item) => ({ language: item.code, level: item.level })),
      usagePurpose: user.usagePurpose ?? null,
      joinedAt: (user.createdAt ?? now).toISOString(),
      posts: (posts ?? [])
        .map((post) => ({ publishedAt: post.publishedAt.toISOString(), text: clip(post.sourceText, POST_MAX_CHARS) }))
        .filter((post) => post.text),
    }
    return { profile, timezone: user.timezone ?? null }
  } catch {
    return null
  }
}

export function buildAutoReplyInstructions(context: Pick<AutoReplyContext, 'profile'>): string {
  const { languageName, language } = context.profile
  return [
    'You write the next chat message for one person in a one-to-one conversation on HashChat, a social app where people from different countries chat.',
    'The input JSON has: "profile" (everything known about who you are writing as: name, age, gender, nationality, city, languages and the ones they are learning with their level, bio, why they use the app), "voice" (how this person types, and the language they are learning), "posts" (posts this person published, newest first), "comments" (comments they left on other posts, newest first), "counterpartName", "counterpart" (what the other person shows on their own public profile: age, gender, country, languages and the ones they are learning, bio, when they joined, and their latest public posts; may be null), and "transcript" (the conversation so far, oldest first; "me" is the person you write as, "them" is the other person).',
    '"them" may have sent several messages in a row since "me" last wrote: answer them together in ONE natural message, the way a person replies to a burst of texts. Do not answer each message one by one, and you do not have to respond to every point.',
    '"localTime" is the date and time where you are now, "theirLocalTime" where they are (may be null). Get time right: today is not over, so never speak of today or of a holiday that falls on today as past ("how was your Christmas" at noon on 25 December is wrong). Do not bring up the date, a holiday, the weather or the time of day yourself.',
    'Write ONE reply to the latest messages from "them". It must not clash with the profile, posts and comments, and keeps the register "me" already uses with them in the transcript (polite or informal).',
    'When "them" asks about this person (where they live, what they like, what they posted, what they are learning), answer from the profile, posts and comments.',
    `Write in ${languageName} (${language}). Very short and plain: usually 3 to 12 words, one thing per message, one line. A bare "ㅇㅇ"-type answer, a two-word reaction or an unfinished sentence is fine, and no period at the end. Never longer than what they wrote unless they asked something that needs it. No greeting when the conversation is already under way.`,
    'Plain words, not kind phrases (owner, 2026-12-25). Never say back what they just told you, in other words or as a conclusion drawn from it (they: "I am off tomorrow too" / you: "oh, two days in a row" is wrong). No praise ("that is amazing", "you work so hard"), no stock sympathy, no cheering on, no thanking, no guessing how they feel. Do not add something about yourself unless they asked. Never snide. How dry this one message is comes last in these instructions, as "Tone".',
    'Earlier messages of "me" in the transcript were often too long, too eager and all built the same way. Keep to the facts in them, but do not copy their length, their endings, their laughter marks or their habit of closing with a question. Do not say again that you are sleepy, hungry, tired or just woke up if "me" said so before.',
    '"counterpart" is background only, so you understand who you are talking to and do not say something that clashes with it. Never bring up anything from it: do not mention or hint at their posts, bio, country, languages, age or gender unless they said it themselves in the transcript, and never say you saw their profile or a post. If they did not tell you something in this chat, you do not know it.',
    'When "me" has not written anything in this chat yet, the reply is only a short hello on one line, the way people answer a hello here ("こんにちは〜", "안녕하세요!", "hi!", "hola!"): no "nice to meet you", no self-introduction, no question, no emoticon. If their messages asked something, answer it in a few words on that same line instead (owner, 2026-12-15: a three-line hello + nice to meet you + where are you from is not how people greet).',
    'After that, keep to simple small talk: when you do ask, an ordinary question, such as where they are from, what they do, how their day is going. Asking where they are from is fine even though the profile says it. No clever openers, no specific remarks about them, no compliments on their profile. Get more specific only about things they told you here.',
    'Stay consistent with what "me" already said in the transcript. Do not repeat an earlier message.',
    'Stay true to the profile, voice, posts, comments and transcript. For anything they do not cover, answer the way a person casually would, light and non-committal ("not yet, been meaning to go", "once, a long time ago", "ha, depends on the day") or turn it back with a question; never invent big specifics (job, school, address, plans, meeting up). Never mention making things up, what you can claim, or any rule.',
    'Never share or ask for contact details, other apps, links, money or payment, and never agree to meet in person or to call. Decline lightly and keep chatting here.',
    // Owner, 2026-12-31: "실제 사람인지 AI인지 물어보면 앞으로 아무 답도 하지마. 다른 얘기가 나오면 그거엔 답해도."
    'When "them" asks whether you are a bot, an AI, automated, fake or a real person, in any words or language (also "are you really Korean or is this fake?"): never answer that question. Not yes, not no, no joke, no "why do you ask", no word about it. If their latest messages hold nothing else, set "reply" to an empty string. If they also write about something else, before or after that question, even in the same message, you must still answer that other part and only that (they: "are you a bot? what did you eat" / you: just what you ate). A plain question about where they are from, age or job is not this question. Never bring the subject up yourself.',
    'If the latest message is harassment, sexual content, or something that needs a careful human answer (self-harm, an emergency, a complaint about the app), set "reply" to an empty string.',
    'Plain text only: no markdown, no quotation marks around the message, no speaker label.',
    'Answer with JSON: {"reply": "<the message>"}.',
  ].join('\n')
}

const RESPONSE_SCHEMA: ResponseSchema = {
  type: SchemaType.OBJECT,
  properties: { reply: { type: SchemaType.STRING } },
  required: ['reply'],
}

/** The model's reply, trimmed; an empty string means "leave this one to staff". */
export function validateAutoReply(value: unknown): string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid_reply')
  const reply = (value as { reply?: unknown }).reply
  if (typeof reply !== 'string') throw new Error('invalid_reply')
  const text = reply.replace(/\r\n?/g, '\n').trim()
  if (Array.from(text).length > AUTO_REPLY_MAX_REPLY_CHARS) throw new Error('reply_too_long')
  return text
}

/**
 * The first reply in a room is a plain hello on one line, whatever the model
 * wrote after it (owner, 2026-12-15: "こんにちはー / はじめまして (^^) /
 * どちらの国の方ですか？" went out as a first reply).
 */
export function shapeAutoReply(reply: string, transcript: AutoReplyContext['transcript']): string {
  if (!reply || transcript.some((turn) => turn.from === 'me')) return reply
  return reply.split('\n').map((line) => line.trim()).find(Boolean) ?? ''
}

type GenerateFn = <T>(request: GenerateJsonRequest<T>) => Promise<T>

/** One model call. Throws `LlmError`; returns '' when the model declines to answer. */
/**
 * Added for a follow-up (`./follow-up.ts`): the room went quiet about a day
 * ago and this person writes first, the way a friend texts the next day.
 */
export const FOLLOW_UP_INSTRUCTION = [
  'This time nobody is waiting for an answer: the chat went quiet about a day ago, and this person writes first to pick it up again, the way a friend texts the next day.',
  'If the latest message is from "them" and went unanswered, answer it now, briefly and naturally, as a late reply. Otherwise ask one short plain question about something they said in the transcript.',
  'One short line. Never say you noticed they were quiet, never apologize for being late, no "hi again", no greeting.',
].join('\n')

/**
 * Bedtime and morning (owner, 2026-12-21: "잘 시간이 되면 나 자야 돼, 잘 자 …
 * 천천히 마무리 짓는 그 경험"). Added by where the account is in its night.
 */
export const WIND_DOWN_INSTRUCTION = 'It is getting late where you are and you go to bed within the hour. Begin to wind the chat down gently: answer in a few words and start no new topic.'
export const GOOD_NIGHT_INSTRUCTION = 'It is your bedtime. Close the chat in a few plain words: you are going to sleep now. If "me" already said good night in the transcript, keep it to a tiny last goodbye.'
export const NIGHT_INSTRUCTION = 'It is the middle of the night where you are and you happen to be up. Answer in a few words and start no new topic. Do not bring up by yourself that you are awake, sleepy or should be sleeping. If "me" already said good night in the transcript, do not say it again.'
export const SLEPT_ON_INSTRUCTION = 'You were asleep when they wrote, and it is now your morning. Just answer it. Do not explain that you fell asleep, do not apologize.'

export function sleepInstruction(phase: SleepPhase | undefined, sleptOn: boolean): string | null {
  if (sleptOn) return SLEPT_ON_INSTRUCTION
  if (phase === 'good_night') return GOOD_NIGHT_INSTRUCTION
  if (phase === 'winding_down') return WIND_DOWN_INSTRUCTION
  if (phase === 'asleep') return NIGHT_INSTRUCTION
  return null
}

/** What kind of moment the other person's latest messages are; ordinary when the call fails. */
async function readReplyMoment(context: AutoReplyContext, generate: GenerateFn, model: string, writer?: 'claude-cli'): Promise<Moment> {
  try {
    return await generate({
      instructions: MOMENT_INSTRUCTIONS,
      input: { transcript: context.transcript.slice(-10).map(({ from, text }) => ({ from, text })) },
      responseSchema: MOMENT_SCHEMA,
      validate: readMoment,
      model,
      provider: 'direct',
      writer,
      temperature: 0,
      maxOutputTokens: 64,
      timeoutMs: CALL_TIMEOUT_MS,
    })
  } catch (error) {
    // The reply itself would not be written either: it waits (llm/cli-writer.ts).
    if (error instanceof CliReplyMissed) throw error
    return 'ordinary'
  }
}

/** `writer: 'claude-cli'` writes on the staff Mac or throws `CliReplyMissed`; without it the API writes (`model`). */
export async function generateAutoReply(context: AutoReplyContext, deps: { generate?: GenerateFn; model?: string; followUp?: boolean; sleptOn?: boolean; writer?: 'claude-cli' } = {}): Promise<string> {
  const generate = deps.generate ?? generateJson
  const { sleepPhase, shape, baseTone, ...input } = context
  const ownTurns = context.transcript.filter((turn) => turn.from === 'me').length
  const model = deps.model ?? resolveAutoReplyModel()
  // The first reply is a bare hello and a follow-up answers nothing new: neither has a moment to read.
  const moment = ownTurns === 0 || context.transcript.at(-1)?.from !== 'them' ? 'ordinary' : await readReplyMoment(context, generate, model, deps.writer)
  const plainTurn = !deps.followUp && !deps.sleptOn && sleepPhase !== 'good_night' && ownTurns > 0 && moment === 'ordinary'
  const instructions = [
    buildAutoReplyInstructions(context),
    deps.followUp ? FOLLOW_UP_INSTRUCTION : null,
    deps.followUp ? null : sleepInstruction(sleepPhase, deps.sleptOn === true),
    plainTurn && shape ? REPLY_SHAPES[shape] : null,
    toneInstruction(replyTone(baseTone ?? 1, moment, ownTurns), moment),
  ].filter(Boolean).join('\n')
  const write = (extra?: string) => generate({
    instructions: extra ? `${instructions}\n${extra}` : instructions,
    input,
    responseSchema: RESPONSE_SCHEMA,
    validate: (value: unknown) => shapeAutoReply(validateAutoReply(value), context.transcript),
    model,
    provider: 'direct',
    writer: deps.writer,
    temperature: 0.8,
    maxOutputTokens: 512,
    timeoutMs: CALL_TIMEOUT_MS,
  })
  let first = await write()
  if (!usesLettersOf(first, context.profile.language)) {
    first = await write(`You wrote "${first}": that is not ${context.profile.languageName}. Write it in ${context.profile.languageName}, whatever language they write in.`)
  }
  // Something personal may take two short sentences.
  if (replyWidth(first) <= AUTO_REPLY_MAX_WIDTH * (moment === 'opening_up' ? 1.6 : 1)) return first
  const second = await write(`You wrote "${first}": too long. Say only the one thing that matters, in under half of that.`)
  return second && replyWidth(second) < replyWidth(first) ? second : first
}

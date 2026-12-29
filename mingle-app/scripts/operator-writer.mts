/**
 * The run behind `scripts/operator-writer.mjs`: finds the comments, replies and
 * posts of operator accounts that are due, and has each text written by the
 * Claude Code session that started it (LLM_JSON_HANDOFF_DIR, see
 * src/server/llm/handoff.ts). Everything else (who, when, checks, translation,
 * notification, review queue) is the app's own code. Never touches chat.
 */
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import * as prismaModule from '../src/lib/prisma'
import * as settingsModule from '../src/server/operator-automation/settings'
import * as writerModule from '../src/server/operator-automation/claude-code-writer'
import * as workerModule from '../src/server/operator-automation/worker'
import * as engagementModule from '../src/server/operator-engagement/engagement'
import * as queueModule from '../src/server/operator-review/review-queue-limit'

const load = <T,>(module: T): T => (module as { default?: T }).default ?? module
const { prisma } = load(prismaModule)
const { getAutomationSettings } = load(settingsModule)
const { markClaudeCodeRun } = load(writerModule)
const { writeDailyOperatorPosts } = load(workerModule)
const { runOperatorEngagement } = load(engagementModule)
const { isReviewQueueFull } = load(queueModule)

const MAX_TEXTS = 8
const MAX_POSTS = 2

const dir = process.env.LLM_JSON_HANDOFF_DIR
if (!dir) throw new Error('LLM_JSON_HANDOFF_DIR is not set: start this with scripts/operator-writer.mjs')

const now = new Date()
const settings = await getAutomationSettings()
const failed = (error: unknown) => ({ failed: error instanceof Error ? error.name : 'unknown' })
const [comments, posts] = await Promise.all([
  settings.engagement.enabled ? runOperatorEngagement(now, { textsOnly: true, together: true, maxWritten: MAX_TEXTS }).catch(failed) : 'off',
  !settings.posts.enabled ? 'off'
    : (await isReviewQueueFull()) ? 'review_full'
      : writeDailyOperatorPosts(100, now, Math.random, 0, { max: MAX_POSTS }).catch(failed),
])
const ok = ![comments, posts].some((part) => typeof part === 'object' && 'failed' in part && typeof part.failed === 'string')
writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ ok, comments, posts }))
// Only a run that went through takes the work over from the server.
if (ok) await markClaudeCodeRun()
await prisma.$disconnect()
process.exit(0)

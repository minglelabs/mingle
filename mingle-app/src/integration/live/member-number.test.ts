import { afterAll, describe, expect, it } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { randomUUID } from 'node:crypto'

// Opt in to an isolated DB containing the migrations; normal unit tests never connect.
const url = process.env.MEMBER_NUMBER_TEST_DATABASE_URL
const db = new PrismaClient({ datasources: { db: { url: url || 'postgresql://unused@localhost:1/unused?schema=app' } } })
const tag = `mn${randomUUID().replace(/-/g, '').slice(0, 12)}`
const numberOf = async (id: string) => (await db.user.findUniqueOrThrow({ where: { id }, select: { memberNumber: true } })).memberNumber
const add = async (n: string, data: { isOfficial?: boolean; isOperator?: boolean } = {}) => {
  const { id } = await db.user.create({ data: { handle: `${tag}${n}`, email: `${tag}${n}@example.test`, ...data }, select: { id: true } })
  return id
}

// Owner, 2026-12-29: a sign-in used member numbers up; only an added account may.
describe.skipIf(!url)('member number, given by the database', () => {
  afterAll(async () => {
    await db.user.deleteMany({ where: { handle: { startsWith: tag } } })
    await db.$disconnect()
  })

  it('goes up by one for each account added, whatever sign-ins and refused tries come between', async () => {
    const first = await add('a')
    const start = (await numberOf(first))!
    // Sign-ins of an account that is there: the two upserts of src/lib/auth-options.ts.
    for (let i = 0; i < 3; i += 1) {
      await db.user.upsert({ where: { id: first }, create: { id: first, handle: `${tag}x${i}` }, update: { lastSeenAt: new Date() } })
      await db.user.upsert({ where: { email: `${tag}a@example.test` }, create: { email: `${tag}a@example.test`, handle: `${tag}y${i}` }, update: { lastSeenAt: new Date() } })
    }
    // A handle someone has: refused, then tried again with another.
    await expect(db.user.create({ data: { handle: `${tag}a` } })).rejects.toMatchObject({ code: 'P2002' })
    const second = await add('b')
    // A first sign-in that makes the account through the upsert.
    const third = await db.user.upsert({ where: { email: `${tag}c@example.test` }, create: { email: `${tag}c@example.test`, handle: `${tag}c` }, update: {}, select: { id: true } })
    const operator = await add('d', { isOperator: true })
    expect(await numberOf(first)).toBe(start)
    expect(await numberOf(second)).toBe(start + 1)
    expect(await numberOf(third.id)).toBe(start + 2)
    expect(await numberOf(operator)).toBe(start + 3)
  })

  it('is not given to the official account, and a deleted account keeps its place', async () => {
    const before = await add('e')
    const start = (await numberOf(before))!
    expect(await numberOf(await add('f', { isOfficial: true }))).toBeNull()
    const gone = await add('g')
    expect(await numberOf(gone)).toBe(start + 1)
    await db.user.delete({ where: { id: gone } })
    expect(await numberOf(await add('h'))).toBe(start + 2)
  })

  it('never gives two sign-ups at the same moment one number', async () => {
    const ids = await Promise.all(Array.from({ length: 12 }, (_, i) => add(`p${i}`)))
    const numbers = await Promise.all(ids.map(numberOf))
    expect(new Set(numbers).size).toBe(12)
    expect(Math.max(...numbers.map(Number)) - Math.min(...numbers.map(Number))).toBe(11)
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = vi.hoisted(() => ({ value: undefined as unknown }))
vi.mock('@/lib/prisma', () => {
  const tx = {
    adminSetting: {
      upsert: async () => ({}),
      findUnique: async () => (store.value === undefined ? null : { value: store.value }),
      update: async ({ data }: { data: { value: unknown } }) => { store.value = data.value; return {} },
    },
    $queryRaw: async () => [],
  }
  return { prisma: { ...tx, $transaction: async (fn: (client: typeof tx) => unknown) => fn(tx) } }
})

import { listPhotoSources, markPhotoSource, movePhotoSource } from './photo-sources'

beforeEach(() => { store.value = undefined })

describe('where a photo drawn from the current one came from', () => {
  it('is kept per photo, also under the new key of an edited one', async () => {
    expect(await listPhotoSources()).toEqual([])
    await markPhotoSource({ key: 'b', from: 'a', referenceId: 'lib' })
    await markPhotoSource({ key: 'c', from: 'b', referenceId: 'lib' })
    await movePhotoSource('c', 'c-edited')
    await movePhotoSource('unknown', 'x')
    expect(await listPhotoSources()).toEqual([
      { key: 'b', from: 'a', referenceId: 'lib' },
      { key: 'c', from: 'b', referenceId: 'lib' },
      { key: 'c-edited', from: 'b', referenceId: 'lib' },
    ])
  })
})

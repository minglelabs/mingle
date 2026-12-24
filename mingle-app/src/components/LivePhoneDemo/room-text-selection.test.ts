import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { markRoomOpen, ROOM_OPEN_ATTRIBUTE } from './room-text-selection'

describe('text selection while a room is open', () => {
  it('stays off until the last room is gone', () => {
    const attributes = new Map<string, string>()
    const root = {
      setAttribute: (name: string, value: string) => attributes.set(name, value),
      removeAttribute: (name: string) => attributes.delete(name),
    } as unknown as HTMLElement
    const closeFirst = markRoomOpen(root)
    const closeSecond = markRoomOpen(root)
    closeFirst()
    closeFirst()
    expect(attributes.has(ROOM_OPEN_ATTRIBUTE)).toBe(true)
    closeSecond()
    expect(attributes.has(ROOM_OPEN_ATTRIBUTE)).toBe(false)
  })

  it('is off for the page and on for fields, on touch screens', () => {
    const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8')
    const block = css.slice(css.indexOf('@media (pointer: coarse) {\n  html[data-chat-room-open]'))
    expect(block).toMatch(/html\[data-chat-room-open\] body \{\s+-webkit-user-select: none;\s+user-select: none;/)
    expect(block).toMatch(/html\[data-chat-room-open\] :is\(input, textarea, \[contenteditable="true"\]\) \{\s+-webkit-user-select: text;/)
  })
})

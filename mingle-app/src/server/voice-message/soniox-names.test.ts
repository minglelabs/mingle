import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { sonioxNameContext } from './soniox-names'

const file = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')

describe('the names Soniox is told', () => {
  it('are the same in chat speech, voice talk and voice messages', () => {
    const here = file('src/server/voice-message/soniox-names.ts')
    expect(file('../mingle-stt/soniox-names.ts')).toBe(here)
    expect(file('../mingle-voice-agent/soniox-names.ts')).toBe(here)
    expect(file('../mingle-stt/stt-server.ts')).toContain('context: sonioxNameContext(config.languages)')
    expect(file('../mingle-voice-agent/soniox-stream.ts')).toContain('context: sonioxNameContext([this.languageHint])')
    expect(file('src/server/voice-message/soniox-transcribe.ts')).toContain('context: sonioxNameContext(languageHints)')
  })

  it('are only those of the languages spoken: more made Soniox lose whole sentences', () => {
    expect(sonioxNameContext(['ko', 'en'])).toEqual({ terms: ['HashChat', '해시챗'] })
    expect(sonioxNameContext(['ko', 'ja', 'th', 'ru']).terms).toHaveLength(3)
    expect(sonioxNameContext([])).toEqual({ terms: ['HashChat'] })
  })
})

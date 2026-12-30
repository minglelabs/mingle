import { CHARS, TRADITIONAL, WORDS } from '@/lib/pinyin-data'

/**
 * Pinyin with tone marks for Chinese text, character by character. A word
 * decides how a character is read (银行 háng, 步行 xíng). Import it lazily:
 * the readings are about 100 KB.
 */
export type PinyinPart = { text: string; pinyin: string | null }

type Book = { chars: Map<string, string>; words: Map<string, string[]>; simplified: Map<string, string> }
let book: Book | null = null

function open(): Book {
  if (book) return book
  const chars = new Map<string, string>()
  for (const group of CHARS.split('|')) {
    const letters = [...group]
    // The syllable ends where the Chinese characters start.
    const from = letters.findIndex(isHan)
    const syllable = letters.slice(0, from).join('')
    for (const character of letters.slice(from)) chars.set(character, syllable)
  }
  const words = new Map<string, string[]>()
  for (const entry of WORDS.split(' ')) {
    const letters = [...entry]
    const from = letters.findIndex((letter) => !isHan(letter))
    words.set(letters.slice(0, from).join(''), letters.slice(from).join('').split('_'))
  }
  const simplified = new Map<string, string>()
  const pairs = [...TRADITIONAL]
  for (let i = 0; i + 1 < pairs.length; i += 2) simplified.set(pairs[i], pairs[i + 1])
  book = { chars, words, simplified }
  return book
}

function isHan(character: string): boolean {
  const code = character.codePointAt(0) ?? 0
  return (code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3400 && code <= 0x4dbf)
}

const LONGEST_WORD = 4

/** The text cut into single Chinese characters with their reading, and everything between them as it is. */
export function pinyinParts(text: string): PinyinPart[] {
  const { chars, words, simplified } = open()
  const letters = [...text]
  const plain = letters.map((letter) => simplified.get(letter) ?? letter)
  const parts: PinyinPart[] = []
  for (let i = 0; i < letters.length;) {
    if (!isHan(letters[i])) {
      const last = parts[parts.length - 1]
      if (last && last.pinyin === null) last.text += letters[i]
      else parts.push({ text: letters[i], pinyin: null })
      i += 1
      continue
    }
    let length = 0
    for (let size = Math.min(LONGEST_WORD, letters.length - i); size >= 2 && length === 0; size -= 1) {
      const syllables = words.get(plain.slice(i, i + size).join(''))
      if (!syllables || syllables.length !== size) continue
      syllables.forEach((pinyin, at) => parts.push({ text: letters[i + at], pinyin }))
      length = size
    }
    if (length === 0) {
      const pinyin = chars.get(plain[i]) ?? chars.get(letters[i]) ?? null
      const last = parts[parts.length - 1]
      if (pinyin === null && last && last.pinyin === null) last.text += letters[i]
      else parts.push({ text: letters[i], pinyin })
      length = 1
    }
    i += length
  }
  return parts
}

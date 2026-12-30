import { describe, expect, it, vi } from 'vitest'

const translateTexts = vi.fn()
vi.mock('./translate-texts', () => ({ translateTexts: (input: unknown) => translateTexts(input) }))

import { translatePostBodySettled } from './post-translation-service'

const SOURCE = '『アンナチュラル』を何度見返しても、中堂さんの台詞で毎回手が止まる始末…'

describe('operator translation handed back unchanged', () => {
  it('is asked for once more, like anybody else\'s text', async () => {
    translateTexts
      .mockResolvedValueOnce({ translations: { ko: SOURCE } })
      .mockResolvedValueOnce({ translations: { ko: '『언내추럴』을 몇 번이고 다시 봐도 매번 손이 멈춘다…' } })
    const rows = await translatePostBodySettled({ sourceText: SOURCE, sourceLanguage: 'ja', targetLanguages: ['ko'], provider: 'operator' })
    expect(rows).toEqual([{ language: 'ko', status: 'ready', text: '『언내추럴』을 몇 번이고 다시 봐도 매번 손이 멈춘다…' }])
    expect(translateTexts).toHaveBeenCalledTimes(2)
    expect(translateTexts.mock.calls[1][0].systemPromptOverride).not.toBe(translateTexts.mock.calls[0][0].systemPromptOverride)
  })
})

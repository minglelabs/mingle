import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SELECTABLE_TRANSLATION_MODEL,
  NEW_REGISTERED_USER_TRANSLATION_MODEL,
  TRANSLATION_MODEL_OPTIONS,
  normalizeRetiredTranslationModel,
  normalizeSelectableTranslationModel,
  resolveTranslationRuntimeSelection,
} from './translation-models'

describe('translation model catalog', () => {
  it('uses GPT-6 Luna for unset accounts and for new registered accounts', () => {
    expect(DEFAULT_SELECTABLE_TRANSLATION_MODEL).toBe('gpt-6-luna')
    expect(NEW_REGISTERED_USER_TRANSLATION_MODEL).toBe('gpt-6-luna')
  })

  it('keeps closed-state labels compact while exposing open-menu badges as metadata', () => {
    expect(TRANSLATION_MODEL_OPTIONS).toEqual([
      {
        value: 'gpt-6-luna',
        label: 'gpt-6-luna',
        badge: 'Best',
      },
    ])
  })

  it('runs the retired gemini-2.5-flash-lite on GPT-6 Luna and keeps it countable', () => {
    expect(normalizeSelectableTranslationModel('gemini-2.5-flash-lite')).toBe('gpt-6-luna')
    expect(resolveTranslationRuntimeSelection(' Gemini-2.5-Flash-Lite ')).toMatchObject({
      engineProvider: 'openai',
      runtimeModel: 'gpt-6-luna',
    })
    expect(normalizeRetiredTranslationModel('gemini-2.5-flash-lite')).toBe('gemini-2.5-flash-lite')
    expect(normalizeRetiredTranslationModel('gpt-6-luna')).toBeNull()
  })

  it('runs an account or phone that still names Claude Haiku 5.5 on GPT-6 Luna, and keeps it countable', () => {
    for (const stored of ['claude-haiku-5-5', 'Claude Haiku 5.5', 'anthropic/claude-haiku-5-5']) {
      expect(normalizeSelectableTranslationModel(stored)).toBe('gpt-6-luna')
      expect(resolveTranslationRuntimeSelection(stored)).toMatchObject({ engineProvider: 'openai', runtimeModel: 'gpt-6-luna' })
    }
    expect(normalizeRetiredTranslationModel('anthropic/claude-haiku-5-5')).toBe('claude-haiku-5-5')
  })

  it('rejects the removed Qwen aliases', () => {
    expect(normalizeSelectableTranslationModel('qwen/qwen3.5-9b')).toBeNull()
    expect(normalizeSelectableTranslationModel('qwen3.5-9b')).toBeNull()
    expect(normalizeSelectableTranslationModel('qwen/qwen3.6-plus')).toBeNull()
    expect(normalizeSelectableTranslationModel('qwen3.6-plus')).toBeNull()
    expect(normalizeSelectableTranslationModel('qwen/qwen3.6-plus:free')).toBeNull()
  })

  it('rejects the removed Gemma 4 aliases', () => {
    expect(normalizeSelectableTranslationModel('gemma-4-31b-it')).toBeNull()
    expect(normalizeSelectableTranslationModel('models/gemma-4-31b-it')).toBeNull()
    expect(normalizeSelectableTranslationModel('gemma 4 31b')).toBeNull()
  })

  it('resolves runtime selections for the new models', () => {
    expect(normalizeSelectableTranslationModel('GPT-6-LUNA')).toBe('gpt-6-luna')
    expect(resolveTranslationRuntimeSelection('gpt-6-luna')).toMatchObject({
      engineProvider: 'openai',
      infrastructureProvider: 'openai',
      runtimeModel: 'gpt-6-luna',
    })
  })
})

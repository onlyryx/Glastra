import { describe, expect, it } from 'vitest'
import { messages } from '../../src/renderer/src/i18n/messages'

describe('localisation catalogue', () => {
  it('has identical key sets for Chinese and English', () => {
    const chinese = Object.keys(messages['zh-CN']).sort()
    const english = Object.keys(messages['en-US']).sort()

    expect(english).toEqual(chinese)
  })

  it('contains no empty strings', () => {
    for (const language of ['zh-CN', 'en-US'] as const) {
      for (const [key, value] of Object.entries(messages[language])) {
        expect(value.trim(), `${language}: ${key}`).not.toBe('')
      }
    }
  })

  it('keeps every interpolation placeholder paired across languages', () => {
    const placeholders = (value: string): string[] =>
      [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]!).sort()

    for (const [key, chinese] of Object.entries(messages['zh-CN'])) {
      const english = messages['en-US'][key as keyof typeof messages['en-US']]
      expect(placeholders(english), key).toEqual(placeholders(chinese))
    }
  })
})

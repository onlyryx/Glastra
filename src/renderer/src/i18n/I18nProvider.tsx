import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  type ReactNode
} from 'react'
import type { Language } from '@shared/models'
import { messages, type MessageKey } from './messages'

export type MessageParams = Record<string, string | number>

export type Translate = (key: MessageKey, params?: MessageParams) => string

interface I18nContextValue {
  language: Language
  t: Translate
}

const I18nContext = createContext<I18nContextValue | null>(null)

function interpolate(template: string, params?: MessageParams): string {
  if (!params) return template

  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = params[key]
    return value === undefined ? match : String(value)
  })
}

export function I18nProvider({
  language,
  children
}: {
  language: Language
  children: ReactNode
}): React.JSX.Element {
  const t = useCallback<Translate>(
    (key, params) => interpolate(messages[language][key] ?? key, params),
    [language]
  )

  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  const value = useMemo(() => ({ language, t }), [language, t])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nContextValue {
  const value = useContext(I18nContext)

  if (!value) {
    throw new Error('useI18n must be used inside I18nProvider')
  }

  return value
}

export type { MessageKey }

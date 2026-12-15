import { useEffect } from 'react'
import { useAppStore } from './store/useAppStore'
import { detectLanguage } from './i18n/messages'
import { I18nProvider } from './i18n/I18nProvider'
import { AppShell } from './components/layout/AppShell'
import { BootError, BootScreen } from './components/BootScreen'
import { ErrorBoundary } from './components/ErrorBoundary'
import { useGameBridge } from './lib/useGameBridge'
import { useUpdateBridge } from './lib/useUpdateBridge'

export default function App(): React.JSX.Element {
  const initialize = useAppStore((state) => state.initialize)
  const booted = useAppStore((state) => state.booted)
  const bootError = useAppStore((state) => state.bootError)
  const settings = useAppStore((state) => state.settings)
  const system = useAppStore((state) => state.system)

  useEffect(() => {
    void initialize()
  }, [initialize])

  useGameBridge()
  useUpdateBridge()

  const language = settings?.language ?? detectLanguage(navigator.language)

  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', settings?.reduceMotion ?? false)
  }, [settings?.reduceMotion])

  useEffect(() => {
    const theme = settings?.theme ?? 'light'
    document.documentElement.dataset.theme = theme
    document.documentElement.style.colorScheme = theme
    try {
      window.localStorage.setItem('glastra.theme', theme)
    } catch {
      // Persisting is best effort; the settings file remains the source of truth.
    }
  }, [settings?.theme])

  if (!booted || !settings || !system) {
    return (
      <I18nProvider language={language}>
        {bootError ? (
          <BootError message={bootError} onRetry={() => void initialize()} />
        ) : (
          <BootScreen />
        )}
      </I18nProvider>
    )
  }

  return (
    <I18nProvider language={language}>
      <ErrorBoundary>
        <AppShell />
      </ErrorBoundary>
    </I18nProvider>
  )
}

import { AlertTriangle, Loader2 } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider'
import { GlastraMark } from './art/Marks'
import { TitleBar } from './layout/TitleBar'
import { Button } from './ui/Button'

export function BootScreen(): React.JSX.Element {
  const { t } = useI18n()

  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      <div className="app-backdrop pointer-events-none absolute inset-0 z-0" aria-hidden="true" />
      <div className="relative z-10 flex h-full flex-col">
        <TitleBar />
        <div className="flex flex-1 flex-col items-center justify-center px-6 pb-24">
          <div className="float-soft mb-6">
            <GlastraMark size={66} />
          </div>
          <p className="text-[15px] font-semibold uppercase tracking-[0.42em] text-ink-800">GLASTRA</p>
          <div className="mt-9 h-[3px] w-40 overflow-hidden rounded-full bg-blossom-200/50">
            <div className="boot-progress h-full w-1/2 rounded-full bg-[linear-gradient(90deg,#f4b6c9,#bf527a)]" />
          </div>
          <p className="mt-3 flex items-center gap-2 text-[11px] text-ink-500">
            <Loader2 size={12} className="animate-spin text-blossom-600" />
            {t('boot.loading')}
          </p>
        </div>
      </div>
    </div>
  )
}

export function BootError({
  message,
  onRetry
}: {
  message: string
  onRetry: () => void
}): React.JSX.Element {
  const { t } = useI18n()

  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      <div className="app-backdrop pointer-events-none absolute inset-0 z-0" aria-hidden="true" />
      <div className="relative z-10 flex h-full flex-col">
        <TitleBar />
        <div className="flex flex-1 flex-col items-center justify-center px-6 pb-24 text-center">
          <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-wood-200/80 bg-wood-200/40 text-wood-700">
            <AlertTriangle size={24} />
          </div>
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-ink-900">{t('boot.error')}</h1>
          <p className="mt-2 max-w-md text-[12.5px] leading-relaxed text-ink-500">
            {t('boot.errorHint')}
          </p>
          <p className="mt-3 max-w-lg break-words font-mono text-[10.5px] leading-relaxed text-ink-400/80">
            {message}
          </p>
          <Button variant="primary" className="mt-6" onClick={onRetry}>
            {t('boot.retry')}
          </Button>
        </div>
      </div>
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { FileArchive } from 'lucide-react'
import { useAppStore } from '../../store/useAppStore'
import { api } from '../../lib/api'
import { useI18n } from '../../i18n/I18nProvider'
import { TitleBar } from './TitleBar'
import { Sidebar } from './Sidebar'
import { Toasts } from '../ui/Toasts'
import { AccountDialog } from '../features/account/AccountDialog'
import { LaunchDialog } from '../features/launch/LaunchDialog'
import { LocalModpackImportDialog } from '../features/instances/LocalModpackImportDialog'
import { HomePage } from '../../pages/HomePage'
import { VersionsPage } from '../../pages/VersionsPage'
import { LibraryPage } from '../../pages/LibraryPage'
import { DiscoverPage } from '../../pages/DiscoverPage'
import { ServersPage } from '../../pages/ServersPage'
import { SettingsPage } from '../../pages/SettingsPage'

const petals = [
  { left: '6%', top: '18%', size: 5, opacity: 0.32, duration: 13, delay: -2 },
  { left: '11%', top: '72%', size: 4, opacity: 0.22, duration: 16, delay: -8 },
  { left: '46%', top: '9%', size: 4, opacity: 0.2, duration: 17, delay: -5 },
  { left: '63%', top: '86%', size: 6, opacity: 0.2, duration: 15, delay: -11 },
  { left: '89%', top: '22%', size: 5, opacity: 0.3, duration: 14, delay: -4 },
  { left: '94%', top: '64%', size: 4, opacity: 0.24, duration: 18, delay: -9 }
]

function AmbientPetals(): React.JSX.Element {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      {petals.map((petal, index) => (
        <span
          key={index}
          className="absolute block rounded-[1px]"
          style={{
            left: petal.left,
            top: petal.top,
            width: petal.size,
            height: petal.size,
            opacity: petal.opacity,
            background: 'linear-gradient(135deg, #f9d6e2, #e990ad)',
            animation: `petal-drift ${petal.duration}s ease-in-out ${petal.delay}s infinite alternate`
          }}
        />
      ))}
      <span
        className="absolute right-[8%] top-[12%] hidden h-56 w-56 rounded-full border border-white/50 xl:block"
        style={{ boxShadow: '0 0 100px rgba(244,182,201,0.28) inset' }}
      />
      <span
        className="absolute right-[3%] top-[24%] hidden h-24 w-24 rounded-full border border-white/40 xl:block"
        style={{ boxShadow: '0 0 50px rgba(244,182,201,0.22) inset' }}
      />
      <span className="pointer-events-none absolute -left-24 bottom-[-12%] hidden h-[420px] w-[420px] rounded-full bg-moss-200/30 blur-3xl xl:block" />
    </div>
  )
}

export function AppShell(): React.JSX.Element {
  const { t } = useI18n()
  const route = useAppStore((state) => state.route)
  const customBackground = useAppStore((state) => state.customBackground)
  const openLocalImport = useAppStore((state) => state.openLocalImport)
  const pushToast = useAppStore((state) => state.pushToast)
  const scrollRef = useRef<HTMLElement>(null)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [route])

  useEffect(() => {
    let depth = 0
    const hasFiles = (event: DragEvent): boolean =>
      Array.from(event.dataTransfer?.types ?? []).includes('Files')

    const handleEnter = (event: DragEvent): void => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth += 1
      setDragging(true)
    }
    const handleOver = (event: DragEvent): void => {
      if (!hasFiles(event)) return
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
    }
    const handleLeave = (event: DragEvent): void => {
      if (!hasFiles(event)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }
    const handleDrop = (event: DragEvent): void => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth = 0
      setDragging(false)
      const file = event.dataTransfer?.files?.[0]
      if (!file) return
      const filePath = api.files.pathForFile(file)
      if (!filePath) {
        pushToast('localImport.dropFailed', 'error')
        return
      }
      openLocalImport(filePath)
    }

    window.addEventListener('dragenter', handleEnter)
    window.addEventListener('dragover', handleOver)
    window.addEventListener('dragleave', handleLeave)
    window.addEventListener('drop', handleDrop)
    return () => {
      window.removeEventListener('dragenter', handleEnter)
      window.removeEventListener('dragover', handleOver)
      window.removeEventListener('dragleave', handleLeave)
      window.removeEventListener('drop', handleDrop)
    }
  }, [openLocalImport, pushToast])

  const page = {
    home: <HomePage />,
    versions: <VersionsPage />,
    library: <LibraryPage />,
    discover: <DiscoverPage />,
    servers: <ServersPage />,
    settings: <SettingsPage />
  }[route]

  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      <div
        className={`app-backdrop pointer-events-none fixed inset-0 z-0${customBackground ? ' has-custom' : ''}`}
        style={
          customBackground
            ? ({ '--custom-bg-image': `url("${customBackground}")` } as React.CSSProperties)
            : undefined
        }
        aria-hidden="true"
      />
      <AmbientPetals />
      <TitleBar />
      <div className="relative z-10 flex min-h-0 flex-1">
        <Sidebar />
        <main
          ref={scrollRef}
          className="scroll-area min-w-0 flex-1 overflow-y-auto"
          aria-label={route}
        >
          <div className="mx-auto w-full max-w-[1280px] px-8 pb-16 pt-9 xl:px-11 xl:pt-10">
            <div key={route} className="page-enter">
              {page}
            </div>
          </div>
        </main>
      </div>
      <Toasts />
      <LaunchDialog />
      <AccountDialog />
      <LocalModpackImportDialog />
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center bg-ink-900/25 p-10 backdrop-blur-sm">
          <div className="rounded-[28px] border-2 border-dashed border-blossom-300 bg-white/90 px-12 py-10 text-center shadow-2xl">
            <FileArchive size={38} className="mx-auto text-blossom-700" />
            <p className="mt-3 text-[15px] font-semibold text-ink-900">
              {t('localImport.dropTitle')}
            </p>
            <p className="mt-1 text-[11.5px] text-ink-400">{t('localImport.dropHint')}</p>
          </div>
        </div>
      )}
    </div>
  )
}

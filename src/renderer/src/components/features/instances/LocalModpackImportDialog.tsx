import { useEffect, useState } from 'react'
import { FileArchive } from 'lucide-react'
import type { LocalModpackPreview, ModpackInstallProgress } from '@shared/models'
import type { MessageKey } from '../../../i18n/messages'
import { useI18n } from '../../../i18n/I18nProvider'
import { useAppStore } from '../../../store/useAppStore'
import { api } from '../../../lib/api'
import { formatBytes } from '../../../lib/format'
import { Badge } from '../../ui/Badge'
import { Button } from '../../ui/Button'
import { Modal } from '../../ui/Modal'

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Global preview + install flow for a local `.mrpack` / CurseForge archive.
 * Opened from the Library header file input or by dropping a file on the window.
 */
export function LocalModpackImportDialog(): React.JSX.Element {
  const { t } = useI18n()
  const path = useAppStore((state) => state.localImportPath)
  const closeLocalImport = useAppStore((state) => state.closeLocalImport)
  const applyInstanceState = useAppStore((state) => state.applyInstanceState)
  const pushToast = useAppStore((state) => state.pushToast)
  const navigate = useAppStore((state) => state.navigate)

  const [preview, setPreview] = useState<LocalModpackPreview | null>(null)
  const [name, setName] = useState('')
  const [inspecting, setInspecting] = useState(false)
  const [inspectError, setInspectError] = useState<string | null>(null)
  const [installing, setInstalling] = useState(false)
  const [installError, setInstallError] = useState<string | null>(null)
  const [progress, setProgress] = useState<ModpackInstallProgress | null>(null)

  useEffect(() => {
    if (!path) {
      setPreview(null)
      setName('')
      setInspecting(false)
      setInspectError(null)
      setInstalling(false)
      setInstallError(null)
      setProgress(null)
      return
    }
    let cancelled = false
    setPreview(null)
    setName('')
    setInspectError(null)
    setInstallError(null)
    setProgress(null)
    setInspecting(true)
    void api.localModpack
      .inspect(path)
      .then((result) => {
        if (cancelled) return
        setPreview(result)
        setName(result.name.slice(0, 32))
      })
      .catch((error: unknown) => {
        if (!cancelled) setInspectError(errorText(error))
      })
      .finally(() => {
        if (!cancelled) setInspecting(false)
      })
    return () => {
      cancelled = true
    }
  }, [path])

  useEffect(
    () =>
      api.modrinth.onModpackProgress((next) => {
        if (path) setProgress(next)
      }),
    [path]
  )

  if (!path) return <></>

  const handleClose = (): void => {
    if (installing) {
      void api.modrinth.cancelModpack()
      return
    }
    closeLocalImport()
  }

  const install = async (): Promise<void> => {
    if (!preview || installing) return
    setInstalling(true)
    setInstallError(null)
    setProgress(null)
    try {
      const result = await api.localModpack.install({
        path: preview.path,
        ...(name.trim() ? { name: name.trim() } : {})
      })
      applyInstanceState(result.state)
      pushToast('discover.modpackSuccess', 'success', { name: result.name, files: result.files })
      closeLocalImport()
      navigate('library')
    } catch (error: unknown) {
      const message = errorText(error)
      if (/cancel/i.test(message)) {
        setInstallError(t('discover.modpackCancelled'))
      } else {
        setInstallError(message)
      }
      setInstalling(false)
    }
  }

  return (
    <Modal
      open
      onClose={handleClose}
      title={t('localImport.title')}
      description={t('localImport.desc')}
      icon={<FileArchive size={18} />}
      footer={
        <>
          <Button variant="ghost" onClick={handleClose}>
            {installing ? t('localImport.cancelInstall') : t('launch.cancel')}
          </Button>
          {preview && !installing && (
            <Button
              variant="primary"
              data-local-import-action="install"
              disabled={!name.trim()}
              onClick={() => void install()}
            >
              {t('localImport.install')}
            </Button>
          )}
        </>
      }
    >
      {inspecting && (
        <p className="py-10 text-center text-[12px] text-ink-400">{t('localImport.inspecting')}</p>
      )}

      {!inspecting && inspectError && (
        <div className="rounded-2xl border danger-border danger-surface px-4 py-4">
          <p className="text-[12px] font-semibold danger-text">{t('localImport.errorTitle')}</p>
          <p className="mt-1 break-words text-[11px] leading-relaxed text-ink-500">
            {t('localImport.error', { message: inspectError })}
          </p>
        </div>
      )}

      {!inspecting && preview && (
        <div data-local-modpack-kind={preview.kind}>
          <div className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink-900">
              {preview.name}
            </p>
            <Badge variant={preview.kind === 'mrpack' ? 'pink' : 'moss'}>
              {preview.kind === 'mrpack' ? 'Modrinth .mrpack' : 'CurseForge zip'}
            </Badge>
          </div>
          {preview.summary && (
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-500">{preview.summary}</p>
          )}

          <dl className="mt-4 grid grid-cols-2 gap-2.5 rounded-2xl border border-white/80 bg-white/45 p-3.5 text-[11px] sm:grid-cols-4">
            <div>
              <dt className="text-[10px] uppercase tracking-[0.1em] text-ink-400">
                {t('localImport.version')}
              </dt>
              <dd className="mt-0.5 truncate font-medium text-ink-800">{preview.version ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase tracking-[0.1em] text-ink-400">
                {t('localImport.gameVersion')}
              </dt>
              <dd className="mt-0.5 truncate font-medium text-ink-800">{preview.gameVersion}</dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase tracking-[0.1em] text-ink-400">
                {t('localImport.loader')}
              </dt>
              <dd className="mt-0.5 truncate font-medium text-ink-800">
                {preview.loader === 'vanilla'
                  ? t('instance.loaderVanilla')
                  : `${preview.loader === 'fabric' ? 'Fabric' : preview.loader === 'neoforge' ? 'NeoForge' : 'Forge'} ${preview.loaderVersion}`}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase tracking-[0.1em] text-ink-400">
                {t('localImport.files')}
              </dt>
              <dd className="mt-0.5 truncate font-medium text-ink-800">
                {preview.fileCount} · {formatBytes(preview.fileSize)}
              </dd>
            </div>
          </dl>

          <div className="mt-4">
            <label htmlFor="local-modpack-name" className="text-[11px] font-medium text-ink-700">
              {t('localImport.name')}
            </label>
            <input
              id="local-modpack-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={32}
              className="mt-1.5 h-10 w-full rounded-xl border border-white/85 bg-white/65 px-3 text-[12px] text-ink-900 outline-none focus:border-blossom-300/80 focus:bg-white/90 focus:ring-2 focus:ring-blossom-300/30"
            />
          </div>

          <div className="mt-3 space-y-1.5 rounded-xl border border-blossom-200/70 bg-blossom-50/60 px-3.5 py-2.5 text-[10.5px] leading-relaxed text-blossom-700">
            {preview.needsNetwork && preview.fileCount > 0 && (
              <p>{t('localImport.networkHint', { count: preview.fileCount })}</p>
            )}
            <p>{t('localImport.noUpdateHint')}</p>
          </div>

          {installing && (
            <div className="mt-4 rounded-2xl border border-white/80 bg-white/45 px-4 py-3.5">
              <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 flex-1 truncate text-[11.5px] font-medium text-ink-700">
                  {progress
                    ? t('discover.modpackProgress', { label: progress.label })
                    : t('localImport.installing')}
                </p>
                <span className="shrink-0 font-pixel text-[10px] text-blossom-700">
                  {progress && progress.total > 0
                    ? `${Math.round((progress.completed / progress.total) * 100)}%`
                    : ''}
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/70">
                <div
                  className="h-full rounded-full bg-[linear-gradient(90deg,#f4b6c9,#bf527a)] transition-[width] duration-300 ease-out"
                  style={{
                    width: `${
                      progress && progress.total > 0
                        ? Math.max(
                            4,
                            Math.min(100, (progress.completed / progress.total) * 100)
                          )
                        : 4
                    }%`
                  }}
                />
              </div>
              <p className="mt-2 text-[10px] text-ink-400">
                {progress
                  ? t(`discover.modpackPhase.${progress.phase}` as MessageKey)
                  : t('localImport.installing')}
                {progress?.currentFile ? ` · ${progress.currentFile}` : ''}
              </p>
            </div>
          )}

          {installError && (
            <p className="mt-3 rounded-xl border danger-border danger-surface px-3 py-2 text-[10.5px] leading-relaxed danger-text">
              {installError}
            </p>
          )}
        </div>
      )}
    </Modal>
  )
}

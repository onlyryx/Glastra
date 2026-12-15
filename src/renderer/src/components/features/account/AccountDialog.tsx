import { useEffect, useState } from 'react'
import { Check, Copy, Coffee, KeyRound, Loader2, RefreshCw } from 'lucide-react'
import type { MicrosoftDeviceCode } from '@shared/models'
import { useI18n } from '../../../i18n/I18nProvider'
import { useAppStore } from '../../../store/useAppStore'
import { api } from '../../../lib/api'
import { Modal } from '../../ui/Modal'
import { Button } from '../../ui/Button'
import { Badge } from '../../ui/Badge'
import { SkinAvatar } from '../../art/Skins'

type LoginState = 'idle' | 'starting' | 'waiting' | 'error' | 'success'

export function AccountDialog(): React.JSX.Element {
  const { t } = useI18n()
  const open = useAppStore((state) => state.accountDialogOpen)
  const setOpen = useAppStore((state) => state.setAccountDialogOpen)
  const navigate = useAppStore((state) => state.navigate)
  const accounts = useAppStore((state) => state.accounts)
  const saveOfflineProfile = useAppStore((state) => state.saveOfflineProfile)
  const setActiveProfile = useAppStore((state) => state.setActiveProfile)
  const refreshSkin = useAppStore((state) => state.refreshSkin)
  const startMicrosoftLogin = useAppStore((state) => state.startMicrosoftLogin)
  const pollMicrosoftLogin = useAppStore((state) => state.pollMicrosoftLogin)
  const openExternal = useAppStore((state) => state.openExternal)

  const activeProfile = accounts?.activeProfile ?? null
  const activeOffline = activeProfile?.type === 'offline' ? activeProfile : null
  const [name, setName] = useState(activeOffline?.name ?? '')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [device, setDevice] = useState<MicrosoftDeviceCode | null>(null)
  const [loginState, setLoginState] = useState<LoginState>('idle')
  const [loginError, setLoginError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [refreshingSkinId, setRefreshingSkinId] = useState<string | null>(null)

  const handleRefreshSkin = async (profileId: string): Promise<void> => {
    if (refreshingSkinId) return
    setRefreshingSkinId(profileId)
    try {
      await refreshSkin(profileId)
    } finally {
      setRefreshingSkinId(null)
    }
  }

  useEffect(() => {
    if (!open) return
    setName(activeOffline?.name ?? '')
    setError(null)
    setDevice(null)
    setLoginState('idle')
    setLoginError(null)
    setConfigured(null)
    setRefreshingSkinId(null)
    void api.accounts
      .microsoftConfigured()
      .then(setConfigured)
      .catch(() => setConfigured(false))
    // Active profile changes deliberately reset the offline form only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeProfile?.id])

  useEffect(() => {
    if (!open || !device || loginState !== 'waiting') return

    let cancelled = false
    let timer: number | null = null
    let delay = Math.max(3, device.interval) * 1000

    const poll = async (): Promise<void> => {
      let result: Awaited<ReturnType<typeof pollMicrosoftLogin>>
      try {
        result = await pollMicrosoftLogin(device.deviceCode)
      } catch (error) {
        if (!cancelled) {
          setLoginState('error')
          setLoginError(error instanceof Error ? error.message : t('account.microsoftError'))
        }
        return
      }
      if (cancelled) return
      if (!result) {
        setLoginState('error')
        setLoginError(t('account.microsoftError'))
        return
      }
      if (result.status === 'pending') {
        delay = Math.max(3, result.interval) * 1000
        timer = window.setTimeout(() => void poll(), delay)
        return
      }
      if (result.status === 'success') {
        setDevice(null)
        setLoginState('success')
        setLoginError(null)
        window.setTimeout(() => setOpen(false), 900)
        return
      }
      setLoginState('error')
      setLoginError(
        result.code === 'EXPIRED'
          ? t('account.microsoftExpired')
          : result.message || t('account.microsoftError')
      )
    }

    timer = window.setTimeout(() => void poll(), delay)
    return () => {
      cancelled = true
      if (timer !== null) window.clearTimeout(timer)
    }
  }, [device, loginState, open, pollMicrosoftLogin, setOpen, t])

  const save = async (): Promise<void> => {
    const trimmed = name.trim()

    if (!/^[A-Za-z0-9_]{3,16}$/.test(trimmed)) {
      setError(t('account.validation'))
      return
    }

    const duplicate = accounts?.profiles.some(
      (profile) =>
        profile.name.toLowerCase() === trimmed.toLowerCase() &&
        profile.id !== activeOffline?.id
    )

    if (duplicate) {
      setError(t('account.duplicate'))
      return
    }

    setSaving(true)
    const saved = await saveOfflineProfile(trimmed, activeOffline?.id)
    setSaving(false)

    if (!saved) {
      setError(t('account.saveError'))
      return
    }

    setError(null)
  }

  const copyCode = async (code: string): Promise<void> => {
    try {
      await api.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  useEffect(() => {
    if (!device) return
    void copyCode(device.userCode)
    // Copy once when a fresh device code appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device?.userCode])

  const startMicrosoft = async (): Promise<void> => {
    setLoginState('starting')
    setLoginError(null)
    setCopied(false)
    try {
      const code = await startMicrosoftLogin()
      setDevice(code)
      setLoginState('waiting')
      await openExternal(code.verificationUri)
    } catch (error) {
      setLoginState('error')
      setLoginError(error instanceof Error ? error.message : t('account.microsoftError'))
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => setOpen(false)}
      title={t('account.title')}
      icon={<Coffee size={18} />}
      footer={
        <>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            {t('account.close')}
          </Button>
          <Button variant="primary" loading={saving} onClick={() => void save()}>
            {activeProfile?.type === 'microsoft' ? t('account.offlineNew') : t('account.save')}
          </Button>
        </>
      }
    >
      {accounts && accounts.profiles.length > 0 && (
        <div className="mt-1">
          <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.12em] text-ink-400">
            {t('account.profiles')}
          </p>
          <div className="space-y-1.5">
            {accounts.profiles.map((profile) => {
              const active = profile.id === accounts.activeProfileId
              return (
                <div
                  key={profile.id}
                  className={`flex items-center gap-3 rounded-2xl border px-3 py-2.5 ${
                    active ? 'border-blossom-200/85 bg-blossom-50/60' : 'border-white/80 bg-white/40'
                  }`}
                >
                  <SkinAvatar
                    size={32}
                    skinUrl={profile.type === 'microsoft' ? profile.skinUrl ?? null : null}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-ink-800">
                      {profile.name}
                    </span>
                    <span className="text-[10.5px] text-ink-400">
                      {profile.type === 'microsoft'
                        ? t('account.microsoftBadge')
                        : t('account.offlineBadge')}
                    </span>
                  </span>
                  {profile.type === 'microsoft' && (
                    <button
                      type="button"
                      onClick={() => void handleRefreshSkin(profile.id)}
                      disabled={refreshingSkinId !== null}
                      aria-label={`${t('account.refreshSkin')} ${profile.name}`}
                      title={t('account.refreshSkinHint')}
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-white/85 bg-white/55 px-2.5 text-[10.5px] font-medium text-ink-500 transition-colors hover:bg-white hover:text-ink-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blossom-400/60 disabled:cursor-wait disabled:opacity-60"
                    >
                      <RefreshCw
                        size={12}
                        className={refreshingSkinId === profile.id ? 'animate-spin' : undefined}
                      />
                      {refreshingSkinId === profile.id
                        ? t('account.refreshingSkin')
                        : t('account.refreshSkin')}
                    </button>
                  )}
                  {active ? (
                    <Badge variant="pink">{t('account.active')}</Badge>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 px-2.5 text-[11.5px]"
                      onClick={() => void setActiveProfile(profile.id)}
                    >
                      {t('account.switch')}
                    </Button>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="mt-4">
        <label htmlFor="offline-profile-name" className="text-[11px] font-medium text-ink-700">
          {activeProfile?.type === 'microsoft'
            ? t('account.offlineNew')
            : activeOffline
              ? t('account.edit')
              : t('account.name')}
        </label>
        <input
          id="offline-profile-name"
          value={name}
          onChange={(event) => {
            setName(event.target.value)
            setError(null)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void save()
          }}
          maxLength={16}
          autoComplete="off"
          spellCheck={false}
          placeholder="Steve"
          className="mt-1.5 h-10 w-full rounded-xl border border-white/85 bg-white/65 px-3 text-[13px] text-ink-900 outline-none transition-all placeholder:text-ink-300 focus:border-blossom-300/80 focus:bg-white/90 focus:ring-2 focus:ring-blossom-300/30"
        />
        <div className="mt-1.5 flex items-start justify-between gap-3">
          <p className="text-[10.5px] text-ink-400">{t('account.nameHint')}</p>
          {error && <p className="text-right text-[10.5px] danger-text">{error}</p>}
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-white/80 bg-white/35 p-4">
        <div className="flex items-center gap-2.5">
          <KeyRound size={15} className="text-ink-400" />
          <p className="flex-1 text-[12px] font-medium text-ink-600">{t('account.microsoft')}</p>
          {configured === true && <Badge variant="moss">{t('launch.ready')}</Badge>}
        </div>

        {configured === false ? (
          <div className="mt-2.5">
            <p className="text-[10.5px] leading-relaxed text-ink-400">
              {t('account.microsoftConfiguredHint')}
            </p>
            <Button
              variant="subtle"
              size="sm"
              className="mt-2"
              onClick={() => {
                setOpen(false)
                navigate('settings')
              }}
            >
              {t('account.goSettings')}
            </Button>
          </div>
        ) : loginState === 'waiting' && device ? (
          <div className="mt-3">
            <p className="text-[10.5px] text-ink-400">{t('account.microsoftWaiting')}</p>
            <div className="mt-2 flex items-center gap-2">
              <span className="font-pixel text-[18px] tracking-[0.2em] text-ink-900">
                {device.userCode}
              </span>
              <button
                type="button"
                onClick={() => void copyCode(device.userCode)}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/80 bg-white/55 px-2 text-[10.5px] font-medium text-ink-500 transition-colors hover:bg-white/85 hover:text-ink-800"
                aria-label={t('account.microsoftCopy')}
              >
                {copied ? <Check size={11} className="text-moss-600" /> : <Copy size={11} />}
                {copied ? t('account.microsoftCopied') : t('account.microsoftCopy')}
              </button>
              <Loader2 size={14} className="animate-spin text-ink-300" />
            </div>
            {copied && (
              <p className="mt-1 text-[10px] text-moss-600">{t('account.microsoftCopiedHint')}</p>
            )}
            <Button
              variant="subtle"
              size="sm"
              className="mt-2"
              onClick={() => void openExternal(device.verificationUri)}
            >
              {t('account.microsoftOpen')}
            </Button>
          </div>
        ) : loginState === 'success' ? (
          <p className="mt-2.5 text-[11px] text-moss-700">{t('account.microsoftSuccess')}</p>
        ) : (
          <>
            {loginError && (
              <p className="mt-2.5 text-[10.5px] danger-text">{loginError}</p>
            )}
            <Button
              variant="subtle"
              size="sm"
              className="mt-2.5"
              loading={loginState === 'starting'}
              disabled={configured !== true}
              leftIcon={<KeyRound size={12} />}
              onClick={() => void startMicrosoft()}
            >
              {t('account.microsoftStart')}
            </Button>
          </>
        )}
      </div>
    </Modal>
  )
}

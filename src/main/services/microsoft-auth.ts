import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { safeStorage } from 'electron'
import type {
  AccountState,
  MicrosoftDeviceCode,
  MicrosoftLoginResult,
  MicrosoftProfile
} from '@shared/models'
import { AppError } from '../errors'
import { DEFAULT_MICROSOFT_CLIENT_ID } from '@shared/constants'
import type { AccountService } from './accounts'
import type { SettingsService } from './settings'

const AUTHORITY = 'https://login.microsoftonline.com/consumers/oauth2/v2.0'
const XBOX_AUTH = 'https://user.auth.xboxlive.com/user/authenticate'
const XSTS_AUTH = 'https://xsts.auth.xboxlive.com/xsts/authorize'
const MINECRAFT_AUTH = 'https://api.minecraftservices.com/authentication/login_with_xbox'
const MINECRAFT_PROFILE = 'https://api.minecraftservices.com/minecraft/profile'
const SCOPE = 'XboxLive.signin offline_access'

interface StoredTokens {
  refreshToken: string
  minecraftAccessToken: string
  minecraftExpiresAt: number
}

export interface MicrosoftTokenStore {
  get(profileId: string): Promise<StoredTokens | null>
  set(profileId: string, tokens: StoredTokens): Promise<void>
  remove(profileId: string): Promise<void>
}

interface TokenResponse {
  access_token?: string
  refresh_token?: string
  expires_in?: number
  error?: string
  error_description?: string
}

interface XboxResponse {
  Token?: string
  DisplayClaims?: { xui?: Array<{ uhs?: string }> }
  XErr?: number
}

interface MinecraftAuthResponse {
  access_token?: string
  expires_in?: number
}

interface MinecraftProfileResponse {
  id?: string
  name?: string
  skins?: Array<{ url?: string }>
}

interface PendingDeviceCode {
  clientId: string
  expiresAt: number
}

export class EncryptedMicrosoftTokenStore implements MicrosoftTokenStore {
  private cache: Record<string, StoredTokens> | null = null

  constructor(private readonly filePath: string) {}

  async get(profileId: string): Promise<StoredTokens | null> {
    return this.load()[profileId] ?? null
  }

  async set(profileId: string, tokens: StoredTokens): Promise<void> {
    const data = this.load()
    data[profileId] = tokens
    this.persist(data)
  }

  async remove(profileId: string): Promise<void> {
    const data = this.load()
    delete data[profileId]
    this.persist(data)
  }

  private load(): Record<string, StoredTokens> {
    if (this.cache) return this.cache
    try {
      const raw = JSON.parse(readFileSync(this.filePath, 'utf8')) as {
        version?: number
        payload?: string
      }
      if (raw.version !== 1 || typeof raw.payload !== 'string') throw new Error('bad vault')
      if (!safeStorage.isEncryptionAvailable()) throw new Error('encryption unavailable')
      const decrypted = safeStorage.decryptString(Buffer.from(raw.payload, 'base64'))
      this.cache = JSON.parse(decrypted) as Record<string, StoredTokens>
    } catch {
      this.cache = {}
    }
    return this.cache
  }

  private persist(data: Record<string, StoredTokens>): void {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new AppError('AUTH_STORAGE', 'Secure token storage is unavailable on this system.')
    }
    this.cache = data
    const directory = path.dirname(this.filePath)
    const temporary = `${this.filePath}.tmp`
    mkdirSync(directory, { recursive: true })
    const encrypted = safeStorage.encryptString(JSON.stringify(data)).toString('base64')
    writeFileSync(
      temporary,
      `${JSON.stringify({ version: 1, payload: encrypted })}\n`,
      'utf8'
    )
    renameSync(temporary, this.filePath)
  }
}

export class MicrosoftAuthService {
  private readonly pending = new Map<string, PendingDeviceCode>()

  constructor(
    private readonly settings: SettingsService,
    private readonly accounts: AccountService,
    private readonly tokens: MicrosoftTokenStore,
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  isConfigured(): boolean {
    return this.clientId().length > 0
  }

  async startDeviceCode(): Promise<MicrosoftDeviceCode> {
    const clientId = this.requireClientId()
    const response = await this.formRequest(`${AUTHORITY}/devicecode`, {
      client_id: clientId,
      scope: SCOPE
    })
    if (!response.ok) {
      const error = (await response.json().catch(() => ({}))) as TokenResponse
      throw new AppError(
        'AUTH',
        error.error_description ?? error.error ?? 'Microsoft device authorization failed.'
      )
    }

    const body = (await response.json()) as {
      device_code?: string
      user_code?: string
      verification_uri?: string
      expires_in?: number
      interval?: number
    }
    if (
      typeof body.device_code !== 'string' ||
      typeof body.user_code !== 'string' ||
      typeof body.verification_uri !== 'string'
    ) {
      throw new AppError('AUTH', 'Microsoft returned an invalid device code.')
    }

    const expiresIn = typeof body.expires_in === 'number' ? body.expires_in : 900
    this.pending.set(body.device_code, {
      clientId,
      expiresAt: Date.now() + expiresIn * 1000
    })

    return {
      deviceCode: body.device_code,
      userCode: body.user_code,
      verificationUri: body.verification_uri,
      expiresIn,
      interval: typeof body.interval === 'number' ? Math.max(1, body.interval) : 5
    }
  }

  async pollDeviceCode(deviceCode: string): Promise<MicrosoftLoginResult> {
    const pending = this.pending.get(deviceCode)
    if (!pending) {
      return { status: 'error', code: 'EXPIRED', message: 'Device code is no longer valid.' }
    }
    if (Date.now() >= pending.expiresAt) {
      this.pending.delete(deviceCode)
      return { status: 'error', code: 'EXPIRED', message: 'Device code expired.' }
    }

    const response = await this.formRequest(`${AUTHORITY}/token`, {
      client_id: pending.clientId,
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      device_code: deviceCode
    })
    const body = (await response.json()) as TokenResponse

    if (!response.ok) {
      if (body.error === 'authorization_pending') {
        return { status: 'pending', interval: 5 }
      }
      if (body.error === 'slow_down') {
        return { status: 'pending', interval: 8 }
      }
      this.pending.delete(deviceCode)
      return {
        status: 'error',
        code: body.error ?? 'AUTH',
        message: body.error_description ?? 'Microsoft authentication failed.'
      }
    }

    if (!body.access_token || !body.refresh_token) {
      return { status: 'error', code: 'AUTH', message: 'Microsoft did not return tokens.' }
    }

    this.pending.delete(deviceCode)
    return this.completeLogin(body.access_token, body.refresh_token)
  }

  async getMinecraftSession(profileId: string): Promise<{
    accessToken: string
    uuid: string
    name: string
  }> {
    const profile = this.accounts.getProfile(profileId)
    if (profile.type !== 'microsoft') {
      throw new AppError('VALIDATION', 'This is not a Microsoft account.')
    }

    const stored = await this.tokens.get(profileId)
    if (stored && stored.minecraftExpiresAt > Date.now() + 60_000) {
      return {
        accessToken: stored.minecraftAccessToken,
        uuid: profile.uuid,
        name: profile.name
      }
    }
    if (!stored?.refreshToken) {
      throw new AppError('AUTH_EXPIRED', 'Microsoft session expired. Please sign in again.')
    }

    const { session, refreshToken } = await this.refreshMinecraftSession(stored)
    await this.tokens.set(profileId, {
      refreshToken,
      minecraftAccessToken: session.accessToken,
      minecraftExpiresAt: session.expiresAt
    })
    const updated: MicrosoftProfile = {
      ...profile,
      name: session.name,
      uuid: session.uuid,
      skinUrl: session.skinUrl
    }
    this.accounts.saveMicrosoft(updated)
    return { accessToken: session.accessToken, uuid: session.uuid, name: session.name }
  }

  /**
   * Re-fetches the Microsoft profile (name, UUID and skin URL) using the stored
   * refresh token, without sending the user through the device-code login again.
   */
  async refreshSkin(profileId: string): Promise<{ accounts: AccountState; skinChanged: boolean }> {
    const profile = this.accounts.getProfile(profileId)
    if (profile.type !== 'microsoft') {
      throw new AppError('VALIDATION', 'Only Microsoft accounts have a skin.')
    }

    const stored = await this.tokens.get(profileId)
    if (!stored) {
      throw new AppError('AUTH_EXPIRED', 'Microsoft session expired. Please sign in again.')
    }

    const { session, refreshToken } = await this.refreshMinecraftSession(stored)
    await this.tokens.set(profileId, {
      refreshToken,
      minecraftAccessToken: session.accessToken,
      minecraftExpiresAt: session.expiresAt
    })
    const updated: MicrosoftProfile = {
      ...profile,
      name: session.name,
      uuid: session.uuid,
      skinUrl: session.skinUrl
    }
    const accounts = this.accounts.saveMicrosoft(updated)
    return {
      accounts,
      skinChanged: (profile.skinUrl ?? null) !== (session.skinUrl ?? null)
    }
  }

  private async refreshMinecraftSession(stored: StoredTokens): Promise<{
    session: {
      accessToken: string
      expiresAt: number
      uuid: string
      name: string
      skinUrl: string | null
    }
    refreshToken: string
  }> {
    if (!stored.refreshToken) {
      throw new AppError('AUTH_EXPIRED', 'Microsoft session expired. Please sign in again.')
    }

    const refreshResponse = await this.formRequest(`${AUTHORITY}/token`, {
      client_id: this.requireClientId(),
      grant_type: 'refresh_token',
      refresh_token: stored.refreshToken,
      scope: SCOPE
    })
    const refreshed = (await refreshResponse.json()) as TokenResponse
    if (!refreshResponse.ok || !refreshed.access_token) {
      throw new AppError('AUTH_EXPIRED', 'Microsoft session expired. Please sign in again.')
    }

    const session = await this.authenticateMinecraft(refreshed.access_token)
    return { session, refreshToken: refreshed.refresh_token ?? stored.refreshToken }
  }

  private async completeLogin(
    microsoftAccessToken: string,
    refreshToken: string
  ): Promise<MicrosoftLoginResult> {
    try {
      const session = await this.authenticateMinecraft(microsoftAccessToken)
      const profileId = `ms-${session.uuid}`
      const profile: MicrosoftProfile = {
        id: profileId,
        name: session.name,
        uuid: session.uuid,
        createdAt: Date.now(),
        type: 'microsoft',
        skinUrl: session.skinUrl
      }
      const accounts = this.accounts.saveMicrosoft(profile)
      await this.tokens.set(profileId, {
        refreshToken,
        minecraftAccessToken: session.accessToken,
        minecraftExpiresAt: session.expiresAt
      })
      return { status: 'success', accounts }
    } catch (error) {
      return {
        status: 'error',
        code: error instanceof AppError ? error.code : 'AUTH',
        message: error instanceof Error ? error.message : String(error)
      }
    }
  }

  private async authenticateMinecraft(microsoftAccessToken: string): Promise<{
    accessToken: string
    expiresAt: number
    uuid: string
    name: string
    skinUrl: string | null
  }> {
    const xbox = await this.jsonRequest<XboxResponse>(XBOX_AUTH, {
      Properties: {
        AuthMethod: 'RPS',
        SiteName: 'user.auth.xboxlive.com',
        RpsTicket: `d=${microsoftAccessToken}`
      },
      RelyingParty: 'http://auth.xboxlive.com',
      TokenType: 'JWT'
    })
    const xboxToken = xbox.Token
    const userHash = xbox.DisplayClaims?.xui?.[0]?.uhs
    if (!xboxToken || !userHash) {
      throw new AppError('AUTH', 'Xbox Live authentication failed.')
    }

    const xstsResponse = await this.fetchImpl(XSTS_AUTH, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'x-xbl-contract-version': '1'
      },
      body: JSON.stringify({
        Properties: { SandboxId: 'RETAIL', UserTokens: [xboxToken] },
        RelyingParty: 'rp://api.minecraftservices.com/',
        TokenType: 'JWT'
      }),
      signal: AbortSignal.timeout(20_000)
    })
    const xstsText = await xstsResponse.text()
    const xsts = parseJson<XboxResponse>(xstsText)
    if (!xstsResponse.ok || !xsts.Token) {
      throw new AppError(
        'AUTH',
        xsts.XErr ? xstsMessage(xsts.XErr) : `Xbox Live authorization failed: ${xstsText.slice(0, 300)}`
      )
    }

    const minecraftUserHash = xsts.DisplayClaims?.xui?.[0]?.uhs ?? userHash
    const loginResponse = await this.fetchImpl(MINECRAFT_AUTH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ identityToken: `XBL3.0 x=${minecraftUserHash};${xsts.Token}` }),
      signal: AbortSignal.timeout(20_000)
    })
    const loginText = await loginResponse.text()
    const login = parseJson<MinecraftAuthResponse>(loginText)
    if (!loginResponse.ok || !login.access_token) {
      throw new AppError('AUTH', minecraftAuthError(loginResponse.status, loginText))
    }

    const profileResponse = await this.fetchImpl(MINECRAFT_PROFILE, {
      headers: {
        Authorization: `Bearer ${login.access_token}`,
        Accept: 'application/json'
      },
      signal: AbortSignal.timeout(20_000)
    })
    const profileText = await profileResponse.text()
    if (profileResponse.status === 404) {
      throw new AppError('AUTH', 'This Microsoft account does not own Minecraft: Java Edition.')
    }
    const profile = parseJson<MinecraftProfileResponse>(profileText)
    if (!profileResponse.ok || !profile.id || !profile.name) {
      throw new AppError(
        'AUTH',
        `Minecraft profile request failed (HTTP ${profileResponse.status}): ${profileText.slice(0, 300)}`
      )
    }

    return {
      accessToken: login.access_token,
      expiresAt: Date.now() + (login.expires_in ?? 86_400) * 1000,
      uuid: formatUuid(profile.id),
      name: profile.name,
      skinUrl: normalizeSkinUrl(profile.skins?.[0]?.url)
    }
  }

  private clientId(): string {
    const fromEnvironment = process.env.GLASTRA_MS_CLIENT_ID?.trim()
    if (fromEnvironment) return fromEnvironment

    // Legacy / self-hosted override: kept for existing profiles and forks that
    // stored their own Azure public client ID before Glastra shipped one.
    const configured = this.settings.get().microsoftClientId?.trim()
    if (configured) return configured

    return DEFAULT_MICROSOFT_CLIENT_ID
  }

  private requireClientId(): string {
    return this.clientId()
  }

  private formRequest(url: string, values: Record<string, string>): Promise<Response> {
    return this.fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json'
      },
      body: new URLSearchParams(values).toString(),
      signal: AbortSignal.timeout(20_000)
    })
  }

  private async jsonRequest<T>(url: string, body: unknown): Promise<T> {
    const response = await this.fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'x-xbl-contract-version': '1'
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000)
    })
    if (!response.ok) {
      const parsed = (await response.json().catch(() => ({}))) as XboxResponse
      throw new AppError('AUTH', xstsMessage(parsed.XErr))
    }
    return (await response.json()) as T
  }
}

function parseJson<T>(text: string): T {
  try {
    return JSON.parse(text) as T
  } catch {
    return {} as T
  }
}

function minecraftAuthError(status: number, text: string): string {
  let detail = text.slice(0, 500)
  try {
    const parsed = JSON.parse(text) as {
      error?: unknown
      errorMessage?: unknown
      error_description?: unknown
    }
    const value = parsed.errorMessage ?? parsed.error_description ?? parsed.error
    if (typeof value === 'string' && value.length > 0) detail = value
  } catch {
    // Keep the raw text when the service does not return JSON.
  }

  if (/app registration/i.test(detail)) {
    return `Minecraft Services rejected this Azure Client ID: ${detail}. Submit the Client ID and Tenant ID for Mojang approval at https://aka.ms/mce-reviewappid.`
  }
  return `Minecraft authentication failed (HTTP ${status}): ${detail || 'empty response'}`
}

function xstsMessage(code: number | undefined): string {
  switch (code) {
    case 2_148_916_233:
      return 'This Microsoft account has no Xbox profile.'
    case 2_148_916_235:
      return 'Xbox Live is not available in this region.'
    case 2_148_916_236:
    case 2_148_916_237:
      return 'Xbox Live requires adult verification.'
    case 2_148_916_238:
      return 'This child account needs family approval to use Xbox Live.'
    default:
      return 'Xbox Live authorization failed.'
  }
}

/**
 * Minecraft skins are served from `textures.minecraft.net`, often as an `http:`
 * URL. The renderer runs under a strict CSP, so only HTTPS URLs on Mojang's
 * texture host are accepted and are upgraded in place.
 */
export function normalizeSkinUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (!/(^|\.)minecraft\.net$/i.test(url.hostname)) return null
    url.protocol = 'https:'
    return url.toString()
  } catch {
    return null
  }
}

function formatUuid(id: string): string {
  const hex = id.replace(/-/g, '').toLowerCase()
  if (!/^[a-f0-9]{32}$/.test(hex)) return id
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

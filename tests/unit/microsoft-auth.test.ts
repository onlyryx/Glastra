import { mkdtemp, rm } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { AccountService } from '../../src/main/services/accounts'
import { SettingsService } from '../../src/main/services/settings'
import { DEFAULT_MICROSOFT_CLIENT_ID } from '../../src/shared/constants'
import {
  MicrosoftAuthService,
  normalizeSkinUrl,
  type MicrosoftTokenStore
} from '../../src/main/services/microsoft-auth'

const temporaryDirectories: string[] = []

describe('normalizeSkinUrl', () => {
  it('upgrades Mojang texture URLs to https', () => {
    expect(normalizeSkinUrl('http://textures.minecraft.net/texture/abc')).toBe(
      'https://textures.minecraft.net/texture/abc'
    )
    expect(normalizeSkinUrl('https://textures.minecraft.net/texture/abc')).toBe(
      'https://textures.minecraft.net/texture/abc'
    )
  })

  it('rejects non-Mojang hosts, other protocols and empty values', () => {
    expect(normalizeSkinUrl('https://example.com/skin.png')).toBeNull()
    expect(normalizeSkinUrl('http://evil.minecraft.net.attacker.test/x')).toBeNull()
    expect(normalizeSkinUrl('file:///c:/skin.png')).toBeNull()
    expect(normalizeSkinUrl(null)).toBeNull()
    expect(normalizeSkinUrl(42)).toBeNull()
  })
})

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

describe('MicrosoftAuthService', () => {
  it('uses the bundled public client ID by default and honours env / legacy overrides', async () => {
    const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-msclient-'))
    temporaryDirectories.push(root)
    const settings = new SettingsService(path.join(root, 'settings.json'), 'en-US')
    const accounts = new AccountService(path.join(root, 'accounts.json'))
    const store: MicrosoftTokenStore = {
      get: async () => null,
      set: async () => undefined,
      remove: async () => undefined
    }

    const previous = process.env.GLASTRA_MS_CLIENT_ID
    delete process.env.GLASTRA_MS_CLIENT_ID
    const sentClientIds: string[] = []
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/devicecode')) {
        const body = new URLSearchParams(String(init?.body ?? ''))
        sentClientIds.push(body.get('client_id') ?? '')
        return json({
          device_code: `device-${sentClientIds.length}`,
          user_code: 'ABCD-EFGH',
          verification_uri: 'https://microsoft.com/devicelogin',
          expires_in: 900,
          interval: 5
        })
      }
      return json({}, 404)
    }) as typeof fetch

    const service = new MicrosoftAuthService(settings, accounts, store, fetchImpl)
    try {
      expect(service.isConfigured()).toBe(true)
      await service.startDeviceCode()
      expect(sentClientIds.at(-1)).toBe(DEFAULT_MICROSOFT_CLIENT_ID)

      process.env.GLASTRA_MS_CLIENT_ID = '11111111-2222-3333-4444-555555555555'
      await service.startDeviceCode()
      expect(sentClientIds.at(-1)).toBe('11111111-2222-3333-4444-555555555555')

      delete process.env.GLASTRA_MS_CLIENT_ID
      settings.update({ microsoftClientId: '00000000-0000-0000-0000-000000000000' })
      await service.startDeviceCode()
      expect(sentClientIds.at(-1)).toBe('00000000-0000-0000-0000-000000000000')
    } finally {
      if (previous === undefined) delete process.env.GLASTRA_MS_CLIENT_ID
      else process.env.GLASTRA_MS_CLIENT_ID = previous
    }
  })

  it('completes device-code → Xbox → Minecraft login and stores a Microsoft profile', async () => {
    const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-msauth-'))
    temporaryDirectories.push(root)
    const settings = new SettingsService(path.join(root, 'settings.json'), 'en-US')
    settings.update({ microsoftClientId: '00000000-0000-0000-0000-000000000000' })
    const accounts = new AccountService(path.join(root, 'accounts.json'))
    const tokens = new Map<string, unknown>()

    const store: MicrosoftTokenStore = {
      get: async (id) => (tokens.get(id) as never) ?? null,
      set: async (id, value) => {
        tokens.set(id, value)
      },
      remove: async (id) => {
        tokens.delete(id)
      }
    }

    const fetchImpl = (async (input: string | URL | Request) => {
      const url = String(input)
      if (url.includes('/devicecode')) {
        return json({
          device_code: 'device-code-value',
          user_code: 'ABCD-EFGH',
          verification_uri: 'https://microsoft.com/devicelogin',
          expires_in: 900,
          interval: 1
        })
      }
      if (url.includes('/oauth2/v2.0/token')) {
        return json({
          access_token: 'microsoft-access',
          refresh_token: 'refresh-token',
          expires_in: 3600
        })
      }
      if (url.includes('user.auth.xboxlive.com')) {
        return json({ Token: 'xbox-token', DisplayClaims: { xui: [{ uhs: 'user-hash' }] } })
      }
      if (url.includes('xsts.auth.xboxlive.com')) {
        return json({ Token: 'xsts-token' })
      }
      if (url.includes('login_with_xbox')) {
        return json({ access_token: 'minecraft-access', expires_in: 86400 })
      }
      if (url.includes('/minecraft/profile')) {
        return json({
          id: '0123456789abcdef0123456789abcdef',
          name: 'Sakura',
          skins: [{ url: 'https://textures.minecraft.net/texture/test' }]
        })
      }
      return json({}, 404)
    }) as typeof fetch

    const service = new MicrosoftAuthService(settings, accounts, store, fetchImpl)
    expect(service.isConfigured()).toBe(true)

    const code = await service.startDeviceCode()
    expect(code.userCode).toBe('ABCD-EFGH')
    const result = await service.pollDeviceCode(code.deviceCode)
    expect(result.status).toBe('success')
    if (result.status !== 'success') throw new Error('login failed')

    expect(result.accounts.activeProfile).toMatchObject({
      type: 'microsoft',
      name: 'Sakura',
      uuid: '01234567-89ab-cdef-0123-456789abcdef'
    })
    expect(tokens.size).toBe(1)

    const session = await service.getMinecraftSession(result.accounts.activeProfile!.id)
    expect(session.accessToken).toBe('minecraft-access')
    expect(session.name).toBe('Sakura')
  })

  it('refreshes the skin URL in place without a new device-code login', async () => {
    const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-msrefresh-'))
    temporaryDirectories.push(root)
    const settings = new SettingsService(path.join(root, 'settings.json'), 'en-US')
    settings.update({ microsoftClientId: '00000000-0000-0000-0000-000000000000' })
    const accounts = new AccountService(path.join(root, 'accounts.json'))
    const profileId = 'ms-01234567-89ab-cdef-0123-456789abcdef'
    accounts.saveMicrosoft({
      id: profileId,
      name: 'OldName',
      uuid: '01234567-89ab-cdef-0123-456789abcdef',
      createdAt: 1,
      type: 'microsoft',
      skinUrl: 'https://textures.minecraft.net/texture/old'
    })

    const tokens = new Map<string, unknown>([
      [
        profileId,
        {
          refreshToken: 'refresh-old',
          minecraftAccessToken: 'mc-old',
          minecraftExpiresAt: Date.now() - 1000
        }
      ]
    ])
    const store: MicrosoftTokenStore = {
      get: async (id) => (tokens.get(id) as never) ?? null,
      set: async (id, value) => {
        tokens.set(id, value)
      },
      remove: async (id) => {
        tokens.delete(id)
      }
    }

    let grantedRefreshToken: string | null = null
    const currentSkin = 'https://textures.minecraft.net/texture/new'
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/oauth2/v2.0/token')) {
        const body = new URLSearchParams(String(init?.body ?? ''))
        grantedRefreshToken = body.get('refresh_token')
        return json({ access_token: 'microsoft-access-2', refresh_token: 'refresh-new', expires_in: 3600 })
      }
      if (url.includes('user.auth.xboxlive.com')) {
        return json({ Token: 'xbox-token', DisplayClaims: { xui: [{ uhs: 'user-hash' }] } })
      }
      if (url.includes('xsts.auth.xboxlive.com')) return json({ Token: 'xsts-token' })
      if (url.includes('login_with_xbox')) return json({ access_token: 'minecraft-access-2', expires_in: 86400 })
      if (url.includes('/minecraft/profile')) {
        return json({
          id: '0123456789abcdef0123456789abcdef',
          name: 'Sakura',
          skins: [{ url: currentSkin }]
        })
      }
      return json({}, 404)
    }) as typeof fetch

    const service = new MicrosoftAuthService(settings, accounts, store, fetchImpl)
    const first = await service.refreshSkin(profileId)

    expect(grantedRefreshToken).toBe('refresh-old')
    expect(first.skinChanged).toBe(true)
    expect(first.accounts.profiles[0]).toMatchObject({
      id: profileId,
      type: 'microsoft',
      name: 'Sakura',
      skinUrl: currentSkin
    })
    expect(tokens.get(profileId)).toMatchObject({
      refreshToken: 'refresh-new',
      minecraftAccessToken: 'minecraft-access-2'
    })

    const second = await service.refreshSkin(profileId)
    expect(second.skinChanged).toBe(false)
    expect(grantedRefreshToken).toBe('refresh-new')
  })

  it('rejects skin refresh for offline profiles or missing sessions', async () => {
    const root = await mkdtemp(path.join(process.cwd(), 'artifacts', 'unit-msrefresh-'))
    temporaryDirectories.push(root)
    const settings = new SettingsService(path.join(root, 'settings.json'), 'en-US')
    settings.update({ microsoftClientId: '00000000-0000-0000-0000-000000000000' })
    const accounts = new AccountService(path.join(root, 'accounts.json'))
    const offline = accounts.saveOffline({ name: 'Steve' }).activeProfile!
    const fetchImpl = (async () => json({}, 500)) as typeof fetch
    const emptyStore: MicrosoftTokenStore = {
      get: async () => null,
      set: async () => undefined,
      remove: async () => undefined
    }
    const service = new MicrosoftAuthService(settings, accounts, emptyStore, fetchImpl)

    await expect(service.refreshSkin(offline.id)).rejects.toThrow(/Only Microsoft accounts/)
    accounts.saveMicrosoft({
      id: 'ms-01234567-89ab-cdef-0123-456789abcdef',
      name: 'NoTokens',
      uuid: '01234567-89ab-cdef-0123-456789abcdef',
      createdAt: 2,
      type: 'microsoft',
      skinUrl: null
    })
    await expect(service.refreshSkin('ms-01234567-89ab-cdef-0123-456789abcdef')).rejects.toThrow(
      /session expired/
    )
  })
})

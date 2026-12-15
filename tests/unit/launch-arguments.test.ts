import { describe, expect, it } from 'vitest'
import { buildLaunchCommand } from '../../src/main/services/minecraft/arguments'
import type { InstalledVersionInfo } from '../../src/main/services/minecraft/types'

const info: InstalledVersionInfo = {
  id: '26.3',
  type: 'release',
  versionDir: 'C:\\game\\versions\\26.3',
  versionJsonPath: 'C:\\game\\versions\\26.3\\26.3.json',
  clientJarPath: 'C:\\game\\versions\\26.3\\26.3.jar',
  assetIndexId: '26.3',
  assetsDir: 'C:\\game\\assets',
  librariesDir: 'C:\\game\\libraries',
  nativesDir: 'C:\\game\\versions\\26.3\\natives',
  classpath: ['C:\\game\\versions\\26.3\\26.3.jar'],
  requiredJavaMajor: 25,
  versionJson: {
    id: '26.3',
    type: 'release',
    mainClass: 'net.minecraft.client.main.Main',
    assets: '26.3',
    assetIndex: { id: '26.3', url: 'https://example.com/assets.json' },
    arguments: {
      jvm: [],
      game: [
        '--username',
        '${auth_player_name}',
        '--width',
        '${resolution_width}',
        '--height',
        '${resolution_height}'
      ]
    }
  }
}

const options = {
  account: { name: 'Steve', uuid: '00000000-0000-4000-8000-000000000000' },
  javaPath: 'C:\\Java\\bin\\java.exe',
  gameDir: 'C:\\game'
}

describe('quick connect arguments', () => {
  it('adds --server and --port for an explicit port', () => {
    const command = buildLaunchCommand(info, {
      ...options,
      quickConnect: { host: 'play.example.com', port: 25566 }
    })

    const quickPlayIndex = command.args.indexOf('--quickPlayMultiplayer')
    expect(quickPlayIndex).toBeGreaterThan(-1)
    expect(command.args[quickPlayIndex + 1]).toBe('play.example.com:25566')
    expect(command.args[quickPlayIndex + 2]).toBe('--quickPlayPath')
    expect(command.args[quickPlayIndex + 3]).toContain('quickPlay')

    const serverIndex = command.args.indexOf('--server')
    expect(serverIndex).toBeGreaterThan(-1)
    expect(command.args[serverIndex + 1]).toBe('play.example.com')
    expect(command.args[serverIndex + 2]).toBe('--port')
    expect(command.args[serverIndex + 3]).toBe('25566')
  })

  it('omits --port for the default port so SRV records can apply', () => {
    const command = buildLaunchCommand(info, {
      ...options,
      quickConnect: { host: 'play.example.com', port: 25565 }
    })

    expect(command.args).toContain('--quickPlayMultiplayer')
    expect(command.args).toContain('play.example.com')
    expect(command.args).not.toContain('--port')
  })

  it('passes Microsoft access tokens and user type to the game arguments', () => {
    const microsoftInfo = {
      ...info,
      versionJson: {
        ...info.versionJson,
        arguments: {
          jvm: [],
          game: [
            '--accessToken',
            '${auth_access_token}',
            '--userType',
            '${user_type}',
            '--uuid',
            '${auth_uuid}'
          ]
        }
      }
    }

    const command = buildLaunchCommand(microsoftInfo, {
      ...options,
      account: {
        name: 'Sakura',
        uuid: '01234567-89ab-cdef-0123-456789abcdef',
        accessToken: 'minecraft-access-token',
        userType: 'msa'
      }
    })

    expect(command.args).toContain('minecraft-access-token')
    expect(command.args).toContain('msa')
    expect(command.args).toContain('01234567-89ab-cdef-0123-456789abcdef')
  })

  it('uses legacy server flags when the version has no arguments array', () => {
    const legacyInfo = {
      ...info,
      versionJson: {
        ...info.versionJson,
        arguments: undefined,
        minecraftArguments: '--username ${auth_player_name}'
      }
    }

    const command = buildLaunchCommand(legacyInfo, {
      ...options,
      quickConnect: { host: 'legacy.example.com', port: 25565 }
    })

    expect(command.args).toContain('--server')
    expect(command.args).toContain('legacy.example.com')
    expect(command.args).not.toContain('--quickPlayMultiplayer')
  })
})

describe('launch settings', () => {
  it('applies the configured memory and window size', () => {
    const command = buildLaunchCommand(info, {
      ...options,
      memoryMb: 8192,
      minMemoryMb: 512,
      width: 1920,
      height: 1080
    })

    expect(command.args).toContain('-Xmx8192M')
    expect(command.args).toContain('-Xms512M')
    expect(command.args[command.args.indexOf('--width') + 1]).toBe('1920')
    expect(command.args[command.args.indexOf('--height') + 1]).toBe('1080')
  })

  it('falls back to the default window size when none is configured', () => {
    const command = buildLaunchCommand(info, { ...options, memoryMb: 4096 })

    expect(command.args[command.args.indexOf('--width') + 1]).toBe('1280')
    expect(command.args[command.args.indexOf('--height') + 1]).toBe('800')
  })
})

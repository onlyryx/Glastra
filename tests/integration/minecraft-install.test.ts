import path from 'node:path'
import { stat } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { MinecraftEngine } from '../../src/main/services/minecraft/engine'
import { provisionTemurin } from '../../src/main/services/runtime/java-provisioner'

const ROOT = path.join(process.cwd(), 'artifacts', 'integration')
const MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'

interface ManifestEntry {
  id: string
  type: string
  url: string
}

describe('real Minecraft installation', () => {
  it(
    'downloads a current version, provisions matching Java, and builds a launch command',
    async () => {
      const manifest = (await fetch(MANIFEST_URL).then((response) => response.json())) as {
        latest: { release: string }
        versions: ManifestEntry[]
      }
      const target = process.env.GLASTRA_TEST_VERSION ?? manifest.latest.release
      const entry = manifest.versions.find((version) => version.id === target)
      expect(entry, `manifest entry for ${target}`).toBeTruthy()

      const engine = new MinecraftEngine({ dataDir: path.join(ROOT, 'minecraft') })
      let lastPercent = -1
      const info = await engine.install(entry!, {
        concurrency: 12,
        onProgress: (progress) => {
          const rounded = Math.floor(progress.percent / 10) * 10
          if (rounded !== lastPercent) {
            lastPercent = rounded
            console.log(
              `[install] ${progress.percent}% ${progress.stage} ${progress.completed}/${progress.total}`
            )
          }
        }
      })

      expect(info.id).toBe(target)
      expect(info.classpath.length).toBeGreaterThan(0)
      expect((await stat(info.clientJarPath)).size).toBeGreaterThan(0)
      expect((await stat(info.nativesDir)).isDirectory()).toBe(true)
      expect(info.requiredJavaMajor).toBeGreaterThanOrEqual(8)

      const java = await provisionTemurin({
        runtimeRoot: path.join(ROOT, 'runtime'),
        requiredMajor: info.requiredJavaMajor,
        onProgress: (progress) => {
          if (progress.percent % 20 < 2) {
            console.log(`[java] ${progress.percent}% ${progress.stage}`)
          }
        }
      })

      expect(java.path).toMatch(/java(\.exe)?$/)
      expect(java.major).toBe(info.requiredJavaMajor)

      const command = engine.buildLaunchCommand(info, {
        account: {
          name: 'TestPlayer',
          uuid: '00000000-0000-3000-8000-000000000000'
        },
        javaPath: java.path,
        gameDir: path.join(ROOT, 'minecraft'),
        memoryMb: 2048,
        width: 1024,
        height: 768
      })

      expect(command.args).toContain('-cp')
      expect(command.args).toContain(info.versionJson.mainClass)
      expect(command.args.join(' ')).toContain('TestPlayer')
      expect(command.args.join(' ')).not.toContain('${')
      console.log(`[command] ${command.args.length} arguments; main class ${info.versionJson.mainClass}`)
    },
    30 * 60 * 1000
  )
})

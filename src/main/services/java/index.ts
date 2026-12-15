import { execFile } from 'node:child_process'
import { readdir, stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { BrowserWindow, dialog } from 'electron'
import type { JavaChooseResult, JavaRuntime, JavaScanResult } from '@shared/models'
import { logger } from '../logger'
import type { SettingsService } from '../settings'
import { collectCandidateSpecs } from './candidates'
import { deduplicateCandidates, resolveCandidateSpecs } from './discovery'
import { parseJavaProbeOutput, type JavaProbe } from './parse'

const PROBE_TIMEOUT_MS = 7000
const PROBE_CONCURRENCY = 4

interface ProbeOutput {
  stdout: string
  stderr: string
}

function runJava(javaPath: string): Promise<ProbeOutput> {
  return new Promise((resolve, reject) => {
    execFile(
      javaPath,
      ['-XshowSettings:properties', '-version'],
      {
        encoding: 'utf8',
        timeout: PROBE_TIMEOUT_MS,
        windowsHide: true,
        maxBuffer: 1024 * 1024
      },
      (error, stdout, stderr) => {
        if (error) {
          const failure = error as Error & { stdout?: string; stderr?: string }
          failure.stdout = stdout
          failure.stderr = stderr
          reject(failure)
          return
        }

        resolve({ stdout, stderr })
      }
    )
  })
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let cursor = 0

  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      results[index] = await worker(items[index]!)
    }
  })

  await Promise.all(runners)
  return results
}

function normalisePathKey(filePath: string): string {
  return process.platform === 'win32' ? filePath.toLowerCase() : filePath
}

export class JavaService {
  private readonly probeCache = new Map<string, { mtimeMs: number; runtime: JavaRuntime }>()

  constructor(
    private readonly settings: SettingsService,
    private readonly managedRuntimeRoot?: string
  ) {}

  async scan(options: { force?: boolean } = {}): Promise<JavaScanResult> {
    if (options.force) this.probeCache.clear()

    const configuredPath = this.settings.get().javaPath
    const specs = collectCandidateSpecs({
      platform: process.platform,
      env: process.env,
      homeDir: os.homedir()
    })

    const managedSpecs = await this.collectManagedSpecs()
    specs.unshift(...managedSpecs)

    if (configuredPath) {
      specs.unshift({ kind: 'path', pattern: configuredPath, source: 'configured' })
    }

    const expanded = await resolveCandidateSpecs(specs)
    const candidates = await deduplicateCandidates(expanded)
    const probed = await mapLimit(candidates, PROBE_CONCURRENCY, (candidate) =>
      this.probe(candidate.path, candidate.source)
    )
    const runtimes = probed.filter((runtime): runtime is JavaRuntime => runtime !== null)

    runtimes.sort((left, right) => {
      if (left.source === 'configured' && right.source !== 'configured') return -1
      if (right.source === 'configured' && left.source !== 'configured') return 1
      if (right.major !== left.major) return right.major - left.major

      return left.path.localeCompare(right.path)
    })

    const warnings: string[] = []
    if (configuredPath && !runtimes.some((runtime) => runtime.source === 'configured')) {
      warnings.push('configured-runtime-unavailable')
    }

    const result: JavaScanResult = {
      runtimes,
      scannedAt: Date.now(),
      configuredPath,
      warnings
    }

    logger.info('Java scan completed', {
      candidates: candidates.length,
      runtimes: runtimes.map((runtime) => `${runtime.version} (${runtime.path})`)
    })

    return result
  }

  async choose(parentWindow: BrowserWindow | null): Promise<JavaChooseResult> {
    const options = {
      title: 'Select a Java executable',
      properties: ['openFile' as const],
      filters:
        process.platform === 'win32'
          ? [{ name: 'Java executable', extensions: ['exe'] }]
          : [{ name: 'All files', extensions: ['*'] }]
    }

    const result = parentWindow
      ? await dialog.showOpenDialog(parentWindow, options)
      : await dialog.showOpenDialog(options)

    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true }
    }

    const selected = result.filePaths[0]!
    const runtime = await this.probe(selected, 'manual')

    if (!runtime) {
      return { canceled: false, error: 'JAVA_INVALID' }
    }

    return { canceled: false, runtime }
  }

  private async collectManagedSpecs(): Promise<
    Array<{ kind: 'path'; pattern: string; source: JavaRuntime['source'] }>
  > {
    if (!this.managedRuntimeRoot) return []

    const entries = await readdir(this.managedRuntimeRoot, { withFileTypes: true }).catch(() => [])
    const executable = process.platform === 'win32' ? 'java.exe' : 'java'
    const specs: Array<{ kind: 'path'; pattern: string; source: JavaRuntime['source'] }> = []

    for (const entry of entries) {
      if (!entry.isDirectory() || !entry.name.startsWith('temurin-')) continue

      const root = path.join(this.managedRuntimeRoot, entry.name)
      specs.push({ kind: 'path', pattern: path.join(root, 'bin', executable), source: 'managed' })

      if (process.platform === 'darwin') {
        specs.push({
          kind: 'path',
          pattern: path.join(root, 'Contents', 'Home', 'bin', executable),
          source: 'managed'
        })
      }
    }

    return specs
  }

  private async probe(javaPath: string, source: JavaRuntime['source']): Promise<JavaRuntime | null> {
    let fileStat
    try {
      fileStat = await stat(javaPath)
    } catch {
      return null
    }

    if (!fileStat.isFile()) return null

    const cacheKey = normalisePathKey(javaPath)
    const cached = this.probeCache.get(cacheKey)
    if (cached && cached.mtimeMs === fileStat.mtimeMs) {
      return { ...cached.runtime, source }
    }

    try {
      const output = await runJava(javaPath)
      const runtime = this.toRuntime(javaPath, source, `${output.stdout}\n${output.stderr}`)

      if (runtime) {
        this.probeCache.set(cacheKey, { mtimeMs: fileStat.mtimeMs, runtime })
      }

      return runtime
    } catch (error) {
      const failure = error as Error & { stdout?: string; stderr?: string }
      const runtime = this.toRuntime(
        javaPath,
        source,
        `${failure.stdout ?? ''}\n${failure.stderr ?? ''}`
      )

      if (runtime) {
        this.probeCache.set(cacheKey, { mtimeMs: fileStat.mtimeMs, runtime })
      }

      return runtime
    }
  }

  private toRuntime(
    javaPath: string,
    source: JavaRuntime['source'],
    output: string
  ): JavaRuntime | null {
    const probe: JavaProbe | null = parseJavaProbeOutput(output)
    if (!probe) return null

    return {
      path: javaPath,
      version: probe.version,
      major: probe.major,
      vendor: probe.vendor,
      arch: probe.arch,
      is64Bit: probe.is64Bit,
      source
    }
  }
}

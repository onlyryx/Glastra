import AdmZip from 'adm-zip'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  adoptiumUrl,
  archSlug,
  findProvisionedJava,
  isSafeArchivePath,
  platformSlug,
  provisionTemurin,
  type JavaProvisionProgress
} from '../../src/main/services/runtime/java-provisioner'

const temporaryRoots: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  )
})

async function createTemporaryRoot(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'glastra-java-provisioner-'))
  temporaryRoots.push(root)
  return root
}

function runtimeDirectoryName(major: number): string {
  return `temurin-${major}-${platformSlug(process.platform)}-${archSlug(process.arch)}`
}

function hostJavaRelativePath(): string {
  if (process.platform === 'darwin') return path.join('Contents', 'Home', 'bin', 'java')
  return process.platform === 'win32' ? path.join('bin', 'java.exe') : path.join('bin', 'java')
}

function archiveJavaPath(): string {
  if (process.platform === 'win32') return 'jdk-21-test-jre/bin/java.exe'
  if (process.platform === 'darwin') return 'jdk-21-test-jre/Contents/Home/bin/java'
  return 'jdk-21-test-jre/bin/java'
}

async function writeFileAt(filePath: string, contents = ''): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true })
  await writeFile(filePath, contents)
}

async function writeMarker(directory: string, marker: Record<string, unknown>): Promise<void> {
  await writeFileAt(path.join(directory, 'glastra-runtime.json'), JSON.stringify(marker))
}

function createRuntimeZip(javaContents: string): Buffer {
  const zip = new AdmZip()
  zip.addFile(archiveJavaPath(), Buffer.from(javaContents))
  zip.addFile('jdk-21-test-jre/lib/modules', Buffer.from('modules'))
  return zip.toBuffer()
}

interface FetchRequest {
  url: string
  init?: RequestInit
}

function createFetchMock(zip: Buffer, requests: FetchRequest[]): typeof fetch {
  return async (input, init) => {
    requests.push({ url: String(input), init })
    return new Response(new Uint8Array(zip), {
      status: 200,
      headers: { 'content-length': String(zip.byteLength) }
    })
  }
}

describe('platform and architecture mappings', () => {
  it('maps Node platforms to Adoptium OS slugs', () => {
    expect(platformSlug('win32')).toBe('windows')
    expect(platformSlug('darwin')).toBe('mac')
    expect(platformSlug('linux')).toBe('linux')
    expect(platformSlug('freebsd')).toBe('linux')
  })

  it('maps Node architectures to Adoptium architecture slugs', () => {
    expect(archSlug('x64')).toBe('x64')
    expect(archSlug('amd64')).toBe('x64')
    expect(archSlug('AMD64')).toBe('x64')
    expect(archSlug('arm64')).toBe('aarch64')
    expect(archSlug('aarch64')).toBe('aarch64')
    expect(archSlug('ia32')).toBe('x86')
    expect(archSlug('x86')).toBe('x86')
    expect(() => archSlug('sparc')).toThrow(TypeError)
  })

  it('builds the expected Adoptium download URLs', () => {
    expect(adoptiumUrl(21, 'win32', 'x64')).toBe(
      'https://api.adoptium.net/v3/binary/latest/21/ga/windows/x64/jre/hotspot/normal/eclipse'
    )
    expect(adoptiumUrl(17, 'darwin', 'arm64')).toBe(
      'https://api.adoptium.net/v3/binary/latest/17/ga/mac/aarch64/jre/hotspot/normal/eclipse'
    )
    expect(adoptiumUrl(8, 'linux', 'ia32')).toBe(
      'https://api.adoptium.net/v3/binary/latest/8/ga/linux/x86/jre/hotspot/normal/eclipse'
    )
  })
})

describe('isSafeArchivePath', () => {
  it('accepts ordinary archive paths', () => {
    const safeEntries = [
      'bin/java',
      'jdk-21-jre/bin/java.exe',
      'jdk-21-jre/Contents/Home/bin/java',
      'legal/java.base/LICENSE',
      './jdk-21-jre/bin/java'
    ]

    for (const entry of safeEntries) {
      expect(isSafeArchivePath(entry)).toBe(true)
    }
  })

  it('rejects traversal, absolute and drive-letter paths', () => {
    const unsafeEntries = [
      '',
      '../evil',
      '..\\evil',
      'jdk/../../evil',
      '..',
      '/etc/passwd',
      '\\\\server\\share\\evil',
      'C:\\Windows\\evil',
      'C:/Windows/evil',
      'C:evil',
      'bin/java\0'
    ]

    for (const entry of unsafeEntries) {
      expect(isSafeArchivePath(entry)).toBe(false)
    }
  })
})

describe('findProvisionedJava', () => {
  it('returns a marked runtime with an executable', async () => {
    const root = await createTemporaryRoot()
    const runtimeDir = path.join(root, runtimeDirectoryName(21))
    await writeFileAt(path.join(runtimeDir, hostJavaRelativePath()), 'fake java')
    await writeMarker(runtimeDir, {
      major: 21,
      vendor: 'Eclipse Temurin',
      source: 'https://example.test/temurin.zip',
      installedAt: '2026-01-01T00:00:00.000Z'
    })

    const found = await findProvisionedJava(root, 21)

    expect(found).not.toBeNull()
    expect(found?.path).toBe(path.join(runtimeDir, hostJavaRelativePath()))
    expect(found?.major).toBe(21)
    expect(found?.vendor).toBe('Eclipse Temurin')
    expect(found?.versionDir).toBe(runtimeDir)
  })

  it('falls back to a matching directory without a marker', async () => {
    const root = await createTemporaryRoot()
    const runtimeDir = path.join(root, 'temurin-17-linux-x64')
    await writeFileAt(path.join(runtimeDir, 'bin', 'java'), 'fake java')

    const found = await findProvisionedJava(root, 17)

    expect(found?.versionDir).toBe(runtimeDir)
  })

  it('ignores a marker for a different major', async () => {
    const root = await createTemporaryRoot()
    const runtimeDir = path.join(root, 'temurin-21-linux-x64')
    await writeFileAt(path.join(runtimeDir, 'bin', 'java'), 'fake java')
    await writeMarker(runtimeDir, {
      major: 17,
      vendor: 'Eclipse Temurin',
      source: 'https://example.test/old.zip',
      installedAt: '2026-01-01T00:00:00.000Z'
    })

    await expect(findProvisionedJava(root, 21)).resolves.toBeNull()
  })

  it('returns the newest runtime by installedAt', async () => {
    const root = await createTemporaryRoot()
    const older = path.join(root, 'temurin-21-linux-x64')
    const newer = path.join(root, 'temurin-21-windows-x64')

    await writeFileAt(path.join(older, 'bin', 'java'), 'old java')
    await writeMarker(older, {
      major: 21,
      vendor: 'Eclipse Temurin',
      source: 'https://example.test/old.zip',
      installedAt: '2024-01-01T00:00:00.000Z'
    })

    await writeFileAt(path.join(newer, 'bin', 'java.exe'), 'new java')
    await writeMarker(newer, {
      major: 21,
      vendor: 'Eclipse Temurin',
      source: 'https://example.test/new.zip',
      installedAt: '2026-01-01T00:00:00.000Z'
    })

    const found = await findProvisionedJava(root, 21)

    expect(found?.versionDir).toBe(newer)
  })

  it('returns null for a missing root or invalid major', async () => {
    const root = await createTemporaryRoot()
    const missingRoot = path.join(root, 'does-not-exist')

    await expect(findProvisionedJava(missingRoot, 21)).resolves.toBeNull()
    await expect(findProvisionedJava(root, 0)).resolves.toBeNull()
  })
})

describe('provisionTemurin', () => {
  it('validates requiredMajor', async () => {
    const root = await createTemporaryRoot()

    await expect(provisionTemurin({ runtimeRoot: root, requiredMajor: 0 })).rejects.toThrow(
      RangeError
    )
    await expect(provisionTemurin({ runtimeRoot: root, requiredMajor: 21.5 })).rejects.toThrow(
      RangeError
    )
  })

  it('honours an already-aborted signal without fetching', async () => {
    const root = await createTemporaryRoot()
    const controller = new AbortController()
    controller.abort()

    let fetchCalls = 0
    const fetchImpl: typeof fetch = async () => {
      fetchCalls += 1
      throw new Error('fetch should not be called')
    }

    await expect(
      provisionTemurin({
        runtimeRoot: root,
        requiredMajor: 21,
        fetchImpl,
        signal: controller.signal
      })
    ).rejects.toMatchObject({ name: 'AbortError' })

    expect(fetchCalls).toBe(0)
  })

  it('returns an existing valid runtime without fetching', async () => {
    const root = await createTemporaryRoot()
    const runtimeDir = path.join(root, runtimeDirectoryName(21))
    await writeFileAt(path.join(runtimeDir, hostJavaRelativePath()), 'cached java')
    await writeMarker(runtimeDir, {
      major: 21,
      vendor: 'Eclipse Temurin',
      source: 'https://example.test/cached.zip',
      installedAt: '2026-01-01T00:00:00.000Z'
    })

    let fetchCalls = 0
    const fetchImpl: typeof fetch = async () => {
      fetchCalls += 1
      throw new Error('fetch should not be called')
    }
    const progress: JavaProvisionProgress[] = []

    const runtime = await provisionTemurin({
      runtimeRoot: root,
      requiredMajor: 21,
      fetchImpl,
      onProgress: (event) => progress.push(event)
    })

    expect(fetchCalls).toBe(0)
    expect(runtime.path).toBe(path.join(runtimeDir, hostJavaRelativePath()))
    expect(progress.at(-1)).toMatchObject({ stage: 'complete', percent: 100 })
  })

  it('downloads, extracts, marks and cleans up a runtime', async () => {
    const root = await createTemporaryRoot()
    const zip = createRuntimeZip('downloaded java')
    const requests: FetchRequest[] = []
    const progress: JavaProvisionProgress[] = []

    const runtime = await provisionTemurin({
      runtimeRoot: root,
      requiredMajor: 21,
      fetchImpl: createFetchMock(zip, requests),
      onProgress: (event) => progress.push(event)
    })

    const expectedTarget = path.join(root, runtimeDirectoryName(21))
    const expectedUrl = adoptiumUrl(21, process.platform, process.arch)

    expect(runtime.versionDir).toBe(expectedTarget)
    expect(runtime.path).toBe(path.join(expectedTarget, hostJavaRelativePath()))
    expect(await readFile(runtime.path, 'utf8')).toBe('downloaded java')

    expect(requests).toHaveLength(1)
    expect(requests[0]?.url).toBe(expectedUrl)
    expect(requests[0]?.init?.redirect).toBe('follow')

    const marker = JSON.parse(
      await readFile(path.join(expectedTarget, 'glastra-runtime.json'), 'utf8')
    ) as Record<string, unknown>
    expect(marker.major).toBe(21)
    expect(marker.vendor).toBe('Eclipse Temurin')
    expect(marker.source).toBe(expectedUrl)
    expect(typeof marker.installedAt).toBe('string')
    expect(Number.isNaN(Date.parse(String(marker.installedAt)))).toBe(false)

    expect(progress.length).toBeGreaterThan(0)
    expect(progress[0]?.stage).toBe('download')
    expect(progress.some((event) => event.stage === 'extract')).toBe(true)
    expect(progress.at(-1)).toMatchObject({ stage: 'complete', percent: 100 })

    for (let index = 1; index < progress.length; index += 1) {
      expect(progress[index].percent).toBeGreaterThanOrEqual(progress[index - 1].percent)
    }

    const downloadPercents = progress
      .filter((event) => event.stage === 'download')
      .map((event) => event.percent)
    expect(Math.max(...downloadPercents)).toBeLessThanOrEqual(85)

    const rootEntries = await readdir(root)
    expect(rootEntries).toContain(path.basename(expectedTarget))
    expect(rootEntries.some((name) => name.endsWith('.zip') || name.endsWith('.part'))).toBe(false)
    expect(rootEntries.some((name) => name.startsWith('.extract-'))).toBe(false)
    expect(await findProvisionedJava(root, 21)).not.toBeNull()
  })

  it('replaces an existing runtime when force is set', async () => {
    const root = await createTemporaryRoot()
    let fetchCalls = 0

    const fetchImpl: typeof fetch = async () => {
      fetchCalls += 1
      const zip = createRuntimeZip(fetchCalls === 1 ? 'first install' : 'second install')
      return new Response(new Uint8Array(zip), {
        status: 200,
        headers: { 'content-length': String(zip.byteLength) }
      })
    }

    const first = await provisionTemurin({ runtimeRoot: root, requiredMajor: 21, fetchImpl })
    expect(await readFile(first.path, 'utf8')).toBe('first install')

    const second = await provisionTemurin({
      runtimeRoot: root,
      requiredMajor: 21,
      fetchImpl,
      force: true
    })

    expect(fetchCalls).toBe(2)
    expect(second.versionDir).toBe(first.versionDir)
    expect(await readFile(second.path, 'utf8')).toBe('second install')
  })

  it('rejects an archive entry that escapes the extraction directory', async () => {
    const root = await createTemporaryRoot()
    const escapedName = `escaped-${path.basename(root)}.txt`

    const zip = new AdmZip()
    zip.addFile('jdk-21-test-jre/bin/java.exe', Buffer.from('fake java'))
    const payload = zip.addFile('payload.txt', Buffer.from('evil'))
    payload.entryName = `../${escapedName}`

    const requests: FetchRequest[] = []
    const zipBuffer = zip.toBuffer()

    await expect(
      provisionTemurin({
        runtimeRoot: root,
        requiredMajor: 21,
        fetchImpl: createFetchMock(zipBuffer, requests)
      })
    ).rejects.toThrow(/unsafe path/i)

    expect(await findProvisionedJava(root, 21)).toBeNull()
    await expect(
      readFile(path.join(path.dirname(root), escapedName), 'utf8')
    ).rejects.toThrow()

    const rootEntries = await readdir(root)
    expect(rootEntries.some((name) => name.startsWith('.extract-'))).toBe(false)
    expect(rootEntries.some((name) => name.endsWith('.zip') || name.endsWith('.part'))).toBe(false)
  })

  it('retries transient download failures', async () => {
    const root = await createTemporaryRoot()
    const zip = createRuntimeZip('retried java')
    let fetchCalls = 0

    const fetchImpl: typeof fetch = async () => {
      fetchCalls += 1
      if (fetchCalls < 3) {
        throw new TypeError('transient network failure')
      }
      return new Response(new Uint8Array(zip), {
        status: 200,
        headers: { 'content-length': String(zip.byteLength) }
      })
    }

    const runtime = await provisionTemurin({ runtimeRoot: root, requiredMajor: 21, fetchImpl })

    expect(fetchCalls).toBe(3)
    expect(await readFile(runtime.path, 'utf8')).toBe('retried java')
  }, 10000)
})

import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { JavaRuntime } from '../../src/shared/models'
import { selectJavaRuntime } from '../../src/main/services/java/launch-runtime'

function runtime(name: string, major: number, source: JavaRuntime['source'], is64Bit = true): JavaRuntime {
  return {
    path: path.join(process.cwd(), 'fake-java', name, 'bin', 'java.exe'),
    version: `${major}.0.1`,
    major,
    vendor: 'Test',
    arch: is64Bit ? 'x64' : 'x86',
    is64Bit,
    source
  }
}

describe('selectJavaRuntime', () => {
  it('prefers a manually configured runtime over another lower-major candidate', () => {
    const configured = runtime('configured-27', 27, 'configured')
    const system = runtime('system-25', 25, 'system')
    const selected = selectJavaRuntime([system, configured], 25)
    expect(selected.runtime?.path).toBe(configured.path)
    expect(selected.preferredAccepted).toBe(true)
  })

  it('uses the per-instance runtime when it is suitable, even over the global setting', () => {
    const configured = runtime('configured-27', 27, 'configured')
    const instance = runtime('instance-25', 25, 'system')
    const selected = selectJavaRuntime([configured, instance], 25, instance.path)
    expect(selected.runtime?.path).toBe(instance.path)
    expect(selected.preferredAccepted).toBe(true)
  })

  it('rejects an unavailable or too-old instance runtime and falls back to configured Java', () => {
    const configured = runtime('configured-27', 27, 'configured')
    const old = runtime('instance-21', 21, 'system')
    const tooOld = selectJavaRuntime([configured, old], 25, old.path)
    expect(tooOld.preferredAccepted).toBe(false)
    expect(tooOld.runtime?.path).toBe(configured.path)

    const missing = selectJavaRuntime([configured], 25, path.join(process.cwd(), 'gone', 'java.exe'))
    expect(missing.preferredAccepted).toBe(false)
    expect(missing.runtime?.path).toBe(configured.path)
  })

  it('falls back to the lowest suitable 64-bit major without a preference', () => {
    const java27 = runtime('java-27', 27, 'system')
    const java25 = runtime('java-25', 25, 'system')
    const java21 = runtime('java-21', 21, 'system')
    const java25x86 = runtime('java-25-x86', 25, 'system', false)
    const selected = selectJavaRuntime([java27, java25x86, java21, java25], 25)
    expect(selected.runtime?.path).toBe(java25.path)
    expect(selectJavaRuntime([java25x86, java21], 25).runtime).toBeNull()
    expect(selectJavaRuntime([java25], 26, java25.path).preferredAccepted).toBe(false)
  })
})

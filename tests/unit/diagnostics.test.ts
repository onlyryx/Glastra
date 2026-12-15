import { describe, expect, it } from 'vitest'
import { diagnoseLog } from '../../src/main/services/diagnostics'

describe('diagnoseLog', () => {
  it('detects a too-old Java runtime', () => {
    const diagnosis = diagnoseLog([
      '[main/ERROR]: java.lang.UnsupportedClassVersionError: net/minecraft/client/main/Main has been compiled by a more recent version of the Java Runtime (class file version 69.0)'
    ])
    expect(diagnosis?.code).toBe('java-version')
    expect(diagnosis?.detail).toBe('69.0')
  })

  it('detects out of memory and suggests more heap', () => {
    const diagnosis = diagnoseLog([
      '[Render thread/ERROR]: java.lang.OutOfMemoryError: Java heap space'
    ])
    expect(diagnosis?.code).toBe('out-of-memory')
    expect(diagnosis?.hint).toContain('内存')
  })

  it('detects missing dependencies and extracts the mod id', () => {
    const diagnosis = diagnoseLog([
      'Missing or unsupported mandatory dependencies:',
      "\tMod 'sodium' at version '0.6.0' requires 'indium' which is missing"
    ])
    expect(diagnosis?.code).toBe('missing-dependency')
    expect(diagnosis?.detail).toBe('sodium')
  })

  it('prefers the most specific late line', () => {
    const diagnosis = diagnoseLog([
      '[main/INFO]: Loading 148 mods',
      'java.lang.OutOfMemoryError: Java heap space',
      'Mixin apply failed: mixin from mod examplemod'
    ])
    expect(diagnosis?.code).toBe('mixin-failure')
  })

  it('returns null for healthy logs', () => {
    expect(
      diagnoseLog([
        '[main/INFO]: Loading Minecraft 26.3 with Fabric Loader 0.20.1',
        '[Render thread/INFO]: Setting user: TestPlayer'
      ])
    ).toBeNull()
  })
})
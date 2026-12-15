import { describe, expect, it } from 'vitest'
import {
  bmclapiClientJar,
  bmclapiVersionJson,
  createMirroredFetch,
  downloadCandidates,
  mirrorUrl
} from '../../src/main/services/mirror'

describe('mirrorUrl', () => {
  it('rewrites only verified hosts and leaves everything else untouched', () => {
    expect(mirrorUrl('https://libraries.minecraft.net/at/yawk/lz4/lz4-java/1.10.1/x.jar')).toBe(
      'https://bmclapi2.bangbang93.com/libraries/at/yawk/lz4/lz4-java/1.10.1/x.jar'
    )
    expect(mirrorUrl('https://resources.download.minecraft.net/ab/abcdef')).toBe(
      'https://bmclapi2.bangbang93.com/assets/ab/abcdef'
    )
    expect(mirrorUrl('https://maven.minecraftforge.net/net/minecraftforge/forge/x.jar')).toBe(
      'https://bmclapi2.bangbang93.com/maven/net/minecraftforge/forge/x.jar'
    )
    expect(mirrorUrl('https://meta.fabricmc.net/v2/versions/loader/26.3')).toBe(
      'https://bmclapi2.bangbang93.com/fabric-meta/v2/versions/loader/26.3'
    )

    // Hosts without a verified mirror layout must stay on the official URL.
    expect(mirrorUrl('https://piston-data.mojang.com/v1/objects/ab/client.jar')).toBeNull()
    expect(mirrorUrl('https://maven.fabricmc.net/net/fabricmc/intermediary/x.jar')).toBeNull()
    expect(mirrorUrl('https://cdn.modrinth.com/data/ab/x.jar')).toBeNull()
  })

  it('builds semantic BMCLAPI endpoints for Minecraft metadata', () => {
    expect(bmclapiVersionJson('26.3')).toBe('https://bmclapi2.bangbang93.com/version/26.3/json')
    expect(bmclapiClientJar('26.3')).toBe('https://bmclapi2.bangbang93.com/version/26.3/client')
  })
})

describe('downloadCandidates', () => {
  it('orders candidates by preference and deduplicates identical URLs', () => {
    const official = 'https://libraries.minecraft.net/a/b.jar'
    expect(downloadCandidates(official, null, 'auto')).toEqual([
      official,
      'https://bmclapi2.bangbang93.com/libraries/a/b.jar'
    ])
    expect(downloadCandidates(official, null, 'mirror')).toEqual([
      'https://bmclapi2.bangbang93.com/libraries/a/b.jar',
      official
    ])
    expect(downloadCandidates(official, null, 'official')).toEqual([official])

    const noMirror = 'https://cdn.modrinth.com/data/a/b.jar'
    expect(downloadCandidates(noMirror, null, 'mirror')).toEqual([noMirror])
    expect(downloadCandidates(noMirror, noMirror, 'auto')).toEqual([noMirror])
  })
})

describe('createMirroredFetch', () => {
  it('falls back to the mirror when the official host fails in auto mode', async () => {
    const calls: string[] = []
    const base = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input.toString()
      calls.push(url)
      if (url.startsWith('https://libraries.minecraft.net')) throw new Error('network down')
      return new Response('mirror-bytes', { status: 200 })
    }) as typeof fetch

    const wrapped = createMirroredFetch(base, () => 'auto')
    const response = await wrapped('https://libraries.minecraft.net/a/b.jar')
    expect(await response.text()).toBe('mirror-bytes')
    expect(calls).toEqual([
      'https://libraries.minecraft.net/a/b.jar',
      'https://bmclapi2.bangbang93.com/libraries/a/b.jar'
    ])
  })

  it('prefers the mirror in mirror mode but falls back on 404', async () => {
    const calls: string[] = []
    const base = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input.toString()
      calls.push(url)
      if (url.startsWith('https://bmclapi2.bangbang93.com')) {
        return new Response('missing', { status: 404 })
      }
      return new Response('official-bytes', { status: 200 })
    }) as typeof fetch

    const wrapped = createMirroredFetch(base, () => 'mirror')
    const response = await wrapped('https://meta.fabricmc.net/v2/versions/loader')
    expect(await response.text()).toBe('official-bytes')
    expect(calls).toEqual([
      'https://bmclapi2.bangbang93.com/fabric-meta/v2/versions/loader',
      'https://meta.fabricmc.net/v2/versions/loader'
    ])
  })

  it('never rewrites POST requests or official mode', async () => {
    const calls: Array<{ url: string; method: string }> = []
    const base = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString()
      calls.push({ url, method: init?.method ?? 'GET' })
      return new Response('ok', { status: 200 })
    }) as typeof fetch

    const wrapped = createMirroredFetch(base, () => 'mirror')
    await wrapped('https://maven.minecraftforge.net/x', { method: 'POST' })
    expect(calls).toEqual([{ url: 'https://maven.minecraftforge.net/x', method: 'POST' }])

    const officialOnly = createMirroredFetch(base, () => 'official')
    calls.length = 0
    await officialOnly('https://libraries.minecraft.net/a/b.jar')
    expect(calls).toEqual([{ url: 'https://libraries.minecraft.net/a/b.jar', method: 'GET' }])
  })
})
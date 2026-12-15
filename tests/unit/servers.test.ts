import { describe, expect, it } from 'vitest'
import { parseServerAddress } from '../../src/main/services/servers'

describe('server addresses', () => {
  it('parses default, explicit and IPv6 addresses', () => {
    expect(parseServerAddress('play.example.com')).toEqual({
      host: 'play.example.com',
      port: 25565
    })
    expect(parseServerAddress('play.example.com:25566')).toEqual({
      host: 'play.example.com',
      port: 25566
    })
    expect(parseServerAddress('[::1]:25567')).toEqual({ host: '::1', port: 25567 })
  })

  it('rejects malformed addresses and ports', () => {
    expect(() => parseServerAddress('')).toThrow()
    expect(() => parseServerAddress('bad address')).toThrow()
    expect(() => parseServerAddress('example.com:0')).toThrow()
    expect(() => parseServerAddress('example.com:99999')).toThrow()
    expect(() => parseServerAddress('https://example.com')).toThrow()
  })
})

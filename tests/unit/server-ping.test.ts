import net from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { pingServer } from '../../src/main/services/server-ping'

function varInt(value: number): Buffer {
  let current = value >>> 0
  const bytes: number[] = []
  do {
    let byte = current & 0x7f
    current >>>= 7
    if (current !== 0) byte |= 0x80
    bytes.push(byte)
  } while (current !== 0)
  return Buffer.from(bytes)
}

function statusResponse(payload: object): Buffer {
  const json = Buffer.from(JSON.stringify(payload), 'utf8')
  const body = Buffer.concat([varInt(0), varInt(json.length), json])
  return Buffer.concat([varInt(body.length), body])
}

const servers: net.Server[] = []

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => resolve())
        })
    )
  )
})

describe('server ping', () => {
  it('parses a Minecraft status response', async () => {
    const server = net.createServer((socket) => {
      socket.once('data', () => {
        socket.write(
          statusResponse({
            version: { name: '26.3', protocol: 774 },
            players: {
              online: 12,
              max: 100,
              sample: [
                { name: 'Sakura', id: '069a79f444e94726a5befca90e38aaf5' },
                { name: 'Steve', id: 'not-a-uuid' }
              ]
            },
            description: { text: '§aSakura ', extra: [{ text: 'Server' }] },
            favicon: 'data:image/png;base64,abc'
          })
        )
        socket.end()
      })
    })
    servers.push(server)

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('no port')

    const status = await pingServer('127.0.0.1', address.port, 2000)
    expect(status.online).toBe(true)
    expect(status.version).toBe('26.3')
    expect(status.protocol).toBe(774)
    expect(status.playersOnline).toBe(12)
    expect(status.playersMax).toBe(100)
    expect(status.motd).toBe('Sakura Server')
    expect(status.favicon).toContain('data:image/png')
    expect(status.latencyMs).toBeGreaterThan(0)
    expect(status.pingedAt).toBeGreaterThan(0)
    expect(status.playersSample).toEqual([
      { name: 'Sakura', id: '069a79f444e94726a5befca90e38aaf5' },
      { name: 'Steve', id: null }
    ])
  })

  it('reports a refused connection as offline', async () => {
    const server = net.createServer()
    servers.push(server)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('no port')
    const port = address.port
    await new Promise<void>((resolve) => server.close(() => resolve()))

    const status = await pingServer('127.0.0.1', port, 1000)
    expect(status.online).toBe(false)
    expect(status.error).toBeTruthy()
  })
})

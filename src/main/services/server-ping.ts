import net from 'node:net'
import type { ServerStatus } from '@shared/models'

const DEFAULT_TIMEOUT_MS = 4000
const MAX_PACKET_BYTES = 1024 * 1024

function encodeVarInt(value: number): Buffer {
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

function encodeString(value: string): Buffer {
  const body = Buffer.from(value, 'utf8')
  return Buffer.concat([encodeVarInt(body.length), body])
}

function handshakePacket(host: string, port: number): Buffer {
  const payload = Buffer.concat([
    encodeVarInt(0),
    encodeVarInt(-1),
    encodeString(host),
    Buffer.from([(port >> 8) & 0xff, port & 0xff]),
    encodeVarInt(1)
  ])
  return Buffer.concat([encodeVarInt(payload.length), payload])
}

function statusRequestPacket(): Buffer {
  return Buffer.from([1, 0])
}

function readVarInt(buffer: Buffer, offset: number): { value: number; bytes: number } | null {
  let value = 0
  let shift = 0
  let cursor = offset

  while (cursor < buffer.length && shift < 35) {
    const byte = buffer[cursor]!
    value |= (byte & 0x7f) << shift
    cursor += 1
    if ((byte & 0x80) === 0) return { value, bytes: cursor - offset }
    shift += 7
  }

  return null
}

function flattenMotd(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(flattenMotd).join('')
  if (!value || typeof value !== 'object') return ''

  const record = value as { text?: unknown; extra?: unknown; translate?: unknown }
  const text =
    typeof record.text === 'string'
      ? record.text
      : typeof record.translate === 'string'
        ? record.translate
        : ''
  return `${text}${flattenMotd(record.extra)}`
}

function parseStatusPacket(buffer: Buffer): unknown {
  const packetLength = readVarInt(buffer, 0)
  if (!packetLength) throw new Error('Incomplete status packet')
  if (packetLength.value <= 0 || packetLength.value > MAX_PACKET_BYTES) {
    throw new Error('Invalid status packet')
  }

  const packetStart = packetLength.bytes
  const packetEnd = packetStart + packetLength.value
  if (buffer.length < packetEnd) throw new Error('Incomplete status packet')

  const packetId = readVarInt(buffer, packetStart)
  if (!packetId) throw new Error('Incomplete status packet')
  if (packetId.value !== 0) throw new Error('Unexpected status packet')

  const stringLength = readVarInt(buffer, packetStart + packetId.bytes)
  if (!stringLength) throw new Error('Incomplete status packet')

  const jsonStart = packetStart + packetId.bytes + stringLength.bytes
  const jsonEnd = jsonStart + stringLength.value
  if (stringLength.value < 0 || jsonEnd > packetEnd) throw new Error('Invalid status string')

  return JSON.parse(buffer.subarray(jsonStart, jsonEnd).toString('utf8')) as unknown
}

function statusFromResponse(value: unknown, latencyMs: number): ServerStatus {
  const record =
    value && typeof value === 'object'
      ? (value as {
          version?: { name?: unknown; protocol?: unknown }
          players?: { online?: unknown; max?: unknown; sample?: unknown }
          description?: unknown
          favicon?: unknown
        })
      : {}

  const motd = flattenMotd(record.description)
    .replace(/§[0-9a-fk-or]/gi, '')
    .trim()

  const sample = Array.isArray(record.players?.sample)
    ? record.players.sample
        .filter(
          (entry): entry is { name: string; id?: unknown } =>
            Boolean(entry) &&
            typeof entry === 'object' &&
            typeof (entry as { name?: unknown }).name === 'string'
        )
        .slice(0, 30)
        .map((entry) => ({
          name: entry.name,
          id: typeof entry.id === 'string' && /^[0-9a-f-]{32,36}$/i.test(entry.id) ? entry.id : null
        }))
    : []

  return {
    online: true,
    latencyMs,
    version: typeof record.version?.name === 'string' ? record.version.name : null,
    protocol:
      typeof record.version?.protocol === 'number' ? record.version.protocol : null,
    playersOnline:
      typeof record.players?.online === 'number' ? record.players.online : null,
    playersMax: typeof record.players?.max === 'number' ? record.players.max : null,
    playersSample: sample,
    motd: motd || null,
    favicon:
      typeof record.favicon === 'string' && record.favicon.startsWith('data:image/')
        ? record.favicon
        : null,
    pingedAt: Date.now(),
    error: null
  }
}

function offline(error: string): ServerStatus {
  return {
    online: false,
    latencyMs: null,
    version: null,
    protocol: null,
    playersOnline: null,
    playersMax: null,
    playersSample: [],
    motd: null,
    favicon: null,
    pingedAt: Date.now(),
    error
  }
}

export function pingServer(
  host: string,
  port: number,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<ServerStatus> {
  return new Promise((resolve) => {
    const startedAt = performance.now()
    let settled = false
    let buffer = Buffer.alloc(0)
    const socket = net.createConnection({ host, port })

    const finish = (status: ServerStatus): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      socket.destroy()
      resolve(status)
    }

    const timer = setTimeout(() => {
      finish(offline('Timed out'))
    }, timeoutMs)

    socket.once('connect', () => {
      socket.setNoDelay(true)
      socket.write(Buffer.concat([handshakePacket(host, port), statusRequestPacket()]))
    })

    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)])
      if (buffer.length > MAX_PACKET_BYTES) {
        finish(offline('Response too large'))
        return
      }

      try {
        const parsed = parseStatusPacket(buffer)
        finish(statusFromResponse(parsed, Math.max(1, Math.round(performance.now() - startedAt))))
      } catch (error) {
        if (error instanceof Error && error.message === 'Incomplete status packet') return
        finish(offline('Invalid server response'))
      }
    })

    socket.once('error', (error: NodeJS.ErrnoException) => {
      const message =
        error.code === 'ECONNREFUSED'
          ? 'Connection refused'
          : error.code === 'ENOTFOUND'
            ? 'Host not found'
            : error.code === 'ETIMEDOUT'
              ? 'Timed out'
              : 'Connection failed'
      finish(offline(message))
    })

    socket.once('close', () => {
      if (!settled) finish(offline('Connection closed'))
    })
  })
}

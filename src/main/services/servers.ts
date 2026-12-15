import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdir, rename as renameFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import type { SaveServerInput, ServerEntry, ServerState } from '@shared/models'
import { AppError } from '../errors'

const serverSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(32),
  host: z.string().min(1).max(253),
  port: z.number().int().min(1).max(65535),
  createdAt: z.number(),
  lastPlayedAt: z.number().nullable()
})

const serverFileSchema = z.object({
  schemaVersion: z.literal(1),
  servers: z.array(serverSchema).max(100)
})

type ServerFile = z.infer<typeof serverFileSchema>

export function parseServerAddress(input: string): { host: string; port: number } {
  const address = input.trim()
  if (!address || address.length > 255 || /\s/.test(address)) {
    throw new AppError('VALIDATION', 'Enter a server address like play.example.com:25565.')
  }

  let host: string
  let port = 25565

  const bracketed = /^\[([^\]]+)\](?::(\d{1,5}))?$/.exec(address)
  if (bracketed) {
    host = bracketed[1]!
    if (bracketed[2]) port = Number(bracketed[2])
  } else {
    const withPort = /^([^:]+):(\d{1,5})$/.exec(address)
    if (withPort) {
      host = withPort[1]!
      port = Number(withPort[2])
    } else {
      host = address
    }
  }

  if (
    !host ||
    host.length > 253 ||
    !/^[A-Za-z0-9._:-]+$/.test(host) ||
    host.startsWith('.') ||
    host.endsWith('.')
  ) {
    throw new AppError('VALIDATION', 'That server address is not valid.')
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new AppError('VALIDATION', 'Server port must be between 1 and 65535.')
  }

  return { host, port }
}

export function formatServerAddress(server: Pick<ServerEntry, 'host' | 'port'>): string {
  return server.port === 25565 ? server.host : `${server.host}:${server.port}`
}

export class ServerService {
  private data: ServerFile

  constructor(private readonly filePath: string) {
    this.data = this.load()
  }

  getState(): ServerState {
    return { servers: this.data.servers.map((server) => ({ ...server })) }
  }

  get(id: string): ServerEntry {
    const server = this.data.servers.find((candidate) => candidate.id === id)
    if (!server) throw new AppError('NOT_FOUND', 'That server no longer exists.')
    return { ...server }
  }

  async save(input: SaveServerInput): Promise<ServerState> {
    const name = input.name.trim()
    if (!name || name.length > 32) {
      throw new AppError('VALIDATION', 'Server name must be 1–32 characters.')
    }
    const { host, port } = parseServerAddress(input.address)

    if (input.id) {
      const index = this.data.servers.findIndex((server) => server.id === input.id)
      if (index === -1) throw new AppError('NOT_FOUND', 'That server no longer exists.')
      this.data.servers[index] = {
        ...this.data.servers[index]!,
        name,
        host,
        port
      }
    } else {
      if (this.data.servers.length >= 100) {
        throw new AppError('VALIDATION', 'Glastra supports up to 100 servers.')
      }
      this.data.servers.push({
        id: randomUUID(),
        name,
        host,
        port,
        createdAt: Date.now(),
        lastPlayedAt: null
      })
    }

    await this.persist()
    return this.getState()
  }

  async remove(id: string): Promise<ServerState> {
    const index = this.data.servers.findIndex((server) => server.id === id)
    if (index === -1) throw new AppError('NOT_FOUND', 'That server no longer exists.')
    this.data.servers.splice(index, 1)
    await this.persist()
    return this.getState()
  }

  async touch(id: string): Promise<void> {
    const index = this.data.servers.findIndex((server) => server.id === id)
    if (index === -1) return
    this.data.servers[index] = { ...this.data.servers[index]!, lastPlayedAt: Date.now() }
    await this.persist()
  }

  private load(): ServerFile {
    try {
      const raw: unknown = JSON.parse(readFileSync(this.filePath, 'utf8'))
      const parsed = serverFileSchema.safeParse(raw)
      if (parsed.success) return parsed.data
    } catch {
      // Missing or corrupt stores start empty.
    }
    return { schemaVersion: 1, servers: [] }
  }

  private async persist(): Promise<void> {
    await mkdir(path.dirname(this.filePath), { recursive: true })
    const temporary = `${this.filePath}.tmp`
    await writeFile(temporary, `${JSON.stringify(this.data, null, 2)}\n`, 'utf8')
    await renameFile(temporary, this.filePath)
  }
}

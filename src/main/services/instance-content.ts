import {
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync
} from 'node:fs'
import { readdir, rename, stat, unlink } from 'node:fs/promises'
import path from 'node:path'
import AdmZip from 'adm-zip'
import type {
  InstanceContent,
  InstanceContentFolder,
  InstanceMod,
  InstancePack
} from '@shared/models'
import { AppError } from '../errors'
import type { InstanceService } from './instances'

const MOD_PATTERN = /\.jar(\.disabled)?$/i
const PACK_PATTERN = /\.zip$/i

function cleanName(fileName: string): string {
  return fileName.replace(/\.disabled$/i, '').replace(/\.jar$/i, '').replace(/\.zip$/i, '')
}

function flattenText(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    const text = value.map(flattenText).filter(Boolean).join('')
    return text || null
  }
  if (!value || typeof value !== 'object') return null
  const record = value as { text?: unknown; extra?: unknown }
  const text = typeof record.text === 'string' ? record.text : ''
  const extra = flattenText(record.extra) ?? ''
  return `${text}${extra}` || null
}

function metadataAuthors(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (!Array.isArray(value)) return []
  return value
    .map((entry) =>
      typeof entry === 'string'
        ? entry
        : entry && typeof entry === 'object' && typeof (entry as { name?: unknown }).name === 'string'
          ? (entry as { name: string }).name
          : null
    )
    .filter((entry): entry is string => Boolean(entry))
}

function parseTomlScalar(raw: string): string | null {
  const text = raw.trimStart()
  for (const delimiter of ["'''", '"""']) {
    if (!text.startsWith(delimiter)) continue
    const end = text.indexOf(delimiter, delimiter.length)
    if (end === -1) return null
    return text.slice(delimiter.length, end).replace(/^\r?\n/, '').trim() || null
  }
  if (text.startsWith('"')) {
    let escaped = false
    for (let index = 1; index < text.length; index += 1) {
      const char = text[index]
      if (escaped) {
        escaped = false
      } else if (char === '\\') {
        escaped = true
      } else if (char === '"') {
        const literal = text.slice(0, index + 1)
        try {
          return JSON.parse(literal) as string
        } catch {
          return literal.slice(1, -1).replace(/\\"/g, '"').replace(/\\n/g, '\n')
        }
      }
    }
    return null
  }
  if (text.startsWith("'")) {
    const end = text.indexOf("'", 1)
    return end === -1 ? null : text.slice(1, end)
  }
  const lineEnd = text.search(/\r?\n/)
  const line = lineEnd === -1 ? text : text.slice(0, lineEnd)
  const value = line.replace(/\s+#.*$/, '').trim()
  return value || null
}

/**
 * Minimal reader for the first `[[mods]]` block in Forge / NeoForge
 * `mods.toml` descriptors. We only need display metadata, not dependency data.
 */
function parseTomlModMetadata(text: string): {
  id: string | null
  name: string | null
  version: string | null
  description: string | null
  authors: string[]
} | null {
  const marker = /^\s*\[\[mods\]\]\s*(?:#.*)?$/m.exec(text)
  if (!marker) return null
  const after = text.slice(marker.index + marker[0].length)
  const next = /^\s*\[\[/m.exec(after)
  const block = next ? after.slice(0, next.index) : after
  const field = (key: string): string | null => {
    const match = new RegExp(`^[ \\t]*${key}[ \\t]*=[ \\t]*`, 'm').exec(block)
    if (!match) return null
    return parseTomlScalar(block.slice(match.index + match[0].length))
  }
  const id = field('modId')
  const version = field('version')
  const authorLine = /^[ \t]*authors[ \t]*=[ \t]*(.+)$/m.exec(block)?.[1]?.trim() ?? ''
  const authors = authorLine.startsWith('[')
    ? [...authorLine.matchAll(/"((?:\\.|[^"])*)"|'([^']*)'/g)]
        .map((entry) => (entry[1] ?? entry[2] ?? '').replace(/\\"/g, '"'))
        .filter(Boolean)
    : (parseTomlScalar(authorLine) ?? '')
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean)
  return {
    id,
    name: field('displayName') ?? id,
    version: version && !/^\$\{[^}]+\}$/.test(version) ? version : null,
    description: field('description'),
    authors
  }
}

export class InstanceContentService {
  constructor(private readonly instances: InstanceService) {}

  async getContent(id: string): Promise<InstanceContent> {
    const directory = this.instances.getDirectory(id)
    const resourcePacks = await this.scanPacks(path.join(directory, 'resourcepacks'))
    const shaderPacks = await this.scanPacks(path.join(directory, 'shaderpacks'))
    const selectedResourcePacks = new Set(
      this.readResourcePacks(directory)
        .map((entry) => entry.replace(/^file\//, ''))
        .filter((entry) => entry !== 'vanilla')
    )
    const selectedShader = this.readShaderPack(directory)

    return {
      mods: await this.scanMods(path.join(directory, 'mods')),
      resourcePacks: resourcePacks.map((pack) => ({
        ...pack,
        enabled: selectedResourcePacks.has(pack.fileName)
      })),
      shaderPacks: shaderPacks.map((pack) => ({
        ...pack,
        enabled: pack.fileName === selectedShader
      }))
    }
  }

  async setModEnabled(id: string, fileName: string, enabled: boolean): Promise<InstanceContent> {
    const file = this.modPath(id, fileName)
    if (enabled) {
      if (fileName.toLowerCase().endsWith('.jar.disabled')) {
        const target = file.slice(0, -'.disabled'.length)
        if (await this.exists(target)) {
          throw new AppError('FS', 'A mod with that file name is already enabled.')
        }
        await rename(file, target)
      } else if (!fileName.toLowerCase().endsWith('.jar')) {
        throw new AppError('VALIDATION', 'Only .jar mods can be enabled.')
      }
    } else if (!fileName.toLowerCase().endsWith('.jar.disabled')) {
      const target = `${file}.disabled`
      if (await this.exists(target)) {
        throw new AppError('FS', 'A mod with that file name is already disabled.')
      }
      await rename(file, target)
    }

    return this.getContent(id)
  }

  async deleteMod(id: string, fileName: string): Promise<InstanceContent> {
    const file = this.modPath(id, fileName)
    if (!(await this.exists(file))) throw new AppError('NOT_FOUND', 'That mod file no longer exists.')
    await unlink(file)
    return this.getContent(id)
  }

  async setResourcePackEnabled(
    id: string,
    fileName: string,
    enabled: boolean
  ): Promise<InstanceContent> {
    this.assertContentName(fileName)
    const directory = this.instances.getDirectory(id)
    const packPath = path.join(directory, 'resourcepacks', fileName)
    if (!(await this.exists(packPath))) {
      throw new AppError('NOT_FOUND', 'That resource pack no longer exists.')
    }

    const list = this.readResourcePacks(directory)
    const entry = `file/${fileName}`
    const filtered = list.filter((value) => value !== entry && value !== fileName)
    if (enabled) filtered.push(entry)
    this.writeOptionsLine(directory, 'resourcePacks', JSON.stringify(filtered))
    return this.getContent(id)
  }

  async setShaderPack(id: string, fileName: string | null): Promise<InstanceContent> {
    const directory = this.instances.getDirectory(id)
    if (fileName !== null) {
      this.assertContentName(fileName)
      const target = path.join(directory, 'shaderpacks', fileName)
      if (!(await this.exists(target))) {
        throw new AppError('NOT_FOUND', 'That shader pack no longer exists.')
      }
    }

    const configDir = path.join(directory, 'config')
    const file = path.join(configDir, 'iris.properties')
    const lines = this.readLines(file)
    const value = fileName ?? 'OFF'
    const index = lines.findIndex((line) => line.startsWith('shaderPack='))
    if (index >= 0) {
      lines[index] = `shaderPack=${value}`
    } else {
      lines.push(`shaderPack=${value}`)
    }
    this.writeLines(file, lines)
    return this.getContent(id)
  }

  folderPath(id: string, folder: InstanceContentFolder): string {
    return path.join(this.instances.getDirectory(id), folder)
  }

  private modPath(id: string, fileName: string): string {
    if (path.basename(fileName) !== fileName || !MOD_PATTERN.test(fileName)) {
      throw new AppError('VALIDATION', 'Invalid mod file name.')
    }
    return path.join(this.instances.getDirectory(id), 'mods', fileName)
  }

  private readResourcePacks(directory: string): string[] {
    const line = this.readLines(path.join(directory, 'options.txt')).find((value) =>
      value.startsWith('resourcePacks:')
    )
    if (!line) return []
    try {
      const parsed: unknown = JSON.parse(line.slice('resourcePacks:'.length))
      if (!Array.isArray(parsed)) return []
      return parsed.filter((entry): entry is string => typeof entry === 'string')
    } catch {
      return []
    }
  }

  private readShaderPack(directory: string): string | null {
    const line = this.readLines(path.join(directory, 'config', 'iris.properties')).find((value) =>
      value.startsWith('shaderPack=')
    )
    if (!line) return null
    const value = line.slice('shaderPack='.length).trim()
    return value && value !== 'OFF' ? value : null
  }

  private readLines(file: string): string[] {
    try {
      return readFileSync(file, 'utf8').split(/\r?\n/)
    } catch {
      return []
    }
  }

  private writeLines(file: string, lines: string[]): void {
    mkdirSync(path.dirname(file), { recursive: true })
    const temporary = `${file}.tmp`
    writeFileSync(temporary, `${lines.filter((line) => line.length > 0).join('\n')}\n`, 'utf8')
    renameSync(temporary, file)
  }

  private writeOptionsLine(directory: string, key: string, value: string): void {
    const file = path.join(directory, 'options.txt')
    const lines = this.readLines(file)
    const index = lines.findIndex((line) => line.startsWith(`${key}:`))
    if (index >= 0) {
      lines[index] = `${key}:${value}`
    } else {
      lines.push(`${key}:${value}`)
    }
    this.writeLines(file, lines)
  }

  private assertContentName(fileName: string): void {
    if (
      path.basename(fileName) !== fileName ||
      fileName.length === 0 ||
      fileName.length > 255 ||
      fileName === '.' ||
      fileName === '..'
    ) {
      throw new AppError('VALIDATION', 'Invalid content file name.')
    }
  }

  private async scanMods(directory: string): Promise<InstanceMod[]> {
    const entries = await readdir(directory, { withFileTypes: true }).catch(() => [])
    const mods: InstanceMod[] = []

    for (const entry of entries) {
      if (!entry.isFile() || !MOD_PATTERN.test(entry.name)) continue
      const file = path.join(directory, entry.name)
      const info = await stat(file).catch(() => null)
      if (!info) continue

      const enabled = !entry.name.toLowerCase().endsWith('.disabled')
      const metadata = this.readModMetadata(file)
      mods.push({
        fileName: entry.name,
        name:
          metadata?.name ??
          cleanName(entry.name),
        version: metadata?.version ?? null,
        id: metadata?.id ?? null,
        description: metadata?.description ?? null,
        authors: metadata?.authors ?? [],
        enabled,
        size: info.size
      })
    }

    return mods.sort((a, b) => Number(b.enabled) - Number(a.enabled) || a.name.localeCompare(b.name))
  }

  private readModMetadata(file: string): {
    id: string | null
    name: string | null
    version: string | null
    description: string | null
    authors: string[]
  } | null {
    try {
      const zip = new AdmZip(file)
      const fabricEntry = zip.getEntry('fabric.mod.json')
      if (fabricEntry) {
        const raw = JSON.parse(fabricEntry.getData().toString('utf8')) as Record<string, unknown>
        return {
          id: typeof raw.id === 'string' ? raw.id : null,
          name: typeof raw.name === 'string' ? raw.name : null,
          version: typeof raw.version === 'string' ? raw.version : null,
          description: flattenText(raw.description),
          authors: metadataAuthors(raw.authors)
        }
      }
      const tomlEntry =
        zip.getEntry('META-INF/neoforge.mods.toml') ?? zip.getEntry('META-INF/mods.toml')
      if (!tomlEntry) return null
      return parseTomlModMetadata(tomlEntry.getData().toString('utf8'))
    } catch {
      return null
    }
  }

  private async scanPacks(directory: string): Promise<InstancePack[]> {
    const entries = await readdir(directory, { withFileTypes: true }).catch(() => [])
    const packs: InstancePack[] = []

    for (const entry of entries) {
      if (entry.isFile() && PACK_PATTERN.test(entry.name)) {
        const file = path.join(directory, entry.name)
        const info = await stat(file).catch(() => null)
        if (!info) continue
        const meta = this.readPackMeta(file, true)
        packs.push({
          fileName: entry.name,
          name: cleanName(entry.name),
          format: meta?.format ?? null,
          description: meta?.description ?? null,
          size: info.size,
          enabled: false
        })
      } else if (entry.isDirectory()) {
        const dir = path.join(directory, entry.name)
        const meta = await this.readPackMeta(dir, false)
        if (!meta && !(await this.exists(path.join(dir, 'shaders')))) continue
        packs.push({
          fileName: entry.name,
          name: cleanName(entry.name),
          format: meta?.format ?? null,
          description: meta?.description ?? null,
          size: 0,
          enabled: false
        })
      }
    }

    return packs.sort((a, b) => a.name.localeCompare(b.name))
  }

  private readPackMeta(target: string, zipped: boolean): {
    format: number | null
    description: string | null
  } | null {
    try {
      let raw: unknown
      if (zipped) {
        const zip = new AdmZip(target)
        const entry = zip.getEntry('pack.mcmeta')
        if (!entry) return null
        raw = JSON.parse(entry.getData().toString('utf8'))
      } else {
        raw = JSON.parse(readFileSync(path.join(target, 'pack.mcmeta'), 'utf8'))
      }

      const pack =
        raw && typeof raw === 'object' && (raw as { pack?: unknown }).pack
          ? ((raw as { pack: Record<string, unknown> }).pack ?? {})
          : {}
      return {
        format:
          typeof pack.pack_format === 'number'
            ? pack.pack_format
            : typeof pack.packFormat === 'number'
              ? pack.packFormat
              : null,
        description: flattenText(pack.description)
      }
    } catch {
      return null
    }
  }

  private async exists(target: string): Promise<boolean> {
    try {
      await stat(target)
      return true
    } catch {
      return false
    }
  }
}

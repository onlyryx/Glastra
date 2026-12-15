import { readdir, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import type { JavaSource } from '@shared/models'
import type { CandidateSpec } from './candidates'
import { wildcardToRegExp } from './candidates'

export interface JavaCandidate {
  path: string
  source: JavaSource
}

const MAX_EXPANDED_DIRECTORIES = 60
const MAX_WALK_ENTRIES = 4000

async function isFile(filePath: string): Promise<boolean> {
  try {
    return (await stat(filePath)).isFile()
  } catch {
    return false
  }
}

export async function expandWildcardPath(pattern: string): Promise<string[]> {
  if (!pattern.includes('*')) {
    return (await isFile(pattern)) ? [pattern] : []
  }

  const root = path.parse(pattern).root
  const segments = pattern.slice(root.length).split(path.sep).filter(Boolean)
  let directories = [root]

  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index]!
    const isLast = index === segments.length - 1

    if (!segment.includes('*')) {
      directories = directories.map((directory) => path.join(directory, segment))
      continue
    }

    const matcher = wildcardToRegExp(segment)
    const next: string[] = []

    for (const directory of directories.slice(0, MAX_EXPANDED_DIRECTORIES)) {
      let entries
      try {
        entries = await readdir(directory, { withFileTypes: true })
      } catch {
        continue
      }

      for (const entry of entries) {
        if (!matcher.test(entry.name)) continue
        if (isLast ? entry.isFile() : entry.isDirectory()) {
          next.push(path.join(directory, entry.name))
        }
      }
    }

    directories = next
    if (directories.length === 0) return []
  }

  const results: string[] = []
  for (const candidate of directories.slice(0, MAX_EXPANDED_DIRECTORIES)) {
    if (await isFile(candidate)) results.push(candidate)
  }
  return results
}

async function walkForJava(root: string): Promise<string[]> {
  const results: string[] = []
  const queue: Array<{ directory: string; depth: number }> = [{ directory: root, depth: 0 }]
  let visited = 0

  while (queue.length > 0 && visited < MAX_WALK_ENTRIES) {
    const current = queue.shift()!
    visited += 1

    let entries
    try {
      entries = await readdir(current.directory, { withFileTypes: true })
    } catch {
      continue
    }

    for (const entry of entries) {
      if (entry.isDirectory() && current.depth < 7) {
        queue.push({ directory: path.join(current.directory, entry.name), depth: current.depth + 1 })
      } else if (
        entry.isFile() &&
        (entry.name === 'java.exe' || entry.name === 'java') &&
        path.basename(current.directory) === 'bin'
      ) {
        results.push(path.join(current.directory, entry.name))
      }
    }
  }

  return results
}

export async function resolveCandidateSpecs(specs: CandidateSpec[]): Promise<JavaCandidate[]> {
  const candidates: JavaCandidate[] = []

  for (const spec of specs) {
    if (spec.kind === 'walk') {
      const found = await walkForJava(spec.root)
      for (const candidate of found) candidates.push({ path: candidate, source: spec.source })
      continue
    }

    const found = await expandWildcardPath(spec.pattern)
    for (const candidate of found) candidates.push({ path: candidate, source: spec.source })
  }

  return candidates
}

export async function deduplicateCandidates(
  candidates: JavaCandidate[]
): Promise<JavaCandidate[]> {
  const unique: JavaCandidate[] = []
  const seen = new Set<string>()

  for (const candidate of candidates) {
    const resolved = await realpath(candidate.path).catch(() => candidate.path)
    const key = process.platform === 'win32' ? resolved.toLowerCase() : resolved
    if (seen.has(key)) continue

    seen.add(key)
    unique.push({ path: resolved, source: candidate.source })
  }

  return unique
}

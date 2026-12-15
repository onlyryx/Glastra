import type { JavaSource } from '@shared/models'
import type { MessageKey } from '../i18n/messages'

export function formatDate(iso: string, language: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'

  return new Intl.DateTimeFormat(language, {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  }).format(date)
}

export function formatDateTime(timestamp: number, language: string): string {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return '—'

  return new Intl.DateTimeFormat(language, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date)
}

export function formatToday(language: string, now = new Date()): string {
  return new Intl.DateTimeFormat(language, {
    month: 'long',
    day: 'numeric',
    weekday: 'short'
  }).format(now)
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}

export function greetingKey(now = new Date()): MessageKey {
  const hour = now.getHours()
  if (hour < 12) return 'home.greeting.morning'
  if (hour < 18) return 'home.greeting.afternoon'
  return 'home.greeting.evening'
}

export function versionTypeKey(type: string): MessageKey {
  switch (type) {
    case 'release':
      return 'type.release'
    case 'snapshot':
      return 'type.snapshot'
    case 'old_beta':
      return 'type.old_beta'
    case 'old_alpha':
      return 'type.old_alpha'
    default:
      return 'type.other'
  }
}

const sourceKeys: Record<JavaSource, MessageKey> = {
  configured: 'source.configured',
  java_home: 'source.java_home',
  path: 'source.path',
  minecraft: 'source.minecraft',
  managed: 'source.managed',
  common: 'source.common',
  system: 'source.system',
  manual: 'source.manual'
}

export function javaSourceKey(source: JavaSource): MessageKey {
  return sourceKeys[source]
}

export function shortenPath(value: string, maxLength = 46): string {
  if (value.length <= maxLength) return value

  const separator = value.includes('\\') ? '\\' : '/'
  const parts = value.split(/[\\/]/).filter(Boolean)

  if (parts.length <= 2) {
    return `${value.slice(0, maxLength - 1)}…`
  }

  const prefix = value.startsWith('/') ? '' : parts[0]
  const tail = parts.slice(-2).join(separator)

  return `${prefix}${separator}…${separator}${tail}`
}

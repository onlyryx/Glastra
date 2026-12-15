import os from 'node:os'
import type { MinecraftRule } from './types'

export type FeatureFlags = Record<string, boolean>

/**
 * The launcher always runs with a custom resolution available for game arguments
 * and exposes no demo, quick-play or controller features. Feature rules not
 * present in this map evaluate as `false`.
 */
export const DEFAULT_FEATURES: Readonly<FeatureFlags> = Object.freeze({
  has_custom_resolution: true
})

export interface RuleContext {
  /** Canonical operating-system name: windows, osx or linux. */
  osName: string
  /** Canonical architecture name, e.g. x86_64 or arm64. */
  arch: string
  osVersion?: string
  features: FeatureFlags
}

export function createRuleContext(
  features: FeatureFlags = { ...DEFAULT_FEATURES },
  platform: NodeJS.Platform = process.platform,
  architecture: string = process.arch
): RuleContext {
  return {
    osName: canonicalOsName(platform),
    arch: canonicalArch(architecture),
    osVersion: os.release(),
    features: { ...features }
  }
}

/**
 * Mojang rule semantics: no rules means the element is allowed; otherwise the
 * element starts disallowed and every matching rule applies its action in order.
 */
export function evaluateRules(
  rules: readonly MinecraftRule[] | undefined,
  context: RuleContext
): boolean {
  if (!rules || rules.length === 0) return true

  let allowed = false
  for (const rule of rules) {
    if (!ruleMatches(rule, context)) continue
    allowed = rule.action === 'allow'
  }
  return allowed
}

export function ruleMatches(rule: MinecraftRule, context: RuleContext): boolean {
  if (rule.os) {
    if (rule.os.name !== undefined && canonicalOsName(rule.os.name) !== context.osName) {
      return false
    }
    if (rule.os.arch !== undefined && canonicalArch(rule.os.arch) !== context.arch) {
      return false
    }
    if (rule.os.version !== undefined) {
      if (context.osVersion === undefined) return false
      try {
        if (!new RegExp(rule.os.version).test(context.osVersion)) return false
      } catch {
        return false
      }
    }
  }

  if (rule.features) {
    for (const [feature, expected] of Object.entries(rule.features)) {
      if ((context.features[feature] ?? false) !== expected) return false
    }
  }

  return true
}

export function canonicalOsName(value: string): string {
  switch (value.toLowerCase()) {
    case 'win32':
    case 'windows':
      return 'windows'
    case 'darwin':
    case 'osx':
    case 'macos':
      return 'osx'
    case 'linux':
      return 'linux'
    default:
      return value.toLowerCase()
  }
}

export function canonicalArch(value: string): string {
  switch (value.toLowerCase()) {
    case 'x64':
    case 'x86_64':
    case 'amd64':
      return 'x86_64'
    case 'x86':
    case 'ia32':
    case 'i386':
      return 'x86'
    case 'aarch64':
    case 'arm64':
      return 'arm64'
    case 'arm':
      return 'arm'
    default:
      return value.toLowerCase()
  }
}

/** Replaces the `${arch}` placeholder inside a natives classifier. */
export function architectureBits(architecture: string = process.arch): '32' | '64' {
  const normalized = architecture.toLowerCase()
  return normalized === 'x86' ||
    normalized === 'ia32' ||
    normalized === 'i386' ||
    normalized === 'arm'
    ? '32'
    : '64'
}

export function resolveNativeClassifier(
  natives: Readonly<Record<string, string>> | undefined,
  context: Pick<RuleContext, 'osName' | 'arch'>
): string | undefined {
  if (!natives) return undefined

  const template = natives[context.osName]
  if (template === undefined) return undefined

  return template.replace(/\$\{arch\}/g, architectureBits(context.arch))
}

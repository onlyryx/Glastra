/**
 * Converts a failed Minecraft launch into an actionable diagnosis.
 *
 * Minecraft, Fabric and Forge logs are English and machine-generated, so the
 * patterns here match the stable fragments those loaders emit rather than
 * localised text. The function is pure so it can be unit tested and reused for
 * both the live launch dialog and post-mortem log inspection.
 */
export type {
  Diagnosis,
  DiagnosisCode
} from '@shared/models'
import type { Diagnosis, DiagnosisCode } from '@shared/models'

interface Rule {
  code: DiagnosisCode
  test: (line: string) => boolean
  title: string
  hint: string
  detail?: (line: string) => string | null
}

const RULES: readonly Rule[] = [
  {
    code: 'java-version',
    test: (line) =>
      /UnsupportedClassVersionError/i.test(line) ||
      /class file version \d+(\.\d+)?/i.test(line) ||
      /has been compiled by a more recent version of the Java Runtime/i.test(line) ||
      /requires (Java|JDK) (\d+)/i.test(line),
    title: 'Java 版本过旧',
    hint: '在设置中选择更高版本的 Java，或让 Glastra 自动下载所需运行时。',
    detail: (line) => match(line, /class file version ([\d.]+)/i) ?? match(line, /(Java|JDK) (\d+)/)
  },
  {
    code: 'out-of-memory',
    test: (line) =>
      /java\.lang\.OutOfMemoryError/i.test(line) ||
      /GC overhead limit exceeded/i.test(line) ||
      /Could not reserve enough space for object heap/i.test(line) ||
      /Invalid maximum heap size/i.test(line) ||
      /Error occurred during initialization of VM/i.test(line),
    title: '游戏内存不足',
    hint: '在设置中提高游戏内存，大型整合包通常需要 4 GB 以上。',
    detail: (line) => match(line, /OutOfMemoryError:\s*(.+)/i)
  },
  {
    code: 'missing-dependency',
    test: (line) =>
      /Missing or unsupported mandatory dependencies/i.test(line) ||
      /which is missing/i.test(line) ||
      /requires .* which is not installed/i.test(line),
    title: '缺少前置模组',
    hint: '在实例内容中检查模组列表，安装日志里提到的前置模组。',
    detail: (line) => match(line, /Mod '([^']+)'|dependency '([^']+)'/i)
  },
  {
    code: 'duplicate-mod',
    test: (line) => /Duplicate mods|duplicate mod file|already has a mod with the id/i.test(line),
    title: '模组重复安装',
    hint: '同一模组存在多个版本，删除或禁用旧版本后重试。',
    detail: (line) => match(line, /mod[s]? ([A-Za-z0-9_.-]+)/i)
  },
  {
    code: 'mod-conflict',
    test: (line) =>
      /Incompatible mod set/i.test(line) ||
      /incompatible with/i.test(line) && /mod/i.test(line) ||
      /ModResolutionException/i.test(line),
    title: '模组互相冲突',
    hint: '移除日志中提到的冲突模组，或改用作者推荐的版本组合。',
    detail: (line) => match(line, /mod[s]? '?([A-Za-z0-9_.-]+)'?/i)
  },
  {
    code: 'mixin-failure',
    test: (line) => /Mixin apply failed|MixinTransformerError|mixin.*apply.*failed/i.test(line),
    title: 'Mixin 注入失败',
    hint: '通常由模组版本不匹配引起；更新相关模组或改用对应游戏版本。',
    detail: (line) => match(line, /in ([\w.$]+) from mod ([A-Za-z0-9_.-]+)/i)
  },
  {
    code: 'graphics-driver',
    test: (line) =>
      /Pixel format not accelerated/i.test(line) ||
      /GLFW error/i.test(line) ||
      /Failed to create (GL|OpenGL) context/i.test(line) ||
      /OpenGL.*not supported/i.test(line),
    title: '显卡驱动或图形环境异常',
    hint: '更新显卡驱动；若使用远程桌面或虚拟机，尝试本机运行。',
    detail: (line) => match(line, /GLFW error \d+: (.+)/i)
  }
]

function match(line: string, pattern: RegExp): string | null {
  const groups = line.match(pattern)
  if (!groups) return null
  const value = groups.slice(1).find((group) => typeof group === 'string' && group.length > 0)
  return value ?? null
}

/**
 * Scans the tail of a launch log and returns the most specific diagnosis.
 * Later lines win because loaders print the concrete cause last.
 */
export function diagnoseLog(lines: readonly string[]): Diagnosis | null {
  const tail = lines.slice(-220).reverse()

  // Most recent line wins: loaders print the concrete cause last.
  for (const line of tail) {
    for (const rule of RULES) {
      if (!rule.test(line)) continue
      return {
        code: rule.code,
        title: rule.title,
        hint: rule.hint,
        detail: rule.detail ? rule.detail(line) : null
      }
    }
  }

  return null
}
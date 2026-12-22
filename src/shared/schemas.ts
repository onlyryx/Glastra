import { z } from 'zod'
import { LANGUAGES } from './models'

export const settingsPatchSchema = z
  .object({
    language: z.enum(LANGUAGES).optional(),
    reduceMotion: z.boolean().optional(),
    theme: z.enum(['light', 'dark']).optional(),
    curseForgeProxyUrl: z.string().trim().url().max(300).optional(),
    modpackUpdateChannel: z.enum(['release', 'beta']).optional(),
    javaPath: z.string().trim().min(1).max(4096).nullable().optional(),
    gameDirectory: z.string().trim().min(1).max(4096).nullable().optional(),
    microsoftClientId: z.string().trim().min(8).max(128).nullable().optional(),
    downloadSource: z.enum(['auto', 'mirror', 'official']).optional(),
    memoryMb: z.number().int().min(512).max(32768).nullable().optional(),
    windowWidth: z.number().int().min(640).max(7680).nullable().optional(),
    windowHeight: z.number().int().min(480).max(4320).nullable().optional()
  })
  .strict()

export const curseForgeSearchSchema = z
  .object({
    query: z.string().max(200),
    projectType: z.enum(['mod', 'resourcepack', 'shader', 'modpack']),
    index: z.number().int().min(0).max(1000).optional()
  })
  .strict()

export const curseForgeProjectSchema = z
  .object({
    id: z.number().int().positive()
  })
  .strict()

export const curseForgeInstallSchema = z
  .object({
    instanceId: z.string().min(1).max(64),
    projectId: z.number().int().positive(),
    fileId: z.number().int().positive()
  })
  .strict()

export const curseForgeModpackInstallSchema = z
  .object({
    projectId: z.number().int().positive(),
    fileId: z.number().int().positive().optional(),
    name: z.string().trim().min(1).max(80).optional()
  })
  .strict()

export const cleanupRunSchema = z
  .object({
    id: z.string().min(1).max(64),
    kinds: z.array(z.enum(['logs', 'backups', 'disabled-packs'])).min(1).max(3)
  })
  .strict()

export const clipboardWriteSchema = z
  .object({
    text: z.string().min(1).max(10_000)
  })
  .strict()

export const microsoftDeviceCodeRequestSchema = z
  .object({
    deviceCode: z.string().min(8).max(4096)
  })
  .strict()

export const manifestRequestSchema = z
  .object({
    force: z.boolean().optional()
  })
  .strict()
  .optional()

export const javaScanRequestSchema = z
  .object({
    force: z.boolean().optional()
  })
  .strict()
  .optional()

export const offlineProfileInputSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3, 'Player name must be at least 3 characters.')
      .max(16, 'Player name must be at most 16 characters.')
      .regex(/^[A-Za-z0-9_]+$/, 'Player name may only contain letters, numbers and underscores.'),
    profileId: z.string().min(1).max(64).optional()
  })
  .strict()

export const setActiveProfileSchema = z
  .object({
    profileId: z.string().min(1).max(64)
  })
  .strict()

export const launchRequestSchema = z
  .object({
    versionId: z.string().min(1).max(64),
    instanceId: z.string().min(1).max(64).optional(),
    serverId: z.string().min(1).max(64).optional()
  })
  .strict()

export const createInstanceSchema = z
  .object({
    name: z.string().trim().min(1).max(32),
    versionId: z.string().min(1).max(64),
    loader: z.enum(['vanilla', 'fabric', 'neoforge', 'forge']).optional(),
    loaderVersion: z.string().min(1).max(64).nullable().optional()
  })
  .strict()

export const fabricLoaderRequestSchema = z
  .object({
    gameVersion: z.string().min(1).max(64)
  })
  .strict()

export const loaderVersionRequestSchema = fabricLoaderRequestSchema

export const modFileSchema = z
  .object({
    id: z.string().min(1).max(64),
    fileName: z.string().min(1).max(255)
  })
  .strict()

export const modToggleSchema = z
  .object({
    id: z.string().min(1).max(64),
    fileName: z.string().min(1).max(255),
    enabled: z.boolean()
  })
  .strict()

export const contentFolderSchema = z
  .object({
    id: z.string().min(1).max(64),
    folder: z.enum(['mods', 'resourcepacks', 'shaderpacks'])
  })
  .strict()

export const packToggleSchema = z
  .object({
    id: z.string().min(1).max(64),
    fileName: z.string().min(1).max(255),
    enabled: z.boolean()
  })
  .strict()

export const shaderPackSchema = z
  .object({
    id: z.string().min(1).max(64),
    fileName: z.string().min(1).max(255).nullable()
  })
  .strict()

export const modrinthSearchSchema = z
  .object({
    instanceId: z.string().min(1).max(64),
    query: z.string().max(128),
    projectType: z.enum(['mod', 'resourcepack', 'shader']),
    offset: z.number().int().min(0).max(10_000).optional(),
    limit: z.number().int().min(1).max(50).optional()
  })
  .strict()

export const modrinthProjectSchema = z
  .object({
    projectId: z.string().min(1).max(128)
  })
  .strict()

export const modrinthVersionsSchema = z
  .object({
    instanceId: z.string().min(1).max(64),
    projectId: z.string().min(1).max(128)
  })
  .strict()

export const modrinthInstallSchema = z
  .object({
    instanceId: z.string().min(1).max(64),
    projectId: z.string().min(1).max(128),
    versionId: z.string().min(1).max(128).optional()
  })
  .strict()

export const modrinthModpackSearchSchema = z
  .object({
    query: z.string().max(128),
    gameVersion: z.string().min(1).max(64).optional(),
    offset: z.number().int().min(0).max(10_000).optional(),
    limit: z.number().int().min(1).max(50).optional()
  })
  .strict()

export const modrinthModpackInstallSchema = z
  .object({
    projectId: z.string().min(1).max(128),
    versionId: z.string().min(1).max(128).optional(),
    name: z.string().min(1).max(64).optional()
  })
  .strict()

export const modrinthUpdateCheckSchema = z
  .object({
    instanceId: z.string().min(1).max(64),
    folders: z.array(z.enum(['mods', 'resourcepacks', 'shaderpacks'])).max(3).optional()
  })
  .strict()

export const modrinthApplyUpdatesSchema = z
  .object({
    instanceId: z.string().min(1).max(64),
    projectIds: z.array(z.string().min(1).max(128)).min(1).max(200)
  })
  .strict()

export const instanceIdSchema = z
  .object({
    id: z.string().min(1).max(64)
  })
  .strict()

export const setActiveInstanceSchema = z
  .object({
    id: z.string().min(1).max(64).nullable()
  })
  .strict()

export const ensureQuickInstanceSchema = z
  .object({
    versionId: z.string().min(1).max(64)
  })
  .strict()

export const saveNameSchema = z
  .object({
    id: z.string().min(1).max(64),
    saveName: z.string().min(1).max(128)
  })
  .strict()

export const saveBackupSchema = z
  .object({
    id: z.string().min(1).max(64),
    fileName: z.string().min(1).max(255)
  })
  .strict()

export const restoreSaveSchema = z
  .object({
    id: z.string().min(1).max(64),
    fileName: z.string().min(1).max(255).optional()
  })
  .strict()

export const renameInstanceSchema = z
  .object({
    id: z.string().min(1).max(64),
    name: z.string().trim().min(1).max(32)
  })
  .strict()

export const instanceLaunchOptionsSchema = z
  .object({
    memoryMb: z.number().int().min(512).max(32768).optional(),
    windowWidth: z.number().int().min(640).max(7680).optional(),
    windowHeight: z.number().int().min(480).max(4320).optional(),
    javaPath: z.string().trim().min(1).max(4096).optional()
  })
  .strict()

export const updateInstanceSchema = z
  .object({
    id: z.string().min(1).max(64),
    name: z.string().trim().min(1).max(32),
    versionId: z.string().min(1).max(64),
    loader: z.enum(['vanilla', 'fabric', 'neoforge', 'forge']),
    loaderVersion: z.string().min(1).max(64).nullable(),
    launch: instanceLaunchOptionsSchema.optional(),
    autoBackup: z.boolean().optional()
  })
  .strict()

export const localModpackPathSchema = z
  .object({
    path: z.string().trim().min(1).max(4096)
  })
  .strict()

export const localModpackInstallSchema = z
  .object({
    path: z.string().trim().min(1).max(4096),
    name: z.string().trim().min(1).max(32).optional()
  })
  .strict()

export const migrationApplySchema = z
  .object({
    instanceId: z.string().min(1).max(64),
    path: z.string().trim().min(1).max(4096),
    selection: z
      .object({
        saves: z.boolean(),
        mods: z.boolean(),
        resourcePacks: z.boolean(),
        shaderPacks: z.boolean(),
        options: z.boolean()
      })
      .strict()
  })
  .strict()

export const saveServerSchema = z
  .object({
    id: z.string().min(1).max(64).optional(),
    name: z.string().trim().min(1).max(32),
    address: z.string().trim().min(1).max(255)
  })
  .strict()

export const serverIdSchema = z
  .object({
    id: z.string().min(1).max(64)
  })
  .strict()

export const openDirectorySchema = z.enum(['game', 'logs', 'data'])

export const externalUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(2048)
  .refine((value) => {
    try {
      return new URL(value).protocol === 'https:'
    } catch {
      return false
    }
  }, 'Only absolute https URLs are allowed')

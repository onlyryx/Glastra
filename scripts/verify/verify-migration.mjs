import path from 'node:path'
import fs from 'node:fs/promises'
import { _electron as electron } from 'playwright'

// v0.34.0 regression check: copy worlds / mods / packs / options from a game
// directory into an isolated instance (the source is read-only).
const cwd = process.cwd()
const userData = path.join(cwd, 'artifacts', 'integration')
const stateFile = path.join(userData, 'instances.json')
const originalState = await fs.readFile(stateFile, 'utf8')

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

const source = path.join(cwd, 'artifacts', `verify-migration-source-${Date.now()}`)
await fs.mkdir(path.join(source, 'saves', 'Migration World', 'region'), { recursive: true })
await fs.writeFile(path.join(source, 'saves', 'Migration World', 'level.dat'), 'migration-level')
await fs.writeFile(path.join(source, 'saves', 'Migration World', 'region', 'r.0.0.mca'), 'migration-region')
await fs.mkdir(path.join(source, 'saves', 'Fresh World'), { recursive: true })
await fs.writeFile(path.join(source, 'saves', 'Fresh World', 'level.dat'), 'fresh-level')
await fs.mkdir(path.join(source, 'mods'), { recursive: true })
await fs.writeFile(path.join(source, 'mods', 'migration-mod.jar'), 'migration-mod')
await fs.writeFile(path.join(source, 'mods', 'new-mod.jar'), 'new-mod')
await fs.mkdir(path.join(source, 'resourcepacks'), { recursive: true })
await fs.writeFile(path.join(source, 'resourcepacks', 'migration-pack.zip'), 'migration-pack')
await fs.mkdir(path.join(source, 'shaderpacks'), { recursive: true })
await fs.writeFile(path.join(source, 'shaderpacks', 'migration-shader.zip'), 'migration-shader')
await fs.writeFile(path.join(source, 'options.txt'), 'renderDistance:7\n')

const env = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== undefined))
env.GLASTRA_USER_DATA = userData
env.GLASTRA_DISABLE_AUTO_UPDATE = '1'
delete env.ELECTRON_RUN_AS_NODE

const app = await electron.launch({ args: ['--no-sandbox', '--disable-gpu', '--lang=zh-CN', '.'], cwd, env })
let targetId = null
try {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(2400)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1320, 900))
  await page.waitForTimeout(500)

  const createdRaw = await page.evaluate(() => window.glastra.instances.create({ name: '迁移验收', versionId: '26.3' }))
  const created = createdRaw?.data ?? createdRaw
  targetId = created.activeInstanceId
  assert(targetId, 'could not create the migration target instance')
  const targetDir = path.join(userData, 'instances', targetId)
  // A same-name world and mod must be preserved, not overwritten.
  await fs.mkdir(path.join(targetDir, 'saves', 'Migration World'), { recursive: true })
  await fs.writeFile(path.join(targetDir, 'saves', 'Migration World', 'level.dat'), 'existing-level')
  await fs.writeFile(path.join(targetDir, 'mods', 'migration-mod.jar'), 'existing-mod')

  await page.reload()
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(2200)

  // Stub the native directory picker for this automated run.
  const patched = await app.evaluate(({ dialog }, sourcePath) => {
    try {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [sourcePath] })
      return true
    } catch {
      return false
    }
  }, source)
  assert(patched === true, 'could not stub the directory picker')

  await page.locator('aside').getByRole('button', { name: '实例', exact: true }).click()
  await page.waitForTimeout(900)
  await page.getByRole('button', { name: '迁移内容', exact: true }).click()
  const dialog = page.locator('[role="dialog"]')
  await dialog.waitFor({ timeout: 6000 })
  await dialog.getByRole('button', { name: '选择游戏目录', exact: true }).click()
  await page.waitForTimeout(1000)
  const preview = await dialog.innerText()
  assert(preview.includes('Migration World'), 'preview should list the source world')
  assert(preview.includes('Fresh World'), 'preview should list every source world')
  assert(preview.includes('options.txt'), 'preview should detect options.txt')
  assert(preview.includes('2 ·'), 'preview should show both worlds with their combined size')
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-migration-preview.png') })

  await dialog.locator('#migration-target').selectOption(targetId)
  await dialog.locator('[data-migration-action="apply"]').click()
  await page.waitForTimeout(2300)
  const resultText = await dialog.innerText()
  assert(resultText.includes('迁移完成'), 'migration result should be shown')
  assert(resultText.includes('已复制 1 个存档（跳过 1 个）'), 'one new world should copy and the same-name world should be skipped')
  assert(resultText.includes('1 个模组（跳过 1 个）'), 'same-name mod should be skipped')
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-migration-done.png') })

  assert(
    (await fs.readFile(path.join(targetDir, 'saves', 'Migration World', 'level.dat'), 'utf8')) === 'existing-level',
    'migration overwrote an existing world'
  )
  assert(
    (await fs.readFile(path.join(targetDir, 'mods', 'migration-mod.jar'), 'utf8')) === 'existing-mod',
    'migration overwrote an existing mod'
  )
  assert(
    (await fs.readFile(path.join(targetDir, 'saves', 'Fresh World', 'level.dat'), 'utf8')) === 'fresh-level',
    'new world was not copied'
  )
  assert(
    (await fs.readFile(path.join(targetDir, 'mods', 'new-mod.jar'), 'utf8')) === 'new-mod',
    'new mod was not copied'
  )
  assert((await fs.readFile(path.join(targetDir, 'resourcepacks', 'migration-pack.zip'), 'utf8')) === 'migration-pack', 'resource pack was not copied')
  assert((await fs.readFile(path.join(targetDir, 'shaderpacks', 'migration-shader.zip'), 'utf8')) === 'migration-shader', 'shader pack was not copied')
  assert(
    (await fs.readFile(path.join(targetDir, 'options.txt'), 'utf8')) === 'renderDistance:7\n',
    'options.txt was not copied into a fresh instance'
  )
  assert((await fs.readFile(path.join(source, 'saves', 'Migration World', 'level.dat'), 'utf8')) === 'migration-level', 'source world was modified')
  console.log('GAME DIRECTORY MIGRATION VERIFIED')
  console.log(JSON.stringify({ copiedWorlds: 1, skippedConflicts: 2, packs: 2, options: true }))
} finally {
  try {
    if (targetId) {
      const page = await app.firstWindow()
      await page.evaluate((id) => window.glastra.instances.remove(id), targetId).catch(() => undefined)
    }
  } catch {}
  await app.close().catch(() => undefined)
  if (targetId) {
    await fs.rm(path.join(userData, 'instances', targetId), { recursive: true, force: true }).catch(() => undefined)
  }
  await fs.rm(source, { recursive: true, force: true }).catch(() => undefined)
  await fs.writeFile(stateFile, originalState, 'utf8')
}

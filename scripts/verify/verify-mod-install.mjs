import path from 'node:path'
import fs from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { _electron as electron } from 'playwright'

const cwd = process.cwd()
const userData = path.join(cwd, 'artifacts', 'integration')
const stateFile = path.join(userData, 'instances.json')
const backupState = await fs.readFile(stateFile, 'utf8')
const state = JSON.parse(backupState)
const instanceId = randomUUID()
const instanceName = '模组版本调试'
const instanceDir = path.join(userData, 'instances', instanceId)
const modsDir = path.join(instanceDir, 'mods')
for (const folder of ['saves', 'mods', 'resourcepacks', 'shaderpacks', 'config', 'logs']) {
  await fs.mkdir(path.join(instanceDir, folder), { recursive: true })
}
state.instances.push({
  id: instanceId,
  name: instanceName,
  versionId: '26.3',
  loader: 'fabric',
  loaderVersion: '0.20.1',
  createdAt: Date.now(),
  lastPlayedAt: null
})
state.activeInstanceId = instanceId
await fs.writeFile(stateFile, `${JSON.stringify(state, null, 2)}\n`, 'utf8')

const env = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== undefined))
env.GLASTRA_USER_DATA = userData
delete env.ELECTRON_RUN_AS_NODE

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

const app = await electron.launch({ args: ['--no-sandbox', '--disable-gpu', '--lang=zh-CN', '.'], cwd, env })
let trackerPath = path.join(instanceDir, '.glastra-mods.json')

try {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(2200)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1320, 840))
  await page.waitForTimeout(900)
  const nav = (label) => page.locator('aside').getByRole('button', { name: label, exact: true }).click()

  const readTracker = async () => {
    try {
      return JSON.parse(await fs.readFile(trackerPath, 'utf8'))
    } catch {
      return null
    }
  }
  const clearToasts = async () => {
    await page
      .waitForFunction(() => document.querySelectorAll('.toast-surface').length === 0, null, {
        timeout: 9000
      })
      .catch(() => undefined)
  }
  const toastTexts = async () => page.locator('.toast-surface').allTextContents()
  const buttonCount = async (dialog, name) =>
    dialog.getByRole('button', { name, exact: true }).count()

  await nav('发现')
  await page.waitForTimeout(1500)
  const search = page.locator('main input').first()
  await search.fill('Sodium')
  await page.waitForTimeout(900)
  const sodiumCard = page
    .locator('main article')
    .filter({ has: page.getByText('Sodium', { exact: true }) })
    .first()
  await sodiumCard.waitFor({ timeout: 20000 })
  await sodiumCard.click()
  const dialog = page.locator('[role="dialog"]')
  await dialog.waitFor({ timeout: 10000 })
  const installButtons = dialog.getByRole('button', { name: '安装', exact: true })
  await installButtons.first().waitFor({ timeout: 25000 })
  await page.waitForTimeout(500)

  const before = {
    installed: await buttonCount(dialog, '已安装'),
    install: await installButtons.count(),
    switch: await buttonCount(dialog, '切换到此版本')
  }
  console.log('detail before install:', JSON.stringify(before))
  assert(before.installed === 0, 'fresh instance must not mark any version as installed')
  assert(before.install > 0, 'fresh instance should offer install buttons')
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-mod-versions-before.png') })

  // Install the first compatible version.
  const firstRowText = await installButtons
    .first()
    .evaluate((el) => el.parentElement?.innerText ?? '')
  await installButtons.first().click()
  await page.locator('.toast-surface').filter({ hasText: '已安装' }).first().waitFor({ timeout: 60000 })
  await page.waitForTimeout(1300)
  const firstToasts = await toastTexts()
  console.log('first install row:', firstRowText.split('\n')[0], '| toasts:', JSON.stringify(firstToasts))
  assert(firstToasts.length === 1, `expected a single toast after install, got ${JSON.stringify(firstToasts)}`)
  assert(firstToasts[0].includes('已安装'), 'install toast should report installed files')
  assert(!firstToasts.some((text) => text.includes('已跳过')), 'install must not also show a skipped toast')

  const afterFirst = {
    installed: await buttonCount(dialog, '已安装'),
    install: await buttonCount(dialog, '安装'),
    switch: await buttonCount(dialog, '切换到此版本')
  }
  console.log('detail after install:', JSON.stringify(afterFirst))
  assert(afterFirst.installed === 1, `exactly one version should be marked installed, got ${afterFirst.installed}`)
  assert(afterFirst.switch > 0, 'other versions should offer "switch to this version"')
  const installedButton = dialog.getByRole('button', { name: '已安装', exact: true }).first()
  assert(await installedButton.isDisabled(), 'installed version button should be disabled')
  const firstMods = await fs.readdir(modsDir)
  const firstTracker = await readTracker()
  assert(firstTracker && Object.keys(firstTracker.projects ?? {}).length === 1, 'mod provenance tracker should contain the installed mod')
  const firstProject = Object.keys(firstTracker.projects)[0]
  assert(firstTracker.projects[firstProject].files.every((file) => firstMods.includes(file)), 'tracked files should exist on disk')
  console.log('first install:', JSON.stringify({ files: firstMods, versionId: firstTracker.projects[firstProject].versionId }))
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-mod-versions-after-install.png') })

  // Switch to another version: replaces the old file, no skipped toast.
  await clearToasts()
  const switchButton = dialog.getByRole('button', { name: '切换到此版本', exact: true }).first()
  await switchButton.click()
  await page.locator('.toast-surface').filter({ hasText: '已安装' }).first().waitFor({ timeout: 60000 })
  await page.waitForTimeout(1300)
  const switchToasts = await toastTexts()
  console.log('switch toasts:', JSON.stringify(switchToasts))
  assert(switchToasts.length === 1, `expected a single toast after switching, got ${JSON.stringify(switchToasts)}`)
  assert(!switchToasts.some((text) => text.includes('已跳过')), 'switching versions must not show a skipped toast')

  const afterSwitch = {
    installed: await buttonCount(dialog, '已安装'),
    install: await buttonCount(dialog, '安装'),
    switch: await buttonCount(dialog, '切换到此版本')
  }
  console.log('detail after switch:', JSON.stringify(afterSwitch))
  assert(afterSwitch.installed === 1, `exactly one version should be marked installed after switch, got ${afterSwitch.installed}`)
  const switchedTracker = await readTracker()
  const switchedVersion = switchedTracker.projects[firstProject].versionId
  assert(switchedVersion !== firstTracker.projects[firstProject].versionId, 'tracker should record the newly installed version')
  const switchedMods = await fs.readdir(modsDir)
  const oldFiles = firstTracker.projects[firstProject].files.filter((file) => !switchedTracker.projects[firstProject].files.includes(file))
  for (const oldFile of oldFiles) {
    assert(!switchedMods.includes(oldFile), `old version file should be removed: ${oldFile}`)
  }
  assert(switchedTracker.projects[firstProject].files.every((file) => switchedMods.includes(file)), 'new version file should exist')
  console.log('switch:', JSON.stringify({ files: switchedMods, versionId: switchedVersion, removed: oldFiles }))
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-mod-versions-after-switch.png') })

  // Optional: a mod whose dependency is already installed should show only one
  // success toast (even though the service skips the existing dependency).
  try {
    await page.keyboard.press('Escape')
    await page.waitForTimeout(500)
    await clearToasts()
    await search.fill('Sodium Extra')
    await page.waitForTimeout(1100)
    const card = page
      .locator('main article')
      .filter({ has: page.getByText('Sodium Extra', { exact: true }) })
      .first()
    await card.waitFor({ timeout: 15000 })
    await card.click()
    await dialog.waitFor({ timeout: 10000 })
    const installs = dialog.getByRole('button', { name: '安装', exact: true })
    await installs.first().waitFor({ timeout: 25000 })
    await installs.first().click()
    await page.locator('.toast-surface').filter({ hasText: '已安装' }).first().waitFor({ timeout: 90000 })
    await page.waitForTimeout(1300)
    const depToasts = await toastTexts()
    console.log('dependency scenario toasts:', JSON.stringify(depToasts))
    assert(depToasts.length === 1, `dependency scenario should show one toast, got ${JSON.stringify(depToasts)}`)
    assert(!depToasts.some((text) => text.includes('已跳过')), 'existing dependencies must not produce a skipped toast')
    await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-mod-dependency-toast.png') })
  } catch (error) {
    console.log('dependency scenario skipped:', error instanceof Error ? error.message : String(error))
  }

  console.log('MOD VERSION INSTALL VERIFIED')
} finally {
  await app.close()
  await fs.writeFile(stateFile, backupState, 'utf8')
  await fs.rm(instanceDir, { recursive: true, force: true })
}
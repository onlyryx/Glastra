import path from 'node:path'
import fs from 'node:fs/promises'
import { createHash } from 'node:crypto'
import AdmZip from 'adm-zip'
import { _electron as electron } from 'playwright'

// v0.34.0 regression check: drop/edit input -> local .mrpack preview -> install.
// Uses the integration profile under artifacts/integration and restores it.
const cwd = process.cwd()
const userData = path.join(cwd, 'artifacts', 'integration')
const stateFile = path.join(userData, 'instances.json')
const originalState = await fs.readFile(stateFile, 'utf8')
const originalIds = new Set(JSON.parse(originalState).instances.map((instance) => instance.id))

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

// A tiny valid .mrpack whose only file comes from a stable public HTTPS URL.
const url = 'https://raw.githubusercontent.com/onlyryx/Glastra/main/package.json'
const response = await fetch(url)
assert(response.ok, `fixture download failed: HTTP ${response.status}`)
const bytes = Buffer.from(await response.arrayBuffer())
const sha1 = createHash('sha1').update(bytes).digest('hex')
const packPath = path.join(cwd, 'artifacts', 'verify-local-import.mrpack')
const zip = new AdmZip()
zip.addFile(
  'modrinth.index.json',
  Buffer.from(
    JSON.stringify({
      formatVersion: 1,
      game: 'minecraft',
      versionId: '1.0.0-local',
      name: 'Local Import Verify',
      summary: 'Local import verification pack',
      files: [
        {
          path: 'mods/local-import-verify.jar',
          hashes: { sha1 },
          downloads: [url],
          fileSize: bytes.length
        }
      ],
      dependencies: { minecraft: '26.3', 'fabric-loader': '0.20.1' }
    })
  )
)
zip.addFile('overrides/config/local-import-verify.txt', Buffer.from('imported=true\n'))
await fs.writeFile(packPath, zip.toBuffer())

const env = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== undefined))
env.GLASTRA_USER_DATA = userData
env.GLASTRA_DISABLE_AUTO_UPDATE = '1'
delete env.ELECTRON_RUN_AS_NODE

const app = await electron.launch({ args: ['--no-sandbox', '--disable-gpu', '--lang=zh-CN', '.'], cwd, env })
let createdId = null
let createdName = null
try {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(2400)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1320, 900))
  await page.waitForTimeout(600)
  await page.locator('aside').getByRole('button', { name: '实例', exact: true }).click()
  await page.waitForTimeout(900)

  // Drag overlay: feed a synthetic File through the same window-level handlers.
  await page.evaluate(() => {
    const transfer = new DataTransfer()
    transfer.items.add(new File(['x'], 'drag-check.mrpack'))
    window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: transfer, bubbles: true }))
    window.dispatchEvent(new DragEvent('dragover', { dataTransfer: transfer, bubbles: true }))
  })
  await page.getByText('松开以导入整合包', { exact: true }).waitFor({ timeout: 3000 })
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-local-import-drop.png') })
  await page.evaluate(() => {
    const transfer = new DataTransfer()
    transfer.items.add(new File(['x'], 'drag-check.mrpack'))
    window.dispatchEvent(new DragEvent('dragleave', { dataTransfer: transfer, bubbles: true }))
  })
  await page.waitForTimeout(350)
  assert((await page.getByText('松开以导入整合包', { exact: true }).count()) === 0, 'drag overlay did not hide')

  // The Library page's real file input is what both the button and OS drop use.
  await page.locator('main input[type=file]').setInputFiles(packPath)
  const dialog = page.locator('[role="dialog"]')
  await dialog.waitFor({ timeout: 8000 })
  await page.waitForTimeout(700)
  const previewText = await dialog.innerText()
  assert(previewText.includes('Local Import Verify'), 'preview should show the pack name')
  assert(previewText.includes('1.0.0-local'), 'preview should show the pack version')
  assert(previewText.includes('Fabric 0.20.1'), 'preview should show the loader')
  assert(
    (await dialog.locator('[data-local-modpack-kind]').getAttribute('data-local-modpack-kind')) === 'mrpack',
    'preview should classify the archive as a .mrpack'
  )
  assert(previewText.includes('本地导入的整合包不会自动检查更新'), 'preview should explain no online updates')
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-local-import-preview.png') })

  await dialog.locator('[data-local-import-action="install"]').click()
  const deadline = Date.now() + 120000
  while (Date.now() < deadline) {
    const raw = await page.evaluate(() => window.glastra.instances.get())
    const state = raw?.data ?? raw
    const created = state.instances.find((instance) => !originalIds.has(instance.id))
    if (created) {
      createdId = created.id
      createdName = created.name
      if ((await page.locator('[role="dialog"]').count()) === 0) break
    }
    await page.waitForTimeout(500)
  }
  assert(createdId, 'local import did not create an instance')
  assert(createdName === 'Local Import Verify', `unexpected instance name: ${createdName}`)

  const instanceDir = path.join(userData, 'instances', createdId)
  assert(
    (await fs.stat(path.join(instanceDir, 'mods', 'local-import-verify.jar')).catch(() => null)) !== null,
    'downloaded mod file missing from the imported instance'
  )
  assert(
    (await fs.readFile(path.join(instanceDir, 'config', 'local-import-verify.txt'), 'utf8')) ===
      'imported=true\n',
    'overrides were not extracted'
  )
  const tracker = JSON.parse(await fs.readFile(path.join(instanceDir, '.glastra-modpack.json'), 'utf8'))
  assert(tracker.source === 'local', `tracker source should be local, got ${tracker.source}`)
  assert(tracker.projectTitle === 'Local Import Verify', 'tracker should record the pack title')
  const statusRaw = await page.evaluate((id) => window.glastra.modrinth.modpackStatus(id), createdId)
  const status = statusRaw?.data ?? statusRaw
  assert(status.source === 'local' && status.tracked === true, 'modpack status should expose the local source')
  assert(status.updateAvailable === false, 'local packs must not advertise an online update')
  const created = await page.evaluate(() => window.glastra.instances.get())
  assert(
    (created?.data ?? created).instances.some((instance) => instance.id === createdId),
    'imported instance missing from state'
  )
  await page.waitForTimeout(500)
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-local-import-done.png') })
  console.log('LOCAL MRPACK IMPORT VERIFIED')
  console.log(JSON.stringify({ instance: createdName, kind: tracker.source, files: tracker.files.length }))
} finally {
  try {
    if (createdId) {
      const page = await app.firstWindow()
      await page.evaluate((id) => window.glastra.instances.remove(id), createdId).catch(() => undefined)
    }
  } catch {}
  await app.close().catch(() => undefined)
  if (createdId) {
    await fs.rm(path.join(userData, 'instances', createdId), { recursive: true, force: true }).catch(() => undefined)
  }
  await fs.writeFile(stateFile, originalState, 'utf8')
}

import path from 'node:path'
import fs from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import AdmZip from 'adm-zip'
import { _electron as electron } from 'playwright'

// v0.34.0 regression check: per-instance memory / resolution / Java overrides
// really reach the launched JVM, and a changed world is auto-backed up first.
const cwd = process.cwd()
const userData = path.join(cwd, 'artifacts', 'integration')
const stateFile = path.join(userData, 'instances.json')
const originalState = await fs.readFile(stateFile, 'utf8')
const originalIds = new Set(JSON.parse(originalState).instances.map((instance) => instance.id))

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

const env = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== undefined))
env.GLASTRA_USER_DATA = userData
env.GLASTRA_DISABLE_AUTO_UPDATE = '1'
delete env.ELECTRON_RUN_AS_NODE

const app = await electron.launch({ args: ['--no-sandbox', '--disable-gpu', '--lang=zh-CN', '.'], cwd, env })
let instanceId = null
let page = null
let gameStarted = false
try {
  page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(2400)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1320, 900))
  await page.waitForTimeout(500)

  const quickRaw = await page.evaluate(() => window.glastra.instances.ensureQuick('26.3'))
  const quick = quickRaw?.data ?? quickRaw
  instanceId = quick.instance.id
  assert(instanceId, 'could not create the quick instance')
  const instanceDir = path.join(userData, 'instances', instanceId)
  await fs.mkdir(path.join(instanceDir, 'saves', 'Auto Backup World', 'region'), { recursive: true })
  await fs.writeFile(path.join(instanceDir, 'saves', 'Auto Backup World', 'level.dat'), 'auto-backup-level')
  await fs.writeFile(path.join(instanceDir, 'saves', 'Auto Backup World', 'region', 'r.0.0.mca'), 'auto-backup-region')

  await page.reload()
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(2300)
  await page.locator('aside').getByRole('button', { name: '实例', exact: true }).click()
  await page.waitForTimeout(900)
  await page.locator(`button[aria-label="编辑 ${quick.instance.name}"]`).click()
  const dialog = page.locator('[role="dialog"]')
  await dialog.waitFor({ timeout: 6000 })
  await page.waitForTimeout(600)
  const javaOptions = await dialog.locator('#instance-edit-java option').evaluateAll((els) =>
    els.map((el) => ({ value: el.value, text: el.textContent ?? '' }))
  )
  const chosen = javaOptions.find((option) => option.text.includes('25.0.5'))?.value
  assert(chosen, 'could not find the Temurin 25 runtime option')
  await dialog.locator('#instance-edit-memory').selectOption('2048')
  await dialog.locator('#instance-edit-resolution').selectOption('1600x900')
  await dialog.locator('#instance-edit-java').selectOption(chosen)
  await page.waitForTimeout(200)
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-instance-settings.png') })
  await dialog.getByRole('button', { name: '保存修改', exact: true }).click()
  await page.waitForTimeout(900)

  const savedRaw = await page.evaluate(() => window.glastra.instances.get())
  const saved = (savedRaw?.data ?? savedRaw).instances.find((instance) => instance.id === instanceId)
  assert(saved?.launch?.memoryMb === 2048, 'memory override was not persisted')
  assert(saved?.launch?.windowWidth === 1600 && saved?.launch?.windowHeight === 900, 'resolution override was not persisted')
  assert(saved?.launch?.javaPath === chosen, 'Java override was not persisted')
  assert(saved?.autoBackup !== false, 'auto-backup should stay enabled')

  // Select the version on Versions: this clears the active instance so the next
  // launch is a plain-version launch that must reuse this quick instance and
  // still show its overrides in the launch dialog.
  await page.locator('aside').getByRole('button', { name: '版本', exact: true }).click()
  await page.waitForTimeout(900)
  await page.getByRole('button', { name: '选择 26.3', exact: true }).click()
  await page.waitForTimeout(900)
  await page.locator('aside').getByRole('button', { name: '首页', exact: true }).click()
  await page.waitForTimeout(900)
  await page.getByRole('button', { name: '启动游戏', exact: true }).click()
  const launchDialog = page.locator('[role="dialog"]')
  await launchDialog.waitFor({ timeout: 8000 })
  await page.waitForTimeout(700)
  const dialogText = await launchDialog.innerText()
  assert(dialogText.includes('2 GB') && dialogText.includes('实例覆盖'), 'launch dialog should show the 2 GB override')
  assert(dialogText.includes('1600 × 900'), 'launch dialog should show the 1600×900 override')
  assert(dialogText.includes('25.0.5'), 'launch dialog should show the instance Java runtime')
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-instance-launch-config.png') })

  await launchDialog.getByRole('button', { name: '开始游戏', exact: true }).click()
  let gameState = null
  const deadline = Date.now() + 150000
  while (Date.now() < deadline) {
    const raw = await page.evaluate(() => window.glastra.game.getState())
    gameState = raw?.data ?? raw
    if (gameState.phase === 'running' || gameState.phase === 'error' || gameState.phase === 'exited') break
    await page.waitForTimeout(700)
  }
  assert(gameState?.phase === 'running', `game did not start: ${gameState?.phase} ${gameState?.error ?? ''}`)
  gameStarted = true
  await page.waitForTimeout(1200)

  const processInfo = JSON.parse(
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        "$p = Get-CimInstance Win32_Process -Filter \"Name='javaw.exe' OR Name='java.exe'\" | Where-Object { $_.CommandLine -match 'net.minecraft.client.main.Main' }; $p | Select-Object -First 1 -Property ExecutablePath,CommandLine | ConvertTo-Json -Compress"
      ],
      { encoding: 'utf8' }
    ).trim() || 'null'
  )
  assert(processInfo, 'could not find the running Minecraft process')
  const commandLine = processInfo.CommandLine
  assert(processInfo.ExecutablePath?.toLowerCase() === chosen.toLowerCase(), `unexpected Java executable: ${processInfo.ExecutablePath}`)
  assert(/-Xmx2048M\b/.test(commandLine), 'expected -Xmx2048M from the instance override')
  assert(/--width 1600\b/.test(commandLine), 'expected --width 1600 from the instance override')
  assert(/--height 900\b/.test(commandLine), 'expected --height 900 from the instance override')
  const gameDirMatch = /--gameDir\s+(?:"([^"]+)"|(\S+))/.exec(commandLine)
  const actualGameDir = gameDirMatch?.[1] ?? gameDirMatch?.[2] ?? ''
  assert(
    path.resolve(actualGameDir).toLowerCase() === path.resolve(instanceDir).toLowerCase(),
    `unexpected gameDir: ${actualGameDir}`
  )

  const backupsDir = path.join(userData, 'backups', instanceId)
  const backups = (await fs.readdir(backupsDir).catch(() => [])).filter((name) => name.startsWith('glastra-auto-'))
  assert(backups.length === 1, `expected one automatic backup, got ${backups.length}`)
  const backupZip = new AdmZip(path.join(backupsDir, backups[0]))
  const entryNames = backupZip.getEntries().map((entry) => entry.entryName)
  assert(entryNames.includes('level.dat'), 'auto backup should contain the world level.dat')
  assert(entryNames.some((name) => name.includes('r.0.0.mca')), 'auto backup should contain region data')
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-instance-launch-running.png') })
  console.log('INSTANCE LAUNCH SETTINGS + AUTO BACKUP VERIFIED')
  console.log(
    JSON.stringify({
      java: 'Temurin 25.0.5',
      xmx: '2048M',
      resolution: '1600x900',
      autoBackupEntries: entryNames.length
    })
  )
} finally {
  try {
    if (page && gameStarted) {
      await page.evaluate(() => window.glastra.game.stop()).catch(() => undefined)
      for (let i = 0; i < 40; i += 1) {
        const raw = await page.evaluate(() => window.glastra.game.getState()).catch(() => null)
        const state = raw?.data ?? raw
        if (!state || (state.phase !== 'running' && state.phase !== 'launching')) break
        await page.waitForTimeout(500)
      }
    }
  } catch {}
  await app.close().catch(() => undefined)
  if (instanceId) {
    await fs.rm(path.join(userData, 'instances', instanceId), { recursive: true, force: true }).catch(() => undefined)
    await fs.rm(path.join(userData, 'backups', instanceId), { recursive: true, force: true }).catch(() => undefined)
  }
  await fs.writeFile(stateFile, originalState, 'utf8')
}

import path from 'node:path'
import fs from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { _electron as electron } from 'playwright'

// Regression check for: a version selected on Versions / Home must launch in an
// isolated quick instance, never directly in the shared .minecraft folder.
const cwd = process.cwd()
const userData = path.join(cwd, 'artifacts', 'integration')
const stateFile = path.join(userData, 'instances.json')
const backupState = await fs.readFile(stateFile, 'utf8')
const original = JSON.parse(backupState)
const originalIds = new Set(original.instances.map((instance) => instance.id))
// A previous interrupted run can leave a stale temp file behind.
await fs.rm(`${stateFile}.tmp`, { force: true })

const env = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== undefined))
env.GLASTRA_USER_DATA = userData
env.GLASTRA_DISABLE_AUTO_UPDATE = '1'
delete env.ELECTRON_RUN_AS_NODE

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

const app = await electron.launch({ args: ['--no-sandbox', '--disable-gpu', '--lang=zh-CN', '.'], cwd, env })
let page
let quickInstance = null
try {
  page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(2200)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1320, 840))
  await page.waitForTimeout(900)
  const nav = (label) => page.locator('aside').getByRole('button', { name: label, exact: true }).click()

  await nav('版本')
  await page.waitForTimeout(900)
  await page.getByRole('button', { name: '选择 26.3', exact: true }).click()
  await page.waitForTimeout(1200)
  const trigger = page.locator('main button[aria-haspopup="menu"]')
  assert((await trigger.getAttribute('aria-label')) === '选择游戏版本', 'expected version mode on Home')

  await page.getByRole('button', { name: '启动游戏', exact: true }).click()
  const dialog = page.locator('[role="dialog"]')
  await dialog.waitFor({ timeout: 8000 })
  await dialog.getByText(/自动创建独立实例/).waitFor({ timeout: 5000 })
  console.log('quick-instance hint visible in launch dialog')
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-quick-instance-dialog.png') })

  await dialog.getByRole('button', { name: '开始游戏', exact: true }).click()

  const deadline = Date.now() + 30000
  while (Date.now() < deadline) {
    // Read through IPC — polling the JSON file directly can make the main
    // process's atomic rename fail with EPERM on Windows.
    const rawState = await page.evaluate(() => window.glastra.instances.get())
    const state = rawState?.data ?? rawState
    quickInstance = state.instances.find(
      (instance) => instance.quick === true && !originalIds.has(instance.id)
    )
    if (quickInstance) break
    await page.waitForTimeout(300)
  }
  assert(quickInstance, 'launching a plain version should create an isolated quick instance')
  assert(quickInstance.versionId === '26.3' && quickInstance.loader === 'vanilla', 'quick instance metadata mismatch')
  const quickDir = path.join(userData, 'instances', quickInstance.id)
  console.log('quick instance created:', JSON.stringify({ name: quickInstance.name, version: quickInstance.versionId }))

  const activeRaw = await page.evaluate(() => window.glastra.instances.get())
  const activeState = activeRaw?.data ?? activeRaw
  assert(activeState.activeInstanceId === quickInstance.id, 'quick instance should become the active instance')

  let gameState = null
  const runningDeadline = Date.now() + 60000
  while (Date.now() < runningDeadline) {
    const rawState = await page.evaluate(() => window.glastra.game.getState())
    gameState = rawState?.data ?? rawState
    if (gameState.phase === 'running' || gameState.phase === 'error' || gameState.phase === 'exited') break
    await page.waitForTimeout(700)
  }
  console.log('game state:', JSON.stringify({ phase: gameState?.phase, versionId: gameState?.versionId, error: gameState?.error }))
  assert(gameState && gameState.phase === 'running', `expected the game to start in the quick instance, got ${gameState?.phase}: ${gameState?.error ?? ''}`)

  // Definitive check: inspect the running Minecraft process arguments.
  await page.waitForTimeout(1500)
  const javaCommand = execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      "$p = Get-CimInstance Win32_Process -Filter \"Name='javaw.exe' OR Name='java.exe'\" | Where-Object { $_.CommandLine -match 'net.minecraft.client.main.Main' }; $p | ForEach-Object { $_.CommandLine }"
    ],
    { encoding: 'utf8' }
  ).trim()
  console.log('minecraft process command (excerpt):', javaCommand.slice(0, 320))
  assert(javaCommand.length > 0, 'could not find the running Minecraft process')
  const gameDirMatch = /--gameDir\s+(?:"([^"]+)"|(\S+))/.exec(javaCommand)
  const actualGameDir = gameDirMatch?.[1] ?? gameDirMatch?.[2] ?? ''
  console.log('actual --gameDir:', actualGameDir)
  assert(
    actualGameDir && path.resolve(actualGameDir).toLowerCase() === path.resolve(quickDir).toLowerCase(),
    `Minecraft should run with --gameDir in the quick instance, got: ${actualGameDir}`
  )
  assert(
    !actualGameDir.toLowerCase().includes('integration\\minecraft'),
    'Minecraft must not be routed to the shared minecraft folder'
  )

  const dialogText = await dialog.innerText()
  assert(dialogText.includes('快速') === false, 'sanity')
  assert((await dialog.innerText()).includes(quickInstance.name), 'launch dialog should show the quick instance name while running')

  // Minecraft writes its runtime files into the instance's game directory.
  const logDeadline = Date.now() + 120000
  let latestLog = null
  while (Date.now() < logDeadline) {
    try {
      const text = await fs.readFile(path.join(quickDir, 'logs', 'latest.log'), 'utf8')
      if (text.length > 0) {
        latestLog = text
        break
      }
    } catch {
      const currentRaw = await page.evaluate(() => window.glastra.game.getState())
      const current = currentRaw?.data ?? currentRaw
      if (current?.phase === 'error' || current?.phase === 'exited') {
        throw new Error(`game exited before writing logs: ${current?.error ?? current?.phase}`)
      }
    }
    await page.waitForTimeout(700)
  }
  // Minecraft finishes initialising shortly after logs/latest.log appears and
  // then writes options.txt into the same game directory.
  const optionsDeadline = Date.now() + 90000
  let optionsFile = null
  while (Date.now() < optionsDeadline) {
    optionsFile = await fs.stat(path.join(quickDir, 'options.txt')).catch(() => null)
    if (optionsFile && optionsFile.size > 0) break
    await page.waitForTimeout(700)
  }
  const quickFiles = await fs.readdir(quickDir).catch(() => [])
  const logFile = await fs.stat(path.join(quickDir, 'logs', 'latest.log')).catch(() => null)
  console.log(
    'isolated instance directory:',
    JSON.stringify({ quickDir, entries: quickFiles, latestLogBytes: logFile?.size ?? null, optionsBytes: optionsFile?.size ?? null })
  )
  assert(latestLog && latestLog.length > 0, 'Minecraft should write logs/latest.log inside the isolated instance folder')
  assert(optionsFile && optionsFile.size > 0, 'Minecraft should write options.txt inside the isolated instance folder')

  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-quick-instance-running.png') })
} finally {
  if (page) {
    try {
      await page.evaluate(() => window.glastra.game.stop())
    } catch {
      // ignore — best-effort cleanup
    }
    await new Promise((resolve) => setTimeout(resolve, 1200))
  }
  await app.close()
  await fs.writeFile(stateFile, backupState, 'utf8')
  if (quickInstance) {
    await fs.rm(path.join(userData, 'instances', quickInstance.id), { recursive: true, force: true })
  }
}
console.log('QUICK INSTANCE VERIFIED')

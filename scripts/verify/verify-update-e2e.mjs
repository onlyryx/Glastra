import path from 'node:path'
import fs from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { _electron as electron } from 'playwright'
import { extractFile, uncache } from '@electron/asar'

// Real auto-update verification against GitHub Releases.
// Preconditions:
//   - the installed Glastra (LOCALAPPDATA\Programs\Glastra) is an older version
//     that includes the updater (e.g. 0.33.0)
//   - a newer Release (e.g. 0.33.1) with latest.yml + installer is published
// The script launches the installed app in a dedicated profile, waits for the
// automatic check/download, clicks "Restart & install", then verifies that the
// installed package version changed and the updated UI works.
const cwd = process.cwd()
const installedExe = path.join(process.env.LOCALAPPDATA, 'Programs', 'Glastra', 'Glastra.exe')
const installedAsar = path.join(process.env.LOCALAPPDATA, 'Programs', 'Glastra', 'resources', 'app.asar')
const profile = path.join(cwd, 'artifacts', 'update-e2e-profile')
const targetArg = process.argv.find((arg) => arg.startsWith('--to='))
const targetVersion = targetArg ? targetArg.slice('--to='.length) : null

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function installedVersion() {
  try {
    // @electron/asar caches the archive header by path. Without clearing it the
    // post-update poll keeps reading the pre-update 0.33.1 header forever.
    uncache(installedAsar)
    return JSON.parse(extractFile(installedAsar, 'package.json').toString('utf8')).version
  } catch {
    return null
  }
}

function glastraPids() {
  try {
    const output = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        "Get-Process Glastra -ErrorAction SilentlyContinue | ForEach-Object { \"$($_.Id),$($_.StartTime.ToUniversalTime().ToString('o'))\" }"
      ],
      { encoding: 'utf8' }
    )
    return output
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [pid, started] = line.split(',')
        return { pid: Number(pid), started }
      })
  } catch {
    return []
  }
}

async function waitFor(check, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const value = await check()
    if (value) return value
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`timed out waiting for ${label}`)
}

const fromVersion = installedVersion()
assert(fromVersion, 'Glastra is not installed locally')
if (targetVersion) {
  assert(fromVersion !== targetVersion, `installed Glastra is already ${fromVersion}`)
}
console.log(`installed version before update: ${fromVersion}`)
console.log(`expected target: ${targetVersion ?? '(newer than installed)'}`)

await fs.rm(profile, { recursive: true, force: true })
await fs.mkdir(profile, { recursive: true })
const initialPids = new Set(glastraPids().map((entry) => entry.pid))
const env = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== undefined))
env.GLASTRA_USER_DATA = profile
delete env.ELECTRON_RUN_AS_NODE
delete env.GLASTRA_DISABLE_AUTO_UPDATE

const app = await electron.launch({ executablePath: installedExe, args: ['--no-sandbox', '--disable-gpu', '--lang=zh-CN'], cwd, env })
let page
let installStartedAt = null
let installClicked = false
try {
  page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(2300)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1320, 840))
  await page.waitForTimeout(800)

  const bodyText = await page.locator('body').innerText()
  assert(bodyText.includes(`v${fromVersion}`), `installed UI does not show v${fromVersion}`)
  assert(bodyText.includes('工作区') || bodyText.includes('首页'), 'updated launcher UI did not load')

  await page.locator('aside').getByRole('button', { name: '设置', exact: true }).click()
  await page.waitForTimeout(700)

  const status = page.locator('[data-update-status]')
  await status.waitFor({ timeout: 10000 })
  console.log('initial update status:', await status.getAttribute('data-update-status'))

  let lastStatus = null
  await waitFor(
    async () => {
      const value = await status.getAttribute('data-update-status')
      if (value !== lastStatus) {
        console.log(`update status: ${value}`)
        lastStatus = value
      }
      return value === 'downloaded' ? true : value === 'error' ? 'error' : false
    },
    180000,
    'update download to finish'
  )
  const finalStatus = await status.getAttribute('data-update-status')
  assert(finalStatus === 'downloaded', `update did not reach downloaded state (${finalStatus}): ${await page.locator('[data-update-detail]').innerText()}`)
  console.log('ready title:', await status.innerText())
  const chip = page.locator('[data-update-chip="downloaded"]')
  await chip.waitFor({ timeout: 5000 })
  console.log('sidebar chip:', await chip.innerText())
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-update-downloaded.png') })

  const readyVersion = await page.locator('[data-update-detail]').innerText()
  console.log('ready detail:', readyVersion)

  const installButton = page.locator('[data-update-action="install"]')
  await installButton.waitFor({ timeout: 5000 })
  installStartedAt = new Date()
  await installButton.click()
  installClicked = true
  console.log('clicked Restart & install')
  // Let the updater's explicit quitAndInstall(true, true) stop the app; do NOT
  // call app.close() here, otherwise the generic auto-install-on-quit path
  // races with the "Restart & install" action. (Playwright's Electron `close`
  // event can lag behind the detached NSIS installer, so wait on the installed
  // package version below instead of on `app.once('close')`.)
} finally {
  if (!installClicked) {
    try {
      await app.close()
    } catch {
      // ignore
    }
  }
}

// Wait for the NSIS installer to replace the installed package.
const updatedVersion = await waitFor(
  async () => {
    const current = installedVersion()
    return current && current !== fromVersion ? current : null
  },
  240000,
  'installed package version to change'
)
console.log(`installed version after update: ${updatedVersion}`)
if (targetVersion) assert(updatedVersion === targetVersion, `expected ${targetVersion}, installed ${updatedVersion}`)
assert(updatedVersion !== fromVersion, 'update did not change the installed version')

// Give the relaunched app a moment, then close only processes started after the
// update (never the user's pre-existing Glastra windows).
await new Promise((resolve) => setTimeout(resolve, 6000))
const afterPids = glastraPids().filter((entry) => !initialPids.has(entry.pid))
if (afterPids.length > 0) {
  console.log('relaunched app pids:', afterPids.map((entry) => entry.pid).join(', '))
  for (const entry of afterPids) {
    try {
      execFileSync('taskkill', ['/PID', String(entry.pid), '/T', '/F'], { stdio: 'ignore' })
    } catch {
      // ignore
    }
  }
  await new Promise((resolve) => setTimeout(resolve, 1500))
}

// Launch the updated app once with a throwaway profile and check its version.
const checkProfile = path.join(cwd, 'artifacts', 'update-e2e-verify')
await fs.rm(checkProfile, { recursive: true, force: true })
const verifyEnv = { ...env, GLASTRA_USER_DATA: checkProfile }
const verifyApp = await electron.launch({ executablePath: installedExe, args: ['--no-sandbox', '--disable-gpu', '--lang=zh-CN'], cwd, env: verifyEnv })
try {
  const verifyPage = await verifyApp.firstWindow()
  await verifyPage.waitForLoadState('domcontentloaded')
  await verifyPage.waitForTimeout(2300)
  const text = await verifyPage.locator('body').innerText()
  assert(text.includes(`v${updatedVersion}`), `updated app UI does not show v${updatedVersion}`)
  await verifyPage.locator('aside').getByRole('button', { name: '设置', exact: true }).click()
  await verifyPage.waitForTimeout(800)
  console.log('updated app settings status:', await verifyPage.locator('[data-update-status]').getAttribute('data-update-status'))
  await verifyPage.screenshot({ path: path.join(cwd, 'artifacts', 'ui-update-after-restart.png') })
} finally {
  await verifyApp.close()
  await fs.rm(checkProfile, { recursive: true, force: true })
}

console.log(`Auto-update verified: ${fromVersion} → ${updatedVersion} (install started ${installStartedAt?.toISOString()})`)
console.log('UPDATE E2E VERIFIED')

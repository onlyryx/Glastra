import path from 'node:path'
import fs from 'node:fs/promises'
import { _electron as electron } from 'playwright'

const cwd = process.cwd()

// Throwaway profile with the public account fields only (no tokens): exercises
// the real refresh button and error path without touching the real account.
const realAccounts = JSON.parse(
  await fs.readFile(path.join(process.env.APPDATA, 'Glastra', 'accounts.json'), 'utf8')
)
const sanitized = {
  schemaVersion: 1,
  activeProfileId: realAccounts.activeProfileId,
  profiles: realAccounts.profiles.map((profile) => ({
    id: profile.id,
    name: profile.name,
    uuid: profile.uuid,
    createdAt: profile.createdAt,
    type: profile.type,
    ...(profile.type === 'microsoft' ? { skinUrl: profile.skinUrl } : {})
  }))
}
const profileDir = path.join(cwd, 'artifacts', 'skin-refresh-verify')
await fs.rm(profileDir, { recursive: true, force: true })
await fs.mkdir(profileDir, { recursive: true })
await fs.writeFile(path.join(profileDir, 'accounts.json'), JSON.stringify(sanitized, null, 2), 'utf8')

const env = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== undefined))
env.GLASTRA_USER_DATA = profileDir
delete env.ELECTRON_RUN_AS_NODE

const app = await electron.launch({
  args: ['--no-sandbox', '--disable-gpu', '--lang=zh-CN', '.'],
  cwd,
  env
})

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

try {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(2400)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1320, 840))
  await page.waitForTimeout(700)

  await page.locator('aside button.soft-panel').click()
  await page.waitForSelector('[role="dialog"]', { timeout: 8000 })
  await page.waitForTimeout(800)

  const microsoftProfiles = sanitized.profiles.filter((profile) => profile.type === 'microsoft')
  const offlineProfiles = sanitized.profiles.filter((profile) => profile.type === 'offline')
  const refreshButtons = page.getByRole('button', { name: /^刷新皮肤 / })
  const buttonCount = await refreshButtons.count()
  console.log('profiles:', JSON.stringify({ microsoft: microsoftProfiles.length, offline: offlineProfiles.length, refreshButtons: buttonCount }))
  assert(buttonCount === microsoftProfiles.length, 'one refresh-skin button should appear per Microsoft profile')

  const activeMicrosoft = microsoftProfiles.find((profile) => profile.id === sanitized.activeProfileId) ?? microsoftProfiles[0]
  const refreshButton = page.getByRole('button', { name: `刷新皮肤 ${activeMicrosoft.name}`, exact: true })
  assert((await refreshButton.count()) === 1, 'refresh-skin button missing for the active Microsoft profile')
  assert(await refreshButton.isEnabled(), 'refresh-skin button should be enabled')
  const hint = await refreshButton.getAttribute('title')
  console.log('button title:', hint)
  assert(hint && hint.includes('无需重新登录'), 'refresh-skin hint should explain that no new login is needed')
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-skin-refresh-dialog.png') })

  // Click it: this throwaway profile has no stored tokens, so the real service
  // rejects with a friendly AUTH_EXPIRED error that must surface as a toast.
  await refreshButton.click()
  const toast = page.locator('.toast-surface').filter({ hasText: '刷新皮肤失败' }).first()
  await toast.waitFor({ timeout: 15000 })
  const toastText = (await toast.textContent())?.trim() ?? ''
  console.log('error toast:', toastText)
  assert(toastText.includes('刷新皮肤失败'), 'expected skin refresh error toast')
  assert(
    toastText.includes('登录已过期') || toastText.includes('重新登录'),
    `unexpected error detail: ${toastText}`
  )
  await page.waitForTimeout(600)
  assert(await refreshButton.isEnabled(), 'refresh button should be re-enabled after the error')
  assert((await refreshButton.textContent())?.includes('刷新皮肤') === true, 'refresh button label should reset')
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-skin-refresh-error.png') })

  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  console.log('SKIN REFRESH UI VERIFIED')
} finally {
  await app.close()
  await fs.rm(profileDir, { recursive: true, force: true })
}
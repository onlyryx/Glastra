import path from 'node:path'
import fs from 'node:fs/promises'
import { _electron as electron } from 'playwright'

const cwd = process.cwd()
// Build a throwaway profile that reuses only the public account fields (name,
// uuid, skin URL) needed to render the Microsoft avatar. Tokens are never copied.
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
const profileDir = path.join(cwd, 'artifacts', 'skin-verify')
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
  await page.waitForTimeout(2800)

  const accountCard = page.locator('aside button.soft-panel')
  assert((await accountCard.count()) === 1, 'sidebar account card not found')
  const sidebarAvatar = page.locator('aside button.soft-panel > span.relative.inline-block')
  assert((await sidebarAvatar.count()) === 1, 'sidebar skin avatar was not rendered (fallback or missing skin)')
  await page.waitForTimeout(1200)

  const readAvatar = async (selector) =>
    page.evaluate((target) => {
      const wrapper = document.querySelector(target)
      if (!wrapper) return null
      const layers = Array.from(wrapper.querySelectorAll(':scope > span')).map((layer) => {
        const style = getComputedStyle(layer)
        return {
          backgroundImage: style.backgroundImage,
          backgroundSize: style.backgroundSize,
          backgroundPosition: style.backgroundPosition,
          backgroundRepeat: style.backgroundRepeat,
          imageRendering: style.imageRendering
        }
      })
      const rect = wrapper.getBoundingClientRect()
      return { size: { w: Math.round(rect.width), h: Math.round(rect.height) }, layers }
    }, selector)

  const sidebar = await readAvatar('aside button.soft-panel > span.relative.inline-block')
  console.log('sidebar avatar:', JSON.stringify(sidebar))
  assert(sidebar?.size.w === 40 && sidebar.size.h === 40, `sidebar avatar should be 40x40, got ${JSON.stringify(sidebar?.size)}`)
  assert(sidebar.layers.length === 2, 'expected face + hat layers')
  assert(sidebar.layers[0].backgroundSize === '320px 320px', `bad texture scale: ${sidebar.layers[0].backgroundSize}`)
  assert(sidebar.layers[0].backgroundPosition === '-40px -40px', `bad face offset: ${sidebar.layers[0].backgroundPosition}`)
  assert(sidebar.layers[1].backgroundPosition === '-200px -40px', `bad hat offset: ${sidebar.layers[1].backgroundPosition}`)
  assert(sidebar.layers[0].backgroundRepeat === 'no-repeat', 'texture should not repeat')
  assert(sidebar.layers[0].backgroundImage.includes('textures.minecraft.net/texture/'), 'skin texture URL missing')

  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-skin-sidebar.png') })
  await sidebarAvatar.screenshot({ path: path.join(cwd, 'artifacts', 'ui-skin-avatar-40.png') })
  await accountCard.screenshot({ path: path.join(cwd, 'artifacts', 'ui-skin-account-card.png') })

  // Account dialog reuses the same component at 32px (enlarged in v0.30).
  await accountCard.click()
  await page.waitForSelector('[role="dialog"]', { timeout: 8000 })
  await page.waitForTimeout(900)
  const dialogAvatar = page.locator('[role="dialog"] span.relative.inline-block')
  assert((await dialogAvatar.count()) >= 1, 'account dialog avatar was not rendered')
  const dialog = await readAvatar('[role="dialog"] span.relative.inline-block')
  console.log('dialog avatar:', JSON.stringify(dialog))
  assert(dialog?.size.w === 32 && dialog.size.h === 32, `dialog avatar should be 32x32, got ${JSON.stringify(dialog?.size)}`)
  assert(dialog.layers[0].backgroundSize === '256px 256px', `bad dialog texture scale: ${dialog.layers[0].backgroundSize}`)
  assert(dialog.layers[0].backgroundPosition === '-32px -32px', `bad dialog face offset: ${dialog.layers[0].backgroundPosition}`)
  assert(dialog.layers[1].backgroundPosition === '-160px -32px', `bad dialog hat offset: ${dialog.layers[1].backgroundPosition}`)
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-skin-account-dialog.png') })
  await dialogAvatar.first().screenshot({ path: path.join(cwd, 'artifacts', 'ui-skin-avatar-32.png') })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)

  console.log('SKIN AVATAR VERIFIED')
} finally {
  await app.close()
  await fs.rm(profileDir, { recursive: true, force: true })
}
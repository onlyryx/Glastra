import path from 'node:path'
import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { _electron as electron } from 'playwright'

const cwd = process.cwd()
const userData = path.join(cwd, 'artifacts', 'integration')
const instancesFile = path.join(userData, 'instances.json')
const state = JSON.parse(await fs.readFile(instancesFile, 'utf8'))
const active = state.instances.find((instance) => instance.id === state.activeInstanceId) ?? state.instances[0]
if (!active) throw new Error('integration profile has no instances')
const activeDir = path.join(userData, 'instances', active.id)
const coverFile = path.join(activeDir, 'cover.jpg')
const backgroundFile = path.join(userData, 'custom-background.jpg')

for (const instance of state.instances) {
  await fs.rm(path.join(userData, 'instances', instance.id, 'cover.jpg'), { force: true })
}
await fs.rm(backgroundFile, { force: true })

const wallpapers = 'C:\\Windows\\Web\\Wallpaper\\ThemeA'
const coverSource = existsSync(path.join(wallpapers, 'img21.jpg'))
  ? path.join(wallpapers, 'img21.jpg')
  : path.join(cwd, 'artifacts', 'ui-home.png')
const backgroundSource = existsSync(path.join(wallpapers, 'img20.jpg'))
  ? path.join(wallpapers, 'img20.jpg')
  : path.join(cwd, 'artifacts', 'ui-home.png')

const env = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== undefined))
env.GLASTRA_USER_DATA = userData
delete env.ELECTRON_RUN_AS_NODE

const app = await electron.launch({
  args: ['--no-sandbox', '--disable-gpu', '--lang=zh-CN', '.'],
  cwd,
  env
})

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

const isJpeg = async (file) => {
  const handle = await fs.open(file, 'r')
  try {
    const buffer = Buffer.alloc(3)
    await handle.read(buffer, 0, 3, 0)
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
  } finally {
    await handle.close()
  }
}

try {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(1600)
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].setSize(1320, 840)
  })
  await page.waitForTimeout(800)

  const nav = (label) => page.locator('aside').getByRole('button', { name: label, exact: true }).click()
  const patchOpenDialog = async (filePath) => {
    await app.evaluate(({ dialog }, chosen) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [chosen] })
    }, filePath)
  }

  // --- Instance covers: no banner by default, set from a card button, show on Home, remove, set again.
  await nav('实例')
  await page.waitForTimeout(1300)
  const instanceCount = state.instances.length
  const fallbackCount = await page.locator('.instance-cover-fallback').count()
  const setCoverButtons = await page.getByRole('button', { name: /^设置封面 / }).count()
  const coverImagesAtStart = await page.locator('main img[src^="data:image/jpeg"]').count()
  const compactCard = await page.evaluate(() => {
    const card = document.querySelector('.stagger-grid > .glass-panel')
    return card ? Math.round(card.getBoundingClientRect().height) : null
  })
  console.log(
    'covers initial:',
    JSON.stringify({ instanceCount, fallbackCount, setCoverButtons, coverImagesAtStart, compactCard })
  )
  assert(fallbackCount === 0, 'default covers must be hidden until a real cover is chosen')
  assert(coverImagesAtStart === 0, 'no cover images should render by default')
  assert(setCoverButtons === instanceCount, `expected ${instanceCount} set-cover buttons, got ${setCoverButtons}`)
  assert(compactCard !== null && compactCard < 260, `card should stay compact without a cover (got ${compactCard}px)`)
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-library-no-cover.png') })

  await patchOpenDialog(coverSource)
  await page.getByRole('button', { name: `设置封面 ${active.name}`, exact: true }).click()
  await page.waitForSelector('main img[src^="data:image/jpeg"]', { timeout: 20000 })
  await page.waitForTimeout(800)
  assert(existsSync(coverFile), 'cover.jpg was not written into the instance directory')
  assert(await isJpeg(coverFile), 'cover.jpg is not a JPEG')
  assert(
    (await page.getByRole('button', { name: `设置封面 ${active.name}`, exact: true }).count()) === 0,
    'set-cover chip should disappear once a cover exists'
  )
  assert(
    (await page.getByRole('button', { name: `更换封面 ${active.name}`, exact: true }).count()) === 1,
    'banner replace button missing'
  )
  assert(
    (await page.getByRole('button', { name: `移除封面 ${active.name}`, exact: true }).count()) === 1,
    'banner remove button missing'
  )
  const coverInfo = await app.evaluate(
    ({ nativeImage }, file) => nativeImage.createFromPath(file).getSize(),
    coverFile
  )
  console.log('cover file:', JSON.stringify({ ...coverInfo, bytes: (await fs.stat(coverFile)).size }))
  assert(coverInfo.width > 100 && coverInfo.width <= 960, `cover width out of range: ${coverInfo.width}`)

  const coverLayout = await page.evaluate(() => {
    const img = document.querySelector('main img[src^="data:image/jpeg"]')
    const card = img?.closest('.glass-panel')
    const imgRect = img?.getBoundingClientRect()
    const cardRect = card?.getBoundingClientRect()
    return {
      image: imgRect ? { w: Math.round(imgRect.width), h: Math.round(imgRect.height) } : null,
      card: cardRect ? { w: Math.round(cardRect.width), h: Math.round(cardRect.height) } : null
    }
  })
  console.log('cover layout:', JSON.stringify(coverLayout))
  assert(coverLayout.image && coverLayout.image.h >= 140, 'cover image is too short')
  assert(coverLayout.card.h >= compactCard + 130, 'covered card should grow by the banner height')
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-cover-library.png') })

  await nav('首页')
  await page.waitForTimeout(1200)
  await page.waitForSelector('.hero-art-frame img[src^="data:image/jpeg"]', { timeout: 15000 })
  const heroCover = await page.evaluate(() => {
    const frame = document.querySelector('.hero-art-frame')
    const img = frame?.querySelector('img')
    return {
      hasImage: Boolean(img),
      frame: frame ? { w: Math.round(frame.getBoundingClientRect().width), h: Math.round(frame.getBoundingClientRect().height) } : null
    }
  })
  console.log('hero cover:', JSON.stringify(heroCover))
  assert(heroCover.hasImage, 'Home hero should show the active instance cover')
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-cover-home.png') })

  // Remove and restore the cover.
  await nav('实例')
  await page.waitForTimeout(900)
  await page.getByRole('button', { name: `移除封面 ${active.name}`, exact: true }).click()
  await page.waitForSelector(`main button[aria-label="设置封面 ${active.name}"]`, { timeout: 15000 })
  await page.waitForFunction(
    () => document.querySelectorAll('main img[src^="data:image/jpeg"]').length === 0,
    null,
    { timeout: 15000 }
  )
  assert(!existsSync(coverFile), 'cover.jpg should be deleted after removing the cover')
  assert((await page.locator('.instance-cover-fallback').count()) === 0, 'fallback banner must stay hidden')
  const restoredCard = await page.evaluate(() => {
    const card = Array.from(document.querySelectorAll('.stagger-grid > .glass-panel')).find((element) =>
      element.textContent?.includes('设置封面')
    )
    return card ? Math.round(card.getBoundingClientRect().height) : null
  })
  console.log('cover removed: compact card height', restoredCard)
  assert(restoredCard !== null && restoredCard < 260, 'card should collapse back to compact after removal')
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-library-cover-removed.png') })
  await patchOpenDialog(coverSource)
  await page.getByRole('button', { name: `设置封面 ${active.name}`, exact: true }).click()
  await page.waitForSelector('main img[src^="data:image/jpeg"]', { timeout: 20000 })
  await page.waitForTimeout(500)

  // --- Custom background: choose, verify rendering and persistence, dark mode, remove.
  await nav('设置')
  await page.waitForTimeout(1000)
  assert(!(await page.locator('.app-backdrop.has-custom').count()), 'background should start unset')
  const previewBefore = await page.locator('main img[src^="data:image/jpeg"]').count()
  assert(previewBefore === 0, 'settings preview should start empty')
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-background-settings-empty.png') })

  await patchOpenDialog(backgroundSource)
  await page.getByRole('button', { name: '选择图片', exact: true }).click()
  await page.waitForSelector('.app-backdrop.has-custom', { timeout: 20000 })
  await page.waitForTimeout(1000)
  assert(existsSync(backgroundFile), 'custom-background.jpg was not written')
  assert(await isJpeg(backgroundFile), 'custom-background.jpg is not a JPEG')
  const bgDims = await app.evaluate(
    ({ nativeImage }, file) => nativeImage.createFromPath(file).getSize(),
    backgroundFile
  )
  console.log('background file:', JSON.stringify({ ...bgDims, bytes: (await fs.stat(backgroundFile)).size }))
  assert(bgDims.width > 100 && bgDims.width <= 1920, `background width out of range: ${bgDims.width}`)

  const bgState = await page.evaluate(() => {
    const backdrop = document.querySelector('.app-backdrop')
    const style = backdrop ? getComputedStyle(backdrop) : null
    return {
      hasClass: Boolean(backdrop?.classList.contains('has-custom')),
      imageLayer: Boolean(style?.backgroundImage.includes('data:image/jpeg')),
      layers: style?.backgroundImage.split('),').length ?? 0,
      preview: Boolean(document.querySelector('main img[src^="data:image/jpeg"]'))
    }
  })
  console.log('background state:', JSON.stringify(bgState))
  assert(bgState.hasClass && bgState.imageLayer && bgState.preview, 'custom background layers missing')
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-background-settings.png') })

  await nav('首页')
  await page.waitForTimeout(1200)
  await page.waitForSelector('.hero-art-frame img[src^="data:image/jpeg"]', { timeout: 15000 })
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-background-home.png') })
  assert((await page.locator('.app-backdrop.has-custom').count()) === 1, 'background lost after navigation')

  await nav('设置')
  await page.waitForTimeout(900)
  await page.locator('main button[aria-pressed]').nth(1).click()
  await page.waitForTimeout(1000)
  const darkBg = await page.evaluate(() => {
    const backdrop = document.querySelector('.app-backdrop')
    const style = backdrop ? getComputedStyle(backdrop) : null
    return {
      theme: document.documentElement.dataset.theme,
      hasClass: Boolean(backdrop?.classList.contains('has-custom')),
      imageLayer: Boolean(style?.backgroundImage.includes('data:image/jpeg'))
    }
  })
  console.log('dark background:', JSON.stringify(darkBg))
  assert(darkBg.theme === 'dark' && darkBg.hasClass && darkBg.imageLayer, 'dark custom background broken')
  await nav('首页')
  await page.waitForTimeout(1100)
  await page.waitForSelector('.hero-art-frame img[src^="data:image/jpeg"]', { timeout: 15000 })
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-background-home-dark.png') })

  await nav('设置')
  await page.waitForTimeout(900)
  await page.locator('main button[aria-pressed]').nth(0).click()
  await page.waitForTimeout(900)
  assert((await page.evaluate(() => document.documentElement.dataset.theme)) === 'light', 'theme did not return to light')
  await page.getByRole('button', { name: '移除自定义背景', exact: true }).click()
  await page.waitForFunction(
    () => !document.querySelector('.app-backdrop')?.classList.contains('has-custom'),
    null,
    { timeout: 15000 }
  )
  await page.waitForTimeout(500)
  assert(!existsSync(backgroundFile), 'custom-background.jpg should be deleted after removal')
  assert((await page.locator('main img[src^="data:image/jpeg"]').count()) === 0, 'background preview should clear')
  console.log('background removed')

  // --- Layout sanity at the minimum window width with the cover in place.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1080, 760))
  await page.waitForTimeout(900)
  for (const [label, slug] of [
    ['实例', 'library'],
    ['设置', 'settings'],
    ['首页', 'home']
  ]) {
    await nav(label)
    await page.waitForTimeout(900)
    const layout = await page.evaluate(() => {
      const main = document.querySelector('main')
      return {
        overflow: (main?.scrollWidth ?? 0) - (main?.clientWidth ?? 0),
        viewport: window.innerWidth
      }
    })
    console.log(`1080 ${label}:`, JSON.stringify(layout))
    assert(layout.overflow <= 1, `${label} overflows at 1080 by ${layout.overflow}px`)
  }
  await nav('实例')
  await page.waitForTimeout(800)
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-cover-library-1080.png') })
  await page.getByRole('button', { name: `移除封面 ${active.name}`, exact: true }).click()
  await page.waitForTimeout(700)

  console.log('COVERS & BACKGROUND VERIFIED')
} finally {
  await app.close()
}
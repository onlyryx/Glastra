import path from 'node:path'
import { _electron as electron } from 'playwright'

const cwd = process.cwd()
const userData = path.join(cwd, 'artifacts', 'integration')
const env = Object.fromEntries(
  Object.entries(process.env).filter(([, value]) => value !== undefined)
)
env.GLASTRA_USER_DATA = userData
delete env.ELECTRON_RUN_AS_NODE

const app = await electron.launch({
  args: ['--no-sandbox', '--disable-gpu', '--lang=zh-CN', '.'],
  cwd,
  env
})

try {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(2000)

  const pages = [
    ['首页', 'home'],
    ['版本', 'versions'],
    ['实例', 'library'],
    ['发现', 'discover'],
    ['服务器', 'servers'],
    ['设置', 'settings']
  ]

  const measure = async (label) => {
    const info = await page.evaluate(() => {
      const main = document.querySelector('main')
      const sidebar = document.querySelector('aside')
      const title = document.querySelector('.page-title')
      const hero = document.querySelector('.hero-title')
      const heroSection = document.querySelector('section.hero-panel')
      const navItems = Array.from(document.querySelectorAll('.nav-item'))
      const activeIcon = document.querySelector('.nav-item[data-active="true"] .nav-icon')
      const inactiveIcon = document.querySelector('.nav-item[data-active="false"] .nav-icon')
      const rect = (node) => {
        if (!node) return null
        const r = node.getBoundingClientRect()
        return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }
      }
      const style = (node, prop) => (node ? getComputedStyle(node)[prop] : null)
      return {
        viewport: { w: window.innerWidth, h: window.innerHeight },
        main: { clientWidth: main?.clientWidth, scrollWidth: main?.scrollWidth, rect: rect(main) },
        sidebar: rect(sidebar),
        titleFont: title ? style(title, 'fontSize') : null,
        titleWeight: title ? style(title, 'fontWeight') : null,
        heroFont: hero ? style(hero, 'fontSize') : null,
        heroWeight: hero ? style(hero, 'fontWeight') : null,
        heroFontFamily: hero ? style(hero, 'fontFamily') : null,
        heroSection: rect(heroSection),
        navCount: navItems.length,
        navItemHeight: rect(navItems[0])?.h ?? null,
        activeIconBg: activeIcon ? style(activeIcon, 'backgroundImage') : null,
        activeIconColor: activeIcon ? style(activeIcon, 'color') : null,
        inactiveIconBg: inactiveIcon ? style(inactiveIcon, 'backgroundColor') : null,
        theme: document.documentElement.dataset.theme
      }
    })
    console.log(
      label,
      JSON.stringify({
        viewport: info.viewport,
        sidebar: info.sidebar?.w,
        title: `${info.titleFont}/${info.titleWeight}`,
        heroFont: info.heroFont,
        hero: info.heroSection,
        navItemH: info.navItemHeight,
        mainOverflow: (info.main.scrollWidth ?? 0) - (info.main.clientWidth ?? 0)
      })
    )
    return info
  }

  for (const [label, slug] of pages) {
    await page.locator('aside').getByRole('button', { name: label, exact: true }).click()
    await page.waitForTimeout(1100)
    const info = await measure(`${label}:`)
    if (info.sidebar?.w !== 264) throw new Error(`sidebar width should be 264, got ${info.sidebar?.w}`)
    const overflow = (info.main.scrollWidth ?? 0) - (info.main.clientWidth ?? 0)
    if (overflow > 1) throw new Error(`${label} has horizontal overflow of ${overflow}px`)
    if (slug === 'home' || slug === 'library' || slug === 'discover') {
      if (!(parseFloat(info.titleFont ?? '0') >= 30)) throw new Error(`${label} title too small: ${info.titleFont}`)
    }
    if (slug === 'home') {
      if (!(parseFloat(info.heroFont ?? '0') >= 38)) throw new Error(`hero title too small: ${info.heroFont}`)
      if (!(info.heroSection?.h >= 320)) throw new Error(`hero section too short: ${info.heroSection?.h}`)
    }
    if (info.navCount !== 6) throw new Error(`expected 6 nav items, got ${info.navCount}`)
    await page.screenshot({ path: path.join(cwd, 'artifacts', `ui-${slug}.png`) })
  }

  // Verify the nav icon tile styling (active pink gradient, inactive translucent).
  await page.locator('aside').getByRole('button', { name: '首页', exact: true }).click()
  await page.waitForTimeout(700)
  const icons = await page.evaluate(() => {
    const active = document.querySelector('.nav-item[data-active="true"] .nav-icon')
    const inactive = document.querySelector('.nav-item[data-active="false"] .nav-icon')
    return {
      activeBg: active ? getComputedStyle(active).backgroundImage : null,
      activeColor: active ? getComputedStyle(active).color : null,
      inactiveBg: inactive ? getComputedStyle(inactive).backgroundColor : null
    }
  })
  console.log('nav icons:', JSON.stringify(icons))
  if (!icons.activeBg?.includes('gradient')) throw new Error('active nav icon should use the pink gradient')
  if (!/rgb\(255,\s*255,\s*255\)/.test(icons.activeColor ?? '')) throw new Error('active nav icon should be white')

  // Dark theme must keep the new surfaces readable.
  await page.locator('aside').getByRole('button', { name: '设置', exact: true }).click()
  await page.waitForTimeout(800)
  const cards = page.locator('main button[aria-pressed]')
  if ((await cards.count()) === 2) {
    await cards.nth(1).click()
    await page.waitForTimeout(900)
    const dark = await page.evaluate(() => {
      const hero = document.querySelector('.hero-panel')
      const icon = document.querySelector('.nav-icon')
      return {
        theme: document.documentElement.dataset.theme,
        navIconBg: icon ? getComputedStyle(icon).backgroundColor : null,
        titleColor: getComputedStyle(document.querySelector('.page-title')).color
      }
    })
    console.log('dark:', JSON.stringify(dark))
    if (dark.theme !== 'dark') throw new Error('dark theme did not apply')
    await page.locator('aside').getByRole('button', { name: '首页', exact: true }).click()
    await page.waitForTimeout(900)
    await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-home-dark.png') })
    await page.locator('aside').getByRole('button', { name: '设置', exact: true }).click()
    await page.waitForTimeout(800)
    await page.locator('main button[aria-pressed]').nth(0).click()
    await page.waitForTimeout(800)
  }

  // Responsive check at the minimum window width.
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0]
    win.setSize(1080, 760)
  })
  await page.waitForTimeout(900)
  for (const [label, slug] of [
    ['首页', 'home'],
    ['版本', 'versions'],
    ['实例', 'library'],
    ['发现', 'discover'],
    ['服务器', 'servers'],
    ['设置', 'settings']
  ]) {
    await page.locator('aside').getByRole('button', { name: label, exact: true }).click()
    await page.waitForTimeout(900)
    const info = await page.evaluate(() => {
      const main = document.querySelector('main')
      const hero = document.querySelector('.hero-title')
      return {
        viewport: window.innerWidth,
        overflow: (main?.scrollWidth ?? 0) - (main?.clientWidth ?? 0),
        heroFont: hero ? getComputedStyle(hero).fontSize : null
      }
    })
    console.log(`1080 ${label}:`, JSON.stringify(info))
    if (info.overflow > 1) throw new Error(`${label} overflows at 1080 width by ${info.overflow}px`)
    await page.screenshot({ path: path.join(cwd, 'artifacts', `ui-${slug}-1080.png`) })
  }

  // Modal readability pass: the content dialog should fit at 1080 and have no micro text.
  await page.locator('aside').getByRole('button', { name: '实例', exact: true }).click()
  await page.waitForTimeout(900)
  await page.getByRole('button', { name: '内容 NeoForge 测试', exact: true }).click()
  await page.waitForSelector('[role="dialog"]', { timeout: 10000 })
  await page.waitForTimeout(1300)
  const dialogInfo = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]')
    if (!dialog) return null
    const rect = dialog.getBoundingClientRect()
    const tiny = Array.from(dialog.querySelectorAll('*')).filter((element) => {
      if (element.children.length > 0) return false
      const text = element.textContent?.trim()
      if (!text) return false
      return parseFloat(getComputedStyle(element).fontSize) < 10
    }).length
    return {
      w: Math.round(rect.width),
      h: Math.round(rect.height),
      overflowX: dialog.scrollWidth - dialog.clientWidth,
      tiny
    }
  })
  console.log('content dialog @1080:', JSON.stringify(dialogInfo))
  if (!dialogInfo) throw new Error('content dialog did not open')
  if (dialogInfo.overflowX > 1) throw new Error(`content dialog overflows horizontally by ${dialogInfo.overflowX}px`)
  if (dialogInfo.tiny > 0) throw new Error(`content dialog still has ${dialogInfo.tiny} text nodes below 10px`)
  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-content-dialog-1080.png') })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)

  console.log('UI REFRESH VERIFIED')
} finally {
  await app.close()
}
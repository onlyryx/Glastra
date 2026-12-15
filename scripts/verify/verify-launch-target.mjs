import path from 'node:path'
import fs from 'node:fs/promises'
import { _electron as electron } from 'playwright'

const cwd = process.cwd()
const userData = path.join(cwd, 'artifacts', 'integration')
const stateFile = path.join(userData, 'instances.json')
const initial = JSON.parse(await fs.readFile(stateFile, 'utf8'))
const initialActive = initial.instances.find((instance) => instance.id === initial.activeInstanceId) ?? initial.instances[0]

const env = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== undefined))
env.GLASTRA_USER_DATA = userData
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: ['--no-sandbox', '--disable-gpu', '--lang=zh-CN', '.'], cwd, env })

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

try {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(2200)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1320, 840))
  await page.waitForTimeout(900)
  const nav = (label) => page.locator('aside').getByRole('button', { name: label, exact: true }).click()

  const activeInstance = await page.evaluate((id) => {
    const read = async () => (await window.glastra.instances.get()).data
    return window.glastra.instances.get().then((result) => {
      const state = result.data
      return state.instances.find((instance) => instance.id === state.activeInstanceId)?.name ?? null
    })
  }, initialActive.id)
  console.log('initial active instance:', activeInstance)

  // Home should show an openable picker, not a link to the library.
  const trigger = page.locator('main button[aria-haspopup="menu"]')
  assert((await trigger.count()) === 1, 'launch target trigger missing on Home')
  assert((await trigger.getAttribute('aria-label')) === '选择启动目标', 'instance-mode trigger should say 选择启动目标')
  await trigger.click()
  const menu = page.locator('[role="menu"]')
  await menu.waitFor({ timeout: 5000 })
  const box = await menu.boundingBox()
  assert(box && box.y >= 0 && box.y + box.height <= 840 && box.x >= 0 && box.x + box.width <= 1320, `menu clipped: ${JSON.stringify(box)}`)
  assert((await page.locator('aside').getByRole('button', { name: '首页', exact: true }).getAttribute('aria-current')) === 'page', 'opening the picker should not navigate away from Home')
  console.log('instance-mode menu:', JSON.stringify({ x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height) }))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  assert((await page.locator('[role="menu"]').count()) === 0, 'Escape should close the picker')

  // 1. Selecting a version on the Versions page must become the Home launch target.
  await nav('版本')
  await page.waitForTimeout(900)
  await page.getByRole('button', { name: '选择 26.3', exact: true }).click()
  await page.waitForTimeout(1200)
  assert((await page.locator('aside').getByRole('button', { name: '首页', exact: true }).getAttribute('aria-current')) === 'page', 'selecting a version should land on Home')
  assert((await trigger.getAttribute('aria-label')) === '选择游戏版本', 'Home should switch to version mode after selecting a version')
  assert((await trigger.innerText()).includes('26.3'), 'Home trigger should show the selected version 26.3')
  const afterVersionPick = JSON.parse(await fs.readFile(stateFile, 'utf8'))
  assert(afterVersionPick.activeInstanceId === null, 'selecting a version should clear the active instance')
  console.log('version selected on Versions page -> Home shows 26.3, activeInstanceId=null')

  // 2. The Home picker itself must open (not navigate), fully on screen, and switch versions.
  await trigger.click()
  await menu.waitFor({ timeout: 5000 })
  const versionBox = await menu.boundingBox()
  assert(versionBox && versionBox.y >= 0 && versionBox.y + versionBox.height <= 840, `version menu clipped: ${JSON.stringify(versionBox)}`)
  const versionOptions = await menu.locator('[data-launch-target="version"]').count()
  assert(versionOptions >= 4, `expected version choices in menu, got ${versionOptions}`)
  // The menu scrolls internally (versions + instances). Wheel scrolling it
  // must not be mistaken for the page scrolling and close the menu.
  const scroller = menu.locator('.scroll-area')
  const scrollable = await scroller.evaluate((el) => el.scrollHeight > el.clientHeight + 4)
  if (scrollable) {
    await page.mouse.move(versionBox.x + versionBox.width / 2, versionBox.y + versionBox.height / 2)
    await page.mouse.wheel(0, 900)
    await page.waitForTimeout(450)
    assert((await page.locator('[role="menu"]').count()) === 1, 'scrolling inside the launch target menu must not close it')
    await scroller.evaluate((el) => {
      el.scrollTop = 0
    })
    await page.waitForTimeout(250)
    console.log('menu internal scroll verified (scrollable:', scrollable, ')')
  }
  const alternativeVersion = menu
    .locator('[data-launch-target="version"]:not([data-version-id="26.3"])')
    .first()
  const alternativeId = await alternativeVersion.getAttribute('data-version-id')
  assert(alternativeId && alternativeId !== '26.3', 'Home picker should offer another version besides 26.3')
  await alternativeVersion.click()
  await page.waitForTimeout(700)
  assert((await trigger.getAttribute('aria-label')) === '选择游戏版本', 'Home picker should stay in version mode after choosing a version')
  assert((await trigger.innerText()).includes(alternativeId), `choosing ${alternativeId} in the Home picker should update the trigger`)
  const afterHomePick = JSON.parse(await fs.readFile(stateFile, 'utf8'))
  assert(afterHomePick.activeInstanceId === null, 'picking a version on Home must keep the instance cleared')
  assert((await page.locator('[role="menu"]').count()) === 0, 'choosing an option should close the menu')
  console.log('Home version picker works:', JSON.stringify({ menuOptions: versionOptions, selected: alternativeId }))

  // 3. Plain-version mode must not break Discover — it falls back to the first instance.
  await nav('发现')
  await page.waitForTimeout(1200)
  const select = page.locator('main select')
  assert((await select.count()) === 1, 'Discover should show an instance selector even without an active instance')
  const selectValue = await select.inputValue()
  console.log('Discover selector value:', selectValue, 'expected fallback:', initial.instances[0].id, initial.instances[0].name)
  assert((await select.locator('option').count()) === initial.instances.length, 'Discover should list every instance')
  assert(selectValue === initial.instances[0].id, 'Discover should fall back to the first instance')
  console.log('Discover fallback instance:', initial.instances[0].name)

  // 4. Choosing an instance in the Home picker sets it active again.
  await nav('首页')
  await page.waitForTimeout(900)
  await trigger.click()
  await menu.waitFor({ timeout: 5000 })
  await menu
    .locator('[data-launch-target="instance"]')
    .filter({ hasText: initialActive.name })
    .first()
    .click()
  await page.waitForTimeout(900)
  assert((await trigger.innerText()).includes(initialActive.name), 'choosing an instance should update the trigger')
  assert((await trigger.getAttribute('aria-label')) === '选择启动目标', 'trigger should return to instance mode')
  const restored = JSON.parse(await fs.readFile(stateFile, 'utf8'))
  assert(restored.activeInstanceId === initialActive.id, 'active instance should be restored')
  console.log('instance selected from Home picker:', initialActive.name)

  await page.screenshot({ path: path.join(cwd, 'artifacts', 'ui-launch-target-home.png') })
  console.log('LAUNCH TARGET VERIFIED')
} finally {
  await app.close()
}

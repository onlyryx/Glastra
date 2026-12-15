import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtemp, mkdir } from 'node:fs/promises'
import path from 'node:path'

test('launch and capture Glastra foundation', async () => {
  const artifacts = path.join(process.cwd(), 'artifacts')
  await mkdir(artifacts, { recursive: true })
  const userData = await mkdtemp(path.join(artifacts, 'e2e-'))

  const env = Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)
  )
  env.GLASTRA_USER_DATA = userData
  delete env.ELECTRON_RUN_AS_NODE

  const app = await electron.launch({
    args: ['--no-sandbox', '--disable-gpu', '--lang=zh-CN', '.'],
    cwd: process.cwd(),
    env
  })

  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await expect(page).toHaveTitle('Glastra')
  await expect(page.getByText('Glastra', { exact: true }).first()).toBeVisible()
  await page.waitForTimeout(2500)
  await page.screenshot({ path: path.join(artifacts, 'home.png'), fullPage: false })

  await page.getByText('本地访客', { exact: true }).click()
  await expect(page.getByRole('heading', { name: '账户' })).toBeVisible()
  const nameInput = page.getByLabel('玩家名称')
  await nameInput.click()
  await page.keyboard.type('Steve', { delay: 300 })
  await expect(nameInput).toHaveValue('Steve')
  await expect(nameInput).toBeFocused()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText('Steve', { exact: true }).first()).toBeVisible()
  await page.screenshot({ path: path.join(artifacts, 'account.png'), fullPage: false })

  await page.getByRole('button', { name: '关闭对话框' }).click()
  await page.getByRole('button', { name: '最大化' }).click()
  await page.waitForTimeout(400)
  expect(await page.evaluate('window.glastra.window.isMaximized()')).toBe(true)
  await page.getByRole('button', { name: '还原' }).click()
  await page.waitForTimeout(400)
  expect(await page.evaluate('window.glastra.window.isMaximized()')).toBe(false)

  await page.locator('aside').getByRole('button', { name: '版本', exact: true }).click()
  await expect(page.getByRole('heading', { name: '版本' })).toBeVisible()
  await page.getByRole('button', { name: '选择 26.3' }).click()
  await expect(page.getByRole('button', { name: '启动游戏' })).toBeVisible()

  // Selecting a version must become the Home launch target, and the Home
  // trigger must open a picker in place instead of navigating to Instances.
  const launchTarget = page.locator('main button[aria-haspopup="menu"]')
  await expect(launchTarget).toHaveAttribute('aria-label', '选择游戏版本')
  await expect(launchTarget).toContainText('26.3')
  await launchTarget.click()
  await expect(page.getByRole('menu')).toBeVisible()
  await expect(
    page.getByRole('menu').locator('[data-launch-target="version"]').first()
  ).toBeVisible()
  await expect(
    page.locator('aside').getByRole('button', { name: '首页', exact: true })
  ).toHaveAttribute('aria-current', 'page')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toBeHidden()

  await app.close()
})

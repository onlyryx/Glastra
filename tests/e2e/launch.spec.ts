import { test, expect, _electron as electron } from '@playwright/test'
import path from 'node:path'
import { mkdir, readFile, rm } from 'node:fs/promises'

test('installs and launches Minecraft with an offline profile', async () => {
  test.setTimeout(6 * 60 * 1000)

  const userData = path.join(process.cwd(), 'artifacts', 'integration')
  await mkdir(userData, { recursive: true })
  await rm(path.join(userData, 'instances.json'), { force: true })

  const env = Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)
  )
  env.GLASTRA_USER_DATA = userData
  delete env.ELECTRON_RUN_AS_NODE

  const app = await electron.launch({
    args: ['--no-sandbox', '--disable-gpu', '.'],
    cwd: process.cwd(),
    env
  })

  try {
    const page = await app.firstWindow()
    await page.waitForLoadState('domcontentloaded')
    await expect(page).toHaveTitle('Glastra')
    await page.waitForTimeout(1500)

    const guest = page.getByText('本地访客', { exact: true })
    if (await guest.isVisible()) {
      await guest.click()
      await page.getByLabel('玩家名称').fill('TestPlayer')
      await page.getByRole('button', { name: '保存', exact: true }).click()
      await page.getByRole('button', { name: '完成' }).click()
    }

    await page.getByRole('button', { name: '启动游戏' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.getByRole('button', { name: '开始游戏' }).click()

    await expect(page.getByRole('heading', { name: '运行中' })).toBeVisible({
      timeout: 150_000
    })

    // Give the real game enough time to initialise its renderer and write logs.
    await page.waitForTimeout(20_000)
    const gameLog = await readFile(
      path.join(userData, 'minecraft', 'logs', 'latest.log'),
      'utf8'
    ).catch(() => '')
    console.log('--- Minecraft latest.log tail ---')
    console.log(gameLog.slice(-2500))
    expect(gameLog.length).toBeGreaterThan(0)

    await page.screenshot({
      path: path.join(process.cwd(), 'artifacts', 'launch-running.png'),
      fullPage: false
    })

    await page.getByRole('button', { name: '停止', exact: true }).click()
    await expect(page.getByRole('heading', { name: '已退出' })).toBeVisible({ timeout: 30_000 })
  } finally {
    await app.close()
  }
})

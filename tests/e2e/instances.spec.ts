import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtemp, mkdir } from 'node:fs/promises'
import path from 'node:path'

test('creates and deletes an isolated instance', async () => {
  const artifacts = path.join(process.cwd(), 'artifacts')
  await mkdir(artifacts, { recursive: true })
  const userData = await mkdtemp(path.join(artifacts, 'e2e-instances-'))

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

  try {
    const page = await app.firstWindow()
    await page.waitForLoadState('domcontentloaded')
    await expect(page).toHaveTitle('Glastra')
    await page.waitForTimeout(1800)

    await page.locator('aside').getByRole('button', { name: '实例', exact: true }).click()
    await expect(page.getByRole('heading', { name: '实例', exact: true })).toBeVisible()
    await expect(page.getByText('暂无实例', { exact: true })).toBeVisible()

    await page.getByRole('button', { name: '新建实例', exact: true }).first().click()
    await page.getByLabel('名称').fill('生存测试')
    await page.getByRole('button', { name: '创建', exact: true }).click()

    await expect(page.getByText('生存测试', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '启动', exact: true })).toBeVisible()

    await page.getByRole('button', { name: '删除 生存测试' }).click()
    await expect(page.getByRole('heading', { name: '删除实例' })).toBeVisible()
    await page.getByRole('dialog').getByRole('button', { name: '删除', exact: true }).click()

    await expect(page.getByText('暂无实例', { exact: true })).toBeVisible()
  } finally {
    await app.close()
  }
})

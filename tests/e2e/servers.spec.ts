import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtemp, mkdir } from 'node:fs/promises'
import path from 'node:path'

test('adds and removes a server entry', async () => {
  const artifacts = path.join(process.cwd(), 'artifacts')
  await mkdir(artifacts, { recursive: true })
  const userData = await mkdtemp(path.join(artifacts, 'e2e-servers-'))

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

    await page.locator('aside').getByRole('button', { name: '服务器', exact: true }).click()
    await expect(page.getByRole('heading', { name: '服务器', exact: true })).toBeVisible()
    await expect(page.getByText('暂无服务器', { exact: true })).toBeVisible()

    await page.getByRole('button', { name: '添加服务器', exact: true }).first().click()
    await page.getByLabel('名称').fill('测试服务器')
    await page.getByLabel('地址').fill('127.0.0.1:65500')
    await page.getByRole('button', { name: '保存', exact: true }).click()

    await expect(page.getByText('测试服务器', { exact: true })).toBeVisible()
    await expect(page.getByText('127.0.0.1:65500', { exact: true })).toBeVisible()

    await page.getByRole('button', { name: '删除 测试服务器' }).click()
    await expect(page.getByRole('heading', { name: '删除服务器' })).toBeVisible()
    await page.getByRole('dialog').getByRole('button', { name: '删除', exact: true }).click()

    await expect(page.getByText('暂无服务器', { exact: true })).toBeVisible()
  } finally {
    await app.close()
  }
})

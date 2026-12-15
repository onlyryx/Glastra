import { test, expect, _electron as electron } from '@playwright/test'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import path from 'node:path'

test('detects and switches to an official-style .minecraft folder', async () => {
  const artifacts = path.join(process.cwd(), 'artifacts')
  await mkdir(artifacts, { recursive: true })
  const fakeAppData = await mkdtemp(path.join(artifacts, 'e2e-appdata-'))
  const userData = await mkdtemp(path.join(artifacts, 'e2e-userdata-dir-'))
  const versionDir = path.join(fakeAppData, '.minecraft', 'versions', 'FakeVersion')

  await mkdir(versionDir, { recursive: true })
  await writeFile(path.join(versionDir, 'FakeVersion.json'), '{"id":"FakeVersion"}', 'utf8')
  await writeFile(path.join(versionDir, 'FakeVersion.jar'), 'fake', 'utf8')

  const env = Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)
  )
  env.APPDATA = fakeAppData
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

    await page.locator('aside').getByRole('button', { name: '设置', exact: true }).click()
    await expect(page.getByRole('heading', { name: '设置' })).toBeVisible()

    await page.getByRole('button', { name: '使用官方', exact: true }).click()
    await expect(page.getByText('官方', { exact: true })).toBeVisible()
    await expect(page.getByText('1 个版本', { exact: true })).toBeVisible()
    await expect(page.getByTitle(path.join(fakeAppData, '.minecraft'))).toBeVisible()
  } finally {
    await app.close()
  }
})

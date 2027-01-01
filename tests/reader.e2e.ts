// Self-contained product test. The database, keys and WebKit profile are disposable.
import { spawn } from 'node:child_process'
import { strict as assert } from 'node:assert'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { webkit, type Page } from 'playwright'
const folder = mkdtempSync(join(tmpdir(), 'reader-tests-'))
const port = process.env.TEST_PORT || '4268'
const origin = 'http://127.0.0.1:' + port
const server = spawn(process.execPath, ['--import', 'tsx', 'scripts/dev.ts', '--built'], {
  env: { ...process.env, READER_DATA: folder, PORT: port },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const errors: string[] = []
async function capture(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready)
  if (process.env.CAPTURES) await page.screenshot({ path: join(process.env.CAPTURES, name + '.png') })
}
try {
  for (let i = 0; i < 60; i++) {
    if (
      await fetch(origin + '/api/feed')
        .then((r) => r.ok)
        .catch(() => false)
    )
      break
    await new Promise((r) => setTimeout(r, 100))
  }
  const keys = JSON.parse(readFileSync(join(folder, 'keys.json'), 'utf8'))
  const browser = await webkit.launch()
  try {
    for (const [width, height] of [
      [390, 844],
      [1360, 890],
      [320, 568],
    ]) {
      const page = await browser.newPage({
        viewport: { width, height },
        isMobile: width < 600,
        hasTouch: width < 600,
        reducedMotion: 'reduce',
      })
      const posts: string[] = []
      page.setDefaultTimeout(4500)
      page.on('pageerror', (e) => {
        console.error(e.message)
        errors.push(e.message)
      })
      page.on('request', (r) => {
        if (r.url().endsWith('/api/impressions')) posts.push(r.postData()!)
      })
      await page.addInitScript(`
        Object.defineProperty(navigator,'share',{value:async data=>{
          document.body.dataset.shared=data.url
        }})
      `)
      await page.goto(origin + '/')
      const pageNow = page.locator('article[aria-current=true]')
      await pageNow.getByText(/From the ground/).waitFor()
      await capture(page, 'reader-' + width)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await pageNow.getByLabel('Like').click()
      assert.equal(await pageNow.getByLabel('Like').getAttribute('aria-pressed'), 'true')
      await pageNow.getByLabel('Share').click()
      await page.locator('body[data-shared]').waitFor()
      assert.equal(
        await page.locator('body').getAttribute('data-shared'),
        origin + '/f/0000000000000001',
      )
      assert.equal(posts.length, 0)
      await page.getByLabel('Dark mode').click()
      await capture(page, 'night-' + width)
      await page.getByLabel('Light mode').click()
      await page.getByRole('button', { name: 'Reading preferences' }).click()
      await page.getByLabel('Share reading activity').check()
      await page.getByRole('button', { name: 'Close' }).click()
      async function advance() {
        const from = page.url()
        for (let i = 0; i < 6 && page.url() === from; i++) {
          await page.keyboard.press('ArrowDown')
          await page.evaluate(
            () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
          )
        }
      }
      await advance()
      await page.waitForURL('**/f/*')
      const second = page.url()
      await page.keyboard.press('ArrowUp')
      await page.waitForURL('**/f/0000000000000001')
      await pageNow.getByText(/From the ground/).waitFor()
      assert.equal(await pageNow.getByLabel('Like').getAttribute('aria-pressed'), 'true')
      await advance()
      await page.waitForURL(second)
      assert(posts.length >= 3)
      await page.reload()
      await pageNow.waitFor()
      assert.equal(page.url(), second)
      await page.goto(origin + '/f/000000000000000f')
      await pageNow.getByText(/forgotten about the ferry/).waitFor()
      await capture(page, 'long-' + width)
      await page.keyboard.press('ArrowDown')
      await page.waitForFunction(() => document.querySelector('.pages')!.scrollTop > 0)
      assert.match(page.url(), /000f$/)
      // Keyboard navigation must stop at the end of the long article before advancing.
      for (let i = 0; i < 18; i++) {
        const remaining = await pageNow.evaluate((node) => {
          const parent = node.parentElement!
          return (
            (node as HTMLElement).offsetTop +
            (node as HTMLElement).offsetHeight -
            parent.clientHeight -
            parent.scrollTop
          )
        })
        if (remaining < 6) break
        await page.keyboard.press('ArrowDown')
        await page.evaluate(
          () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        )
        assert.match(page.url(), /000f$/)
      }
      assert(await pageNow.getByLabel('Like').isVisible())
      await page.keyboard.press('ArrowDown')
      await page.waitForFunction(() => !location.pathname.endsWith('000f'))
      await page.goto(origin + '/dashboard')
      await page.getByLabel('Dashboard token').fill(keys.analyst)
      await page.getByText('View dashboard', { exact: false }).click()
      await page.getByText('Lock dashboard').waitFor()
      await capture(page, 'activity-' + width)
      await page.getByText('Inspector', { exact: true }).click()
      await page.locator('.studio select').last().waitFor()
      await capture(page, 'inspector-' + width)
      await page.getByText('Lock dashboard').click()
      await page.getByLabel('Dashboard token').waitFor()
      await page.close()
      console.info('WebKit passed at ' + width + ' × ' + height)
    }
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
} finally {
  if (server.exitCode === null) {
    server.kill()
    await once(server, 'exit')
  }
  rmSync(folder, { recursive: true, force: true })
}

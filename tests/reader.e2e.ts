// Self-contained product test. The database, keys and WebKit profile are disposable.
import { spawn } from 'node:child_process'
import { strict as assert } from 'node:assert'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { webkit, type Page } from 'playwright'
import type { Feed } from '../src/types.ts'
import { openDatabase } from '../server/sqlite.ts'
import { publish } from '../server/storage.ts'
import { sample } from './sample.ts'
import { checkSwipes } from './swipe.ts'
const folder = mkdtempSync(join(tmpdir(), 'reader-tests-'))
const port = process.env.TEST_PORT || '4268'
const origin = 'http://127.0.0.1:' + port
const db = openDatabase(join(folder, 'reader.sqlite'))
const links: string[] = []
for (const [i, text] of sample.entries()) {
  const row = await publish({ db }, crypto.randomUUID(), text, 0, i === 0 ? '2024-02-29' : undefined)
  assert(row)
  links.push(origin + '/f/' + row.id)
  await db.run(
    'UPDATE fragments SET publishedAt=? WHERE id=?',
    Date.UTC(2026, 11, 18 - i * 3, 12),
    row.id,
  )
}
db.close()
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
    // Expected space above and below the reading window, in CSS pixels.
    for (const [width, height, margin] of [
      [390, 844, 169],
      [1360, 890, 178],
      [320, 568, 93],
      [375, 667, 133],
      [640, 830, 166],
    ]) {
      const page = await browser.newPage({
        viewport: { width, height },
        timezoneId: width < 600 ? 'America/Los_Angeles' : 'Pacific/Kiritimati',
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
      await page.goto(origin + '/f/000000000000000c')
      await page.waitForURL(origin + '/')
      const pageNow = page.locator('article[aria-current=true]')
      await pageNow.getByText(/From the ground/).waitFor()
      await capture(page, 'reader-' + width)
      const prose = pageNow.locator('.prose')
      const paragraphs = prose.locator('p')
      assert.equal(await prose.textContent(), sample[0])
      assert.equal(await paragraphs.count(), 3)
      assert.match(await paragraphs.nth(1).innerText(), /  The first time I flew/)
      const [single, blank] = await paragraphs.evaluateAll((nodes) => {
        const em = parseFloat(getComputedStyle(nodes[0]).fontSize)
        const [first, second, third] = nodes.map((node) => node.getBoundingClientRect())
        return [(second.top - first.bottom) / em, (third.top - second.bottom) / em]
      })
      assert(single >= 0.3, 'a single newline should separate paragraphs')
      assert(blank >= single + 0.15, 'a blank line should provide extra spacing')
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await page.getByLabel('Like', { exact: true }).click()
      assert.equal(await page.getByLabel('Like', { exact: true }).getAttribute('aria-pressed'), 'true')
      await page.getByLabel('Share', { exact: true }).click()
      await page.locator('body[data-shared]').waitFor()
      assert.equal(await page.locator('body').getAttribute('data-shared'), links[0])
      assert(posts.length > 0)
      assert.equal(JSON.parse(posts[0]).experiment, 'reading-v2')
      assert.equal(JSON.parse(posts[0]).sequence, 1)
      assert.equal(JSON.parse(posts[0]).liked, false)
      assert.equal(JSON.parse(posts[0]).shared, false)
      assert.equal(
        await page
          .locator('article svg, article img, .landscape, .choice, input[type=checkbox]')
          .count(),
        0,
      )
      const date = page.locator('time')
      assert.equal(await date.textContent(), 'February 29, 2024')
      assert.equal(await date.getAttribute('datetime'), '2024-02-29')
      const dateBox = (await date.boundingBox())!
      assert(dateBox.x <= 48 && dateBox.y <= 48 && dateBox.height < 20)
      assert.equal(await date.textContent(), await pageNow.getAttribute('aria-label'))
      const initialDate = await date.textContent()
      const actions = page.locator('.actions')
      const box = (await actions.boundingBox())!
      assert(box.x > width / 2 && box.y >= height - 78)
      assert(box.y + box.height <= height && box.x + box.width <= width)
      assert.equal(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight), true)
      const settings = page.getByRole('button', { name: 'Reading preferences' })
      await settings.click()
      assert.equal(await page.getByText(/Share reading activity|No thanks/).count(), 0)
      await page.getByLabel('Dark mode').click()
      await page.getByRole('button', { name: 'Close' }).click()
      await capture(page, 'night-' + width)
      await settings.click()
      await page.getByLabel('Light mode').click()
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
      await page.waitForFunction(
        (old) => document.querySelector('time')?.textContent !== old,
        initialDate,
      )
      assert.equal(await date.textContent(), await pageNow.getAttribute('aria-label'))
      assert.equal(await page.getByLabel('Like', { exact: true }).getAttribute('aria-pressed'), 'false')
      assert.equal(await page.getByText(/Share reading activity|No thanks/).count(), 0)
      await page.getByLabel('Share', { exact: true }).click()
      assert.equal(await page.locator('body').getAttribute('data-shared'), second)
      await page.keyboard.press('ArrowUp')
      await page.waitForURL(links[0])
      await pageNow.getByText(/From the ground/).waitFor()
      assert.equal(await page.getByLabel('Like', { exact: true }).getAttribute('aria-pressed'), 'true')
      await advance()
      await page.waitForURL(second)
      assert(posts.length >= 3)
      await page.reload()
      await pageNow.waitFor()
      assert.equal(page.url(), second)
      await page.goto(links.at(-1)!)
      await pageNow.getByText(/forgotten about the ferry/).waitFor()
      const frame = (await page.locator('.pages').boundingBox())!
      const bottomMargin = height - frame.y - frame.height
      assert(Math.abs(frame.y - margin) <= 1, 'vertical margins should adapt to viewport height')
      assert(Math.abs(frame.y - bottomMargin) <= 1, 'the reading area should stay centered')
      const more = page.getByRole('button', { name: 'Keep reading' })
      await more.waitFor()
      await capture(page, 'long-' + width)
      await settings.click()
      await page.getByRole('button', { name: 'Large' }).click()
      await page.getByRole('button', { name: 'Close' }).click()
      assert(
        await pageNow
          .locator('.prose')
          .evaluate(
            (node) =>
              node.getBoundingClientRect().top >=
              document.querySelector('.pages')!.getBoundingClientRect().top,
          ),
      )
      // A recommendation may already have selected this deep link at position two.
      // In that case WebKit restores its feed offset when navigating to the same URL.
      const feedTop = await pageNow.evaluate((node) => (node as HTMLElement).offsetTop)
      assert.equal(await page.locator('.pages').evaluate((node) => node.scrollTop), feedTop)
      await more.click()
      await page.waitForFunction(
        () => document.querySelector('article[aria-current=true]')!.scrollTop > 0,
      )
      assert.equal(await page.locator('.pages').evaluate((node) => node.scrollTop), feedTop)
      assert.deepEqual(await actions.boundingBox(), box)
      assert.deepEqual(await date.boundingBox(), dateBox)
      assert.equal(page.url(), links.at(-1))
      const fraction = () =>
        pageNow.evaluate(async (node) => {
          await document.fonts.ready
          return node.scrollTop / (node.scrollHeight - node.clientHeight)
        })
      const beforeReload = await fraction()
      await page.reload()
      await pageNow.getByText(/forgotten about the ferry/).waitFor()
      const afterReload = await fraction()
      assert(
        afterReload > 0 && Math.abs(beforeReload - afterReload) < 0.025,
        'long piece position changed from ' + beforeReload + ' to ' + afterReload,
      )
      // Keyboard navigation must stop at the end of the long article before advancing.
      for (let i = 0; i < 32; i++) {
        const remaining = await pageNow.evaluate(
          (node) => node.scrollHeight - node.clientHeight - node.scrollTop,
        )
        if (remaining <= 2) break
        await page.keyboard.press('ArrowDown')
        await page.evaluate(
          () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        )
        assert.equal(page.url(), links.at(-1))
      }
      assert(await page.getByLabel('Like', { exact: true }).isVisible())
      assert(
        await pageNow
          .locator('.prose')
          .evaluate(
            (node) =>
              node.getBoundingClientRect().bottom <=
              document.querySelector('.pages')!.getBoundingClientRect().bottom,
          ),
      )
      await page.getByRole('button', { name: 'Next fragment' }).waitFor()
      assert.equal(await more.count(), 0)
      await capture(page, 'last-line-' + width)
      await page.keyboard.press('ArrowDown')
      await page.waitForFunction((url) => location.href !== url, links.at(-1)!)
      assert(posts.some((body) => JSON.parse(body).shared && JSON.parse(body).liked))
      const report = await fetch(origin + '/api/admin/metrics?days=7', {
        headers: { Authorization: 'Bearer ' + keys.analyst },
      })
      assert(report.ok && (await report.json()).total.likes > 0)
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
    // Two short pieces make the order deterministic and each arrow changes articles.
    {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'reduce',
      })
      page.setDefaultTimeout(4500)
      const first = links[1]
      const second = links[3]
      const revised = sample[3] + ' A second look.'
      let edited = false
      await page.route(origin + '/api/feed', async (route) => {
        const response = await route.fetch()
        const feed = (await response.json()) as Feed
        feed.fragments = feed.fragments.filter((f) => [first, second].includes(origin + '/f/' + f.id))
        if (edited) {
          feed.catalog += '-edited'
          const piece = feed.fragments.find((f) => origin + '/f/' + f.id === second)!
          piece.revision++
          piece.text = revised
        }
        await route.fulfill({ response, json: feed })
      })
      await page.goto(first)
      const current = (text: string) =>
        page.locator('article[aria-current=true] .prose').filter({ hasText: text }).textContent()
      const like = page.getByLabel('Like', { exact: true })
      await like.click()
      await page.keyboard.press('ArrowDown')
      await page.waitForURL(second)
      assert.equal(await current(sample[3]), sample[3])
      edited = true
      for (const loseState of [false, true]) {
        if (loseState) await page.addInitScript(() => history.replaceState(null, ''))
        await page.reload()
        assert.equal(await current(revised), revised)
        assert.equal(page.url(), second)
        await page.keyboard.press('ArrowUp')
        await page.waitForURL(first)
        assert.equal(await current(sample[1]), sample[1])
        assert.equal(await like.getAttribute('aria-pressed'), 'true')
        await page.keyboard.press('ArrowDown')
        await page.waitForURL(second)
        assert.equal(await current(revised), revised)
      }
      // Reloading from the first page must retain the second, even though both are seen.
      await page.keyboard.press('ArrowUp')
      await page.waitForURL(first)
      await page.reload()
      assert.equal(await current(sample[1]), sample[1])
      await page.keyboard.press('ArrowDown')
      await page.waitForURL(second)
      assert.equal(await current(revised), revised)
      await page.getByRole('button', { name: 'Reading preferences' }).click()
      await page.getByRole('button', { name: 'Reset reading history' }).click()
      await page.getByRole('button', { name: 'Clear likes and history' }).click()
      await page.waitForURL(origin + '/')
      await page.locator('article[aria-current=true]').waitFor()
      assert.equal(await like.getAttribute('aria-pressed'), 'false')
      assert.equal(await page.locator('article').count(), 2)
      assert.equal(await page.locator('.pages').evaluate((node) => node.scrollTop), 0)
      await page.close()
    }
    for (const signal of ['refusal', 'gpc']) {
      const page = await browser.newPage({ reducedMotion: 'reduce' })
      page.setDefaultTimeout(4500)
      await page.addInitScript((signal) => {
        if (signal === 'gpc') Object.defineProperty(navigator, 'globalPrivacyControl', { value: true })
        else localStorage.setItem('fragments.preferences.1', JSON.stringify({ consent: 'no' }))
      }, signal)
      const attempts: string[] = []
      page.on('request', (r) => {
        if (r.url().endsWith('/api/impressions')) attempts.push(r.url())
      })
      await page.goto(origin + '/')
      await page.getByLabel('Like', { exact: true }).click()
      await page.getByLabel('Scroll down').click()
      await page.waitForURL('**/f/*')
      await page.close()
      assert.deepEqual(attempts, [])
    }
    assert.deepEqual(errors, [])
    await checkSwipes(origin, links)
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

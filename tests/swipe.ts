import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { sample } from './sample.ts'

export async function checkSwipes(origin: string, links: string[]) {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    })
    page.setDefaultTimeout(4500)
    const long = links.at(-1)!
    const short = links[1]
    // Keep a single short successor so a reverse swipe always starts at its top.
    await page.route(origin + '/api/feed', async (route) => {
      const response = await route.fetch()
      const feed = await response.json()
      feed.fragments = feed.fragments.filter(({ id }: { id: string }) =>
        [long, short].includes(origin + '/f/' + id),
      )
      await route.fulfill({ response, json: feed })
    })
    await page.goto(long)
    const current = page.locator('article[aria-current=true] .prose')
    assert.equal(await current.textContent(), sample.at(-1))
    await page.evaluate(() => document.fonts.ready)
    const box = (await page.locator('.pages').boundingBox())!
    const cdp = await page.context().newCDPSession(page)
    const x = box.x + box.width / 2
    // Measure real text movement until the compositor settles, including fling and snap.
    const remaining = () =>
      page.evaluate(async () => {
        const viewport = document.querySelector('.pages')!.getBoundingClientRect()
        let last = Infinity,
          stable = 0
        for (let i = 0; i < 180; i++) {
          await new Promise(requestAnimationFrame)
          const prose = document.querySelector('article[aria-current=true] .prose')
          if (!prose) throw Error('Swipe passed the end of the test feed')
          const bottom = prose.getBoundingClientRect().bottom - viewport.bottom
          stable = Math.abs(bottom - last) < 0.5 ? stable + 1 : 0
          if (stable >= 6) return bottom
          last = bottom
        }
        throw Error('Touch scrolling did not settle')
      })
    async function swipe(distance: number, fling = false) {
      const steps = fling ? 5 : 14
      for (let i = 0; i <= steps; i++) {
        const fraction = fling ? i / steps : 1 - (1 - i / steps) ** 3
        const y = box.y + box.height / 2 + distance * (0.5 - fraction)
        await cdp.send('Input.dispatchTouchEvent', {
          type: i ? 'touchMove' : 'touchStart',
          touchPoints: [{ x, y, id: 1 }],
        })
        if (i < steps) await page.evaluate(() => new Promise(requestAnimationFrame))
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      return remaining()
    }

    let below = await remaining()
    assert(below > box.height / 2, 'the opening text must overflow')
    for (let i = 0; i < 12 && below > box.height * 0.45; i++) {
      const after = await swipe(Math.min(box.height * 0.54, below - box.height * 0.24))
      assert.equal(page.url(), long)
      assert(after < below - 20, 'a swipe must scroll within the long piece')
      below = after
    }
    assert(below > 35 && below <= box.height * 0.45, 'leave several lines below the fold')
    const end = await swipe(box.height * 0.74, true)
    assert.equal(page.url(), long, 'a fling must stop at the last lines')
    assert(end >= -35 && end <= 2, 'the end should sit inside the reading window')
    await swipe(box.height * 0.7)
    assert.equal(page.url(), short, 'a fresh swipe should advance one fragment')
    assert.equal(await current.textContent(), sample[1])
    const back = await swipe(-box.height * 0.7)
    assert.equal(page.url(), long)
    assert.equal(await current.textContent(), sample.at(-1))
    assert(back >= -35 && back <= 2, 'reverse navigation should return to the last lines')
    console.info('Chromium touch swipes passed')
  } finally {
    await browser.close()
  }
}

import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { ALGORITHM_VERSION } from '../src/recommend.ts'
import {
  assign,
  Attention,
  load,
  readPreferences,
  reset,
  save,
  settingsKey,
  Trail,
} from '../src/reading.ts'
import type { Feed, Impression } from '../src/types.ts'

const [a, b, c] = ['a'.repeat(16), 'b'.repeat(16), 'c'.repeat(16)]
function collection(lengths = [45, 30, 5]): Feed {
  const strong = { subject: 1, theme: 1, tone: 0.9, style: 0.9, length: 0.2 }
  return {
    fragments: lengths.map((words, i) => ({
      id: [a, b, c][i],
      revision: i + 1,
      text: 'Unsent text ' + i,
      words,
      publishedAt: 100 - i,
      updatedAt: 200,
    })),
    index: { [a]: { [c]: strong }, [b]: {}, [c]: { [a]: strong } },
    catalog: 'catalog-one',
    experiment: 'first',
    controlPercent: 0,
  }
}

// The production class uses synchronous browser state and sends checkpoint snapshots.
// Capture only these interfaces. No external network or storage access in these tests.
function browser(t: TestContext, pathname = '/') {
  const values = new Map<string, string>()
  const calls: Array<{ url: string; init: RequestInit; body: Impression }> = []
  const location = {
    pathname,
    reloads: 0,
    reload() {
      this.reloads++
    },
  }
  const history = {
    state: null as unknown,
    replaceState(state: unknown, _: string, path: string) {
      this.state = structuredClone(state)
      location.pathname = path
    },
  }
  const storage = {
    disabled: false,
    getItem(key: string) {
      if (this.disabled) throw new Error('Storage blocked')
      return values.get(key) ?? null
    },
    setItem(key: string, value: string) {
      if (this.disabled) throw new Error('Storage blocked')
      values.set(key, value)
    },
    removeItem(key: string) {
      values.delete(key)
    },
  }
  const globals = {
    navigator: { globalPrivacyControl: false },
    matchMedia: () => ({ matches: true }),
    localStorage: storage,
    location,
    window: { history, location },
    fetch(url: string, init: RequestInit) {
      calls.push({ url, init, body: JSON.parse(String(init.body)) })
      return Promise.resolve(new Response(null, { status: 204 }))
    },
  }
  for (const [name, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { configurable: true, value })
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous)
      else Reflect.deleteProperty(globalThis, name)
    })
  }
  return {
    values,
    calls,
    history,
    location,
    storage,
    privacy: globals.navigator,
    last: () => calls.at(-1)!.body,
  }
}

function dwell(attention: Attention, ms: number, start = 0, end = 1) {
  const t = 100
  attention.lastMovement = t
  attention.sample(t, true, start, end)
  for (let elapsed = 1000; elapsed < ms; elapsed += 1000) attention.sample(t + elapsed, true, start, end)
  attention.sample(t + ms, true, start, end)
}

test('attention measures union of visible intervals, pauses in the background, and caps long gaps', () => {
  const watch = new Attention()
  watch.sample(100, true, 0, 0.5)
  watch.sample(500, true, 0.25, 0.75)
  watch.sample(900, true, 0.25, 0.75)
  assert.equal(watch.coverage, 0.75)
  assert.equal(watch.activeMs, 800)
  watch.sample(1000, false, 0, 1)
  watch.sample(10000, true, 0, 0.25)
  assert.equal(watch.activeMs, 800)
  assert.equal(watch.coverage, 0.75)
  watch.sample(15000, true, 0.75, 1)
  assert.equal(watch.activeMs, 2300)
  assert.equal(watch.coverage, 1)
  watch.sample(70000, true, 0, 1)
  assert.equal(watch.activeMs, 2300, 'idle time is excluded')
  watch.lastMovement = 71000
  watch.sample(71000, true, 0, 1)
  assert.equal(watch.activeMs, 2300, 'resuming from idle starts a fresh interval')
  watch.sample(72000, true, 1, 1)
  watch.sample(73000, true, 0, 1)
  assert.equal(watch.activeMs, 2300, 'an offscreen interval is never credited on return')
  watch.sample(73400, true, 0, 1)
  assert.equal(watch.activeMs, 2700)
})

test('completion needs sufficient time and coverage while one-line reads have little weight', () => {
  const incomplete = new Attention()
  dwell(incomplete, 20000, 0, 0.89)
  assert.equal(incomplete.evaluate(30, 225).completed, false)
  const atBoundary = new Attention()
  dwell(atBoundary, 5200, 0, 0.9)
  assert.equal(atBoundary.evaluate(30, 225).completed, true)
  assert.equal(atBoundary.evaluate(30, 150).completed, false)
  assert.equal(atBoundary.evaluate(90, 225).completed, false)
  const glance = new Attention()
  dwell(glance, 1500)
  assert.equal(glance.evaluate(3, 225).completed, false)
  glance.sample(1800, true, 0, 1)
  assert.equal(glance.evaluate(3, 225).completed, true)
  assert.ok(glance.evaluate(3, 225).engagement <= 0.1)
})

test('experiment assignment stays stable across sessions and honors control endpoints', (t) => {
  browser(t)
  const feed = collection()
  assert.equal(assign(a, feed), 'personalized')
  assert.equal(assign(a, { ...feed, controlPercent: 100 }), 'semantic')
  feed.controlPercent = 50
  const first = new Trail(feed)
  const later = new Trail(feed)
  assert.equal(later.readerId, first.readerId)
  assert.equal(later.variant, first.variant)
  assert.notEqual(later.sessionId, first.sessionId)
  const variants = Array.from({ length: 40 }, (_, i) => assign(String(i), feed))
  assert.deepEqual(new Set(variants), new Set(['semantic', 'personalized']))
})

test('earlier explicit refusal survives appearance changes, reload and a history reset', (t) => {
  const { calls } = browser(t)
  save(settingsKey, { consent: 'no', dark: false, size: 0 })
  const prefs = readPreferences()
  assert.deepEqual(prefs, { dark: false, size: 0, consent: 'no' })
  save(settingsKey, { ...prefs, size: 2, dark: true })
  assert.deepEqual(readPreferences(), { dark: true, size: 2, consent: 'no' })
  const trail = new Trail(collection())
  trail.enter(0)
  trail.act('like')
  assert.equal(trail.next?.id, c)
  assert.equal(trail.next?.anchor, a)
  trail.act('share')
  dwell(trail.current!.attention, 15000)
  trail.finish(true)
  const later = new Trail(collection())
  assert.equal(later.history[a].liked, true)
  assert.equal(later.history[a].shared, true)
  assert.equal(later.history[a].reads, 1)
  later.enter(0)
  reset()
  new Trail(collection()).enter(0)
  assert.equal(calls.length, 0)
})

test('new and previously undecided visitors report only new impressions, without uploading history', (t) => {
  const { calls, last } = browser(t)
  assert.deepEqual(readPreferences(), { size: 1, dark: true })
  save(settingsKey, { consent: 'unknown', size: 2, dark: false })
  assert.deepEqual(readPreferences(), { size: 2, dark: false })
  save('fragments.readings.1', {
    history: {
      [a]: { liked: true, shared: true, reads: 1, views: 1, lastSeen: 1000, skips: 0, engagement: 1 },
    },
    paces: [210],
  })
  const trail = new Trail(collection())
  assert.equal(calls.length, 0)
  assert.equal(trail.history[a].liked, true)
  trail.enter(0)
  assert.equal(calls.length, 1)
  assert.notEqual(last().id, a)
  assert.equal(last().sequence, 1)
  assert.equal(last().activeMs, 0)
  assert.equal(last().coverage, 0)
  assert.equal(last().liked, false)
  assert.equal(last().shared, false)
  assert.ok(!('history' in last()))
})

test('Global Privacy Control silently suppresses activity even for a previously participating reader', (t) => {
  const { privacy, calls } = browser(t)
  save(settingsKey, { consent: 'yes' })
  privacy.globalPrivacyControl = true
  const trail = new Trail(collection())
  trail.enter(0)
  trail.act('like')
  trail.enter(1)
  assert.equal(trail.current!.pick.id, c)
  assert.equal(calls.length, 0)
  privacy.globalPrivacyControl = false
  trail.finish(true)
  assert.equal(calls.length, 0, 'the same session cannot backfill its history')
  const fresh = new Trail(collection())
  fresh.enter(fresh.initial)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].body.sessionId, fresh.sessionId)
})

test('privacy changes stop pending sends and prevent later checkpoints in the same session', (t) => {
  const { calls, privacy } = browser(t)
  const trail = new Trail(collection())
  trail.enter(0)
  assert.equal(calls.length, 1)
  privacy.globalPrivacyControl = true
  trail.act('share')
  assert.equal(calls[0].init.signal!.aborted, true)
  privacy.globalPrivacyControl = false
  trail.enter(1)
  assert.equal(calls.length, 1)
})

test('default checkpoints share a stable key, ordered sequence, rank context and no fragment text', (t) => {
  const { calls, last } = browser(t)
  const feed = collection()
  const trail = new Trail(feed)
  assert.equal(calls.length, 0, 'planning or preloading is not a view')
  trail.enter(0)
  trail.enter(0)
  assert.equal(calls.length, 1)
  const first = last()
  assert.equal(first.reason, 'latest')
  assert.equal(first.position, 1)
  assert.equal(first.revision, 1)
  assert.equal(first.sessionId, trail.sessionId)
  assert.equal(first.readerId, trail.readerId)
  assert.equal(first.catalog, feed.catalog)
  assert.equal(first.algorithm, ALGORITHM_VERSION)
  assert.equal(first.experiment, feed.experiment)
  assert.equal(first.variant, 'personalized')
  trail.act('like')
  assert.equal(last().liked, true)
  trail.act('like')
  assert.equal(last().liked, false)
  trail.act('share')
  assert.equal(last().shared, true)
  trail.act('like')
  trail.enter(1)
  for (const [i, call] of calls.slice(0, -1).entries()) {
    assert.equal(call.url, '/api/impressions')
    assert.equal(call.init.method, 'POST')
    assert.equal(call.init.keepalive, true)
    assert.ok(!String(call.init.body).includes('Unsent text'))
    assert.equal(call.body.impressionId, first.impressionId)
    assert.equal(call.body.sequence, i + 1)
  }
  const second = last()
  assert.notEqual(second.impressionId, first.impressionId)
  assert.equal(second.sequence, 1)
  assert.equal(second.position, 2)
  assert.equal(second.id, c)
  assert.equal(second.anchor, a)
  assert.deepEqual(second.scores, feed.index[c][a])
  assert.equal(second.liked, false)
  assert.equal(second.shared, false)
})

test('backscroll and reload retain pinned order, then a deliberate restart permits rereads', (t) => {
  const { location } = browser(t)
  const feed = collection()
  const trail = new Trail(feed)
  trail.enter(0)
  trail.act('like')
  trail.enter(1)
  trail.enter(2)
  assert.deepEqual(
    trail.pages.map((p) => p.id),
    [a, c, b],
  )
  assert.equal(trail.next, undefined)
  trail.enter(0)
  trail.act('like')
  trail.enter(1)
  assert.equal(location.pathname, '/f/' + c)
  assert.deepEqual(
    trail.pages.map((p) => p.id),
    [a, c, b],
  )
  const restored = new Trail(feed)
  assert.equal(restored.initial, 1)
  assert.deepEqual(
    restored.pages.map((p) => p.id),
    [a, c, b],
  )
  assert.equal(Boolean(restored.next), false)
  restored.restart()
  assert.ok(restored.next, 'a complete restart plans a new unread tail immediately')
  restored.enter(0)
  assert.equal(restored.pages.length, 1)
  assert.ok(restored.next)
  assert.notEqual(restored.pages[0].id, restored.next!.id)
})

test('refresh keeps the active piece and both neighbors across catalog edits', (t) => {
  const { history } = browser(t, '/f/' + b)
  const feed = collection()
  history.state = { catalog: 'previous', ids: [a, 'd'.repeat(16), b, c], index: 2 }
  const after = new Trail(feed)
  assert.deepEqual(
    after.pages.map((p) => p.id),
    [a, b, c],
  )
  assert.equal(after.initial, 1)
  after.enter(after.initial)
  assert.equal(after.current?.fragment.revision, 2)
  assert.equal(after.next, undefined)
})

test('refresh preserves a Read again pass even when every entry was seen', (t) => {
  browser(t)
  const feed = collection()
  const before = new Trail(feed)
  for (let n = 0; n < 3; n++) before.enter(n)
  before.restart()
  before.enter(0)
  const after = new Trail(feed)
  assert.equal(after.pages[0].id, before.pages[0].id)
  assert.ok(after.next)
})

test('recover an older collapsed trail from last views, without treating a fresh link as a reload', (t) => {
  const { history } = browser(t, '/f/' + c)
  const feed = collection()
  save('fragments.readings.1', {
    history: {
      [a]: { views: 1, lastSeen: 200 },
      [b]: { views: 1, lastSeen: 100 },
      [c]: { views: 2, lastSeen: 300 },
    },
  })
  assert.deepEqual(
    new Trail(feed).pages.map((p) => p.id),
    [c],
  )
  history.state = { catalog: feed.catalog, ids: [c], index: 0 }
  const recovered = new Trail(feed)
  assert.deepEqual(
    recovered.pages.map((p) => p.id),
    [b, a, c],
  )
  assert.equal(recovered.initial, 2)
  assert.equal(recovered.next, undefined)
})

test('shared links open the requested revision, stale catalog history cannot resurrect a removed link', (t) => {
  browser(t, '/f/' + b)
  const feed = collection()
  const trail = new Trail(feed)
  assert.equal(trail.pages[0].id, b)
  assert.equal(trail.pages[0].reason, 'direct')
  trail.enter(0)
  const changed = new Trail({ ...feed, catalog: 'catalog-two', fragments: [feed.fragments[0]] })
  assert.equal(changed.missing, true)
  assert.deepEqual(changed.pages, [])
  assert.equal(changed.history[b], undefined)
})

test('only quick onward passes over substantial, unliked pieces count as skips, within this session', (t) => {
  const { last } = browser(t)
  const trail = new Trail(collection())
  trail.enter(0)
  trail.finish(false)
  assert.equal(last().skipped, false, 'closing a tab gives no skip evidence')
  trail.enter(0)
  trail.finish(true)
  assert.equal(last().skipped, true)
  assert.equal(trail.history[a].skips, 1)
  trail.enter(0)
  trail.act('like')
  trail.finish(true)
  assert.equal(last().skipped, false)
  trail.enter(1)
  assert.equal(trail.current!.fragment.words, 5)
  trail.finish(true)
  assert.equal(last().skipped, false)
  assert.equal(new Trail(collection()).history[a].skips, 0)
})

test('completion counted once per impression and reread only after another qualified read', (t) => {
  const { last } = browser(t)
  const trail = new Trail(collection())
  trail.enter(0)
  dwell(trail.current!.attention, 12000)
  trail.checkpoint()
  trail.checkpoint()
  assert.equal(trail.history[a].reads, 1)
  assert.equal(last().reread, false)
  trail.enter(1)
  assert.deepEqual(trail.paces, [225])
  trail.enter(0)
  assert.equal(last().reread, false)
  dwell(trail.current!.attention, 10000)
  trail.finish(true)
  assert.equal(last().reread, true)
  assert.equal(last().completed, true)
  assert.equal(trail.history[a].reads, 2)
  assert.deepEqual(trail.paces, [225, 270])
})

test('pace calibration needs five credible observations and ignores implausibly slow reading', (t) => {
  const { last } = browser(t)
  const trail = new Trail(collection())
  trail.paces = [400, 400, 400, 400]
  trail.enter(0)
  dwell(trail.current!.attention, 6000)
  trail.finish(true)
  assert.equal(last().completed, false)
  trail.paces.push(400)
  trail.enter(0)
  dwell(trail.current!.attention, 6000)
  trail.finish(true)
  assert.equal(last().completed, true)
  assert.equal(trail.paces.at(-1), 450)
  const accepted = trail.paces.length
  trail.enter(0)
  dwell(trail.current!.attention, 40000)
  trail.finish(true)
  assert.equal(trail.paces.length, accepted)
})

test('temporarily unavailable analytics do not interfere with local navigation or likes', async (t) => {
  browser(t)
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    value: () => Promise.reject(new TypeError('offline')),
  })
  const trail = new Trail(collection())
  trail.enter(0)
  trail.act('like')
  trail.enter(1)
  await Promise.resolve()
  assert.equal(trail.history[a].liked, true)
  assert.equal(trail.current?.pick.id, c)
})

test('corrupt or blocked storage leaves a usable in-memory feed', (t) => {
  const { values, storage, calls } = browser(t)
  values.set(settingsKey, '{')
  assert.equal(load(settingsKey, 'default'), 'default')
  assert.deepEqual(readPreferences(), { size: 1, dark: true })
  storage.disabled = true
  const trail = new Trail(collection())
  trail.enter(0)
  trail.act('like')
  trail.enter(1)
  assert.equal(trail.current?.pick.id, c)
  assert.equal(trail.history[a].liked, true)
  assert.ok(calls.length > 0)
})

test('reset clears the reader identity, history and page state while preserving preferences', (t) => {
  const { history, location } = browser(t, '/f/' + a)
  const trail = new Trail(collection())
  save(settingsKey, { consent: 'no', dark: true })
  trail.enter(0)
  trail.act('like')
  reset()
  assert.equal(location.pathname, '/')
  assert.equal(location.reloads, 1)
  assert.equal(history.state, null)
  assert.deepEqual(load(settingsKey, {}), { consent: 'no', dark: true })
  const fresh = new Trail(collection())
  assert.notEqual(fresh.readerId, trail.readerId)
  assert.deepEqual(fresh.history, {})
})

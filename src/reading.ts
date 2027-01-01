import { ALGORITHM_VERSION, rank } from './recommend.ts'
import type { Feed, Fragment, Impression, PickResult, Reading, Variant } from './types.ts'

// Keep an earlier explicit refusal when saving new display settings.
export type Preferences = { size: number; dark: boolean; consent?: 'no' }
export const settingsKey = 'fragments.preferences.1'
const readingsKey = 'fragments.readings.1'
const idKey = 'fragments.reader.1'

export function load<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback
  } catch {
    return fallback
  }
}
export function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* Session only */
  }
}
export function readPreferences(): Preferences {
  const stored = load<Partial<Preferences>>(settingsKey, {})
  return {
    size: stored.size === 0 || stored.size === 2 ? stored.size : 1,
    dark:
      typeof stored.dark === 'boolean'
        ? stored.dark
        : (globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false),
    ...(stored.consent === 'no' ? { consent: 'no' } : {}),
  }
}

function reportingDisabled() {
  const browser = globalThis.navigator as Navigator & { globalPrivacyControl?: boolean }
  return (
    browser?.globalPrivacyControl === true ||
    load<Partial<Preferences>>(settingsKey, {}).consent === 'no'
  )
}

export function reset() {
  try {
    localStorage.removeItem(readingsKey)
    localStorage.removeItem(idKey)
  } catch {}
  window.history.replaceState(null, '', '/')
  location.reload()
}

export function assign(id: string, feed: Feed): Variant {
  let hash = 2166136261
  for (const letter of feed.experiment + '/' + id)
    hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619)
  return (hash >>> 0) % 100 < feed.controlPercent ? 'semantic' : 'personalized'
}

export class Attention {
  activeMs = 0
  private visible = new Set<number>()
  previous = 0
  lastMovement = 0

  sample(now: number, visible: boolean, start: number, end: number) {
    const time = this.previous ? Math.min(1500, Math.max(0, now - this.previous)) : 0
    if (!visible || end <= start || now - this.lastMovement > 60_000) {
      this.previous = 0
      return
    }
    this.previous = now
    this.activeMs = Math.min(3_600_000, this.activeMs + time)
    for (let i = Math.max(0, Math.floor(start * 100)); i < Math.min(100, Math.ceil(end * 100)); i++)
      this.visible.add(i)
  }
  get coverage() {
    return this.visible.size / 100
  }
  evaluate(words: number, pace: number) {
    const expected = Math.max(2400, (words * 60000) / pace)
    const fraction = Math.min(1, this.activeMs / expected)
    const completed = fraction >= 0.65 && this.coverage >= 0.9
    // A short glance can be enough to finish a line. Keep it weak evidence.
    const engagement = Math.min(this.coverage, fraction) * Math.min(1, words / 30)
    return { completed, engagement }
  }
}

export const emptyReading = (): Reading => ({
  liked: false,
  shared: false,
  reads: 0,
  views: 0,
  lastSeen: 0,
  engagement: 0,
  skips: 0,
})
const direct = (id: string): PickResult => ({
  id,
  anchor: null,
  score: 0,
  reason: 'direct',
  scores: { subject: 0, theme: 0, tone: 0, length: 0, style: 0 },
})

type Current = {
  pick: PickResult
  position: number
  fragment: Fragment
  attention: Attention
  base: Reading
  impressionId: string
  since: number
  sequence: number
  shared: boolean
  changedLike: boolean
}

// The path through the feed is append-only. Only the single, unvisited next
// page is replaceable. This also makes the pinned pages safe to scroll back to.
export class Trail {
  feed: Feed
  readerId: string
  sessionId = crypto.randomUUID()
  private reporting = !reportingDisabled()
  variant: Variant
  items: Map<string, Fragment>
  history: Record<string, Reading> = {}
  paces: number[] = []
  pages: PickResult[] = []
  next?: PickResult
  current?: Current
  initial = 0
  missing = false
  private active?: AbortController
  constructor(feed: Feed) {
    this.feed = feed
    this.readerId = load(idKey, crypto.randomUUID())
    save(idKey, this.readerId)
    this.variant = assign(this.readerId, feed)
    this.items = new Map(feed.fragments.map((f) => [f.id, f]))
    const data = load<{ history: Record<string, Reading>; paces: number[] }>(readingsKey, {
      history: {},
      paces: [],
    })
    for (const f of feed.fragments) {
      if (data.history?.[f.id]) this.history[f.id] = { ...data.history[f.id], skips: 0 }
    }
    this.paces = Array.isArray(data.paces)
      ? data.paces.filter((p) => p >= 100 && p <= 500).slice(-20)
      : []
    const link = location.pathname.match(/^\/f\/([a-f0-9]{16})\/?$/)?.[1]
    const state = window.history.state
    if (
      state?.catalog === feed.catalog &&
      Array.isArray(state.ids) &&
      state.ids.every((id: string) => this.items.has(id))
    ) {
      this.pages = state.ids.map(direct)
      this.initial = Math.max(0, Math.min(state.index, this.pages.length - 1))
    } else if (link && this.items.has(link)) this.pages = [direct(link)]
    else if (location.pathname !== '/') this.missing = true
    else this.restart(false)
    this.plan()
  }
  private store() {
    save(readingsKey, { history: this.history, paces: this.paces })
  }
  restart(repeat = true) {
    this.finish(false)
    if (repeat)
      for (const r of Object.values(this.history)) {
        r.skips = 0
      }
    this.pages = []
    this.next = undefined
    this.initial = 0
    const first = this.ranked()[0]
    if (first) this.pages = [first]
    this.repeat = repeat
    this.plan()
  }
  private repeat = false
  private ranked() {
    return rank({
      fragments: this.feed.fragments,
      index: this.feed.index,
      seed: this.sessionId,
      shown: this.pages.map((p) => p.id),
      history: this.history,
      variant: this.variant,
      now: Date.now(),
    })
  }
  plan() {
    this.next = this.ranked().find((p) => this.repeat || !this.history[p.id]?.views)
  }
  private get pace() {
    if (this.paces.length < 5) return 225
    const mid = [...this.paces].sort((a, b) => a - b)[Math.floor(this.paces.length / 2)]
    return Math.round(225 * 0.4 + mid * 0.6)
  }
  enter(index: number) {
    if (this.current?.position === index) return
    const pick = this.pages[index] ?? this.next
    this.finish(true)
    if (!pick) return
    if (index === this.pages.length) this.pages.push(pick)
    const base = this.history[pick.id] ?? emptyReading()
    this.history[pick.id] = { ...base, views: base.views + 1, lastSeen: Date.now() }
    const attention = new Attention()
    attention.lastMovement = performance.now()
    this.current = {
      pick,
      position: index,
      base,
      fragment: this.items.get(pick.id)!,
      attention,
      since: Date.now(),
      impressionId: crypto.randomUUID(),
      sequence: 0,
      shared: false,
      changedLike: false,
    }
    try {
      window.history.replaceState(
        { catalog: this.feed.catalog, ids: this.pages.map((p) => p.id), index },
        '',
        index === 0 && location.pathname === '/' ? '/' : '/f/' + pick.id,
      )
    } catch {}
    this.plan()
    this.store()
    this.checkpoint()
  }
  act(action: 'like' | 'share') {
    const c = this.current
    if (!c) return
    const reading = this.history[c.pick.id]
    if (action === 'like') {
      reading.liked = !reading.liked
      c.changedLike = reading.liked && !c.base.liked
    } else {
      reading.shared = true
      c.shared = true
    }
    this.store()
    this.plan()
    this.checkpoint()
  }
  checkpoint(leaving = false) {
    const c = this.current
    if (!c) return
    const { completed, engagement } = c.attention.evaluate(c.fragment.words, this.pace)
    const r = this.history[c.pick.id]
    const activeMs = Math.round(c.attention.activeMs)
    const skipped =
      leaving && activeMs < 1300 && c.fragment.words >= 12 && !r.liked && !r.shared && !completed
    const changed = (completed && r.reads === c.base.reads) || engagement > r.engagement + 0.15
    if (changed || leaving) {
      r.engagement = Math.max(engagement, r.engagement)
      if (completed) r.reads = c.base.reads + 1
      if (skipped) r.skips++
      if (completed && leaving && c.fragment.words >= 45) {
        const pace = (c.fragment.words * 60000) / activeMs
        if (pace >= 100 && pace <= 500) this.paces = [...this.paces, pace].slice(-20)
      }
      this.store()
      if (!leaving && changed) this.plan()
    }
    // A privacy signal stops this session permanently. A later load may start
    // fresh impressions, but no earlier checkpoints are queued for transmission.
    if (!this.reporting) return
    if (reportingDisabled()) {
      this.reporting = false
      this.active?.abort()
      return
    }
    const snapshot: Impression = {
      ...c.pick,
      impressionId: c.impressionId,
      readerId: this.readerId,
      sessionId: this.sessionId,
      revision: c.fragment.revision,
      catalog: this.feed.catalog,
      algorithm: ALGORITHM_VERSION,
      experiment: this.feed.experiment,
      variant: this.variant,
      position: c.position + 1,
      timestamp: c.since,
      sequence: ++c.sequence,
      activeMs,
      coverage: c.attention.coverage,
      completed,
      skipped,
      liked: c.changedLike,
      shared: c.shared,
      reread: completed && c.base.reads > 0,
    }
    this.active ??= new AbortController()
    void fetch('/api/impressions', {
      method: 'POST',
      body: JSON.stringify(snapshot),
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      signal: this.active.signal,
    }).catch(() => {})
  }
  finish(leaving: boolean) {
    if (!this.current) return
    this.checkpoint(leaving)
    this.current = undefined
  }
}

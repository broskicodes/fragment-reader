import type { Fragment, Impression } from '../src/types.ts'

const DAY = 86_400_000

function summarize(rows: Impression[]) {
  const firstDays = new Map<string, number>()
  const returning = new Set<string>()
  const likers = new Set<string>()
  const sessions = new Set<string>()
  let completions = 0,
    likes = 0,
    shares = 0,
    skips = 0,
    rereads = 0,
    coverage = 0
  for (const row of rows) {
    const day = Math.floor(row.timestamp / DAY)
    if (!firstDays.has(row.readerId)) firstDays.set(row.readerId, day)
    if (firstDays.get(row.readerId) !== day) returning.add(row.readerId)
    if (row.liked) {
      likes++
      likers.add(row.readerId)
    }
    sessions.add(row.sessionId)
    if (row.completed) completions++
    if (row.shared) shares++
    if (row.skipped) skips++
    if (row.reread) rereads++
    coverage += row.coverage
  }
  const times = rows.map((row) => row.activeMs).sort((a, b) => a - b)
  const n = times.length
  return {
    impressions: n,
    readers: firstDays.size,
    returningReaders: returning.size,
    sessions: sessions.size,
    readersWhoLiked: likers.size,
    completions,
    likes,
    shares,
    skips,
    rereads,
    medianActiveMs: n ? (times[Math.floor((n - 1) / 2)]! + times[Math.floor(n / 2)]!) / 2 : null,
    meanCoverage: n ? coverage / n : null,
  }
}

function group(rows: Impression[], key: (event: Impression) => string) {
  const groups = new Map<string, Impression[]>()
  for (const row of rows) {
    const name = key(row)
    const group = groups.get(name)
    if (group) group.push(row)
    else groups.set(name, [row])
  }
  return groups
}

function breakdown(rows: Impression[], key: (event: Impression) => string) {
  return Array.from(group(rows, key), ([name, entries]) => ({ name, ...summarize(entries) }))
}

// Zero can mean insufficient evidence, so report it apart from low positive scores.
const dimensions = ['subject', 'theme', 'tone', 'style', 'length'] as const
const thresholds = [0, 0.25, 0.5, 0.75, 1]
function affinityBands(entries: Impression[]) {
  const anchored = entries.filter((e) => e.anchor !== null)
  return dimensions.map((dimension) => {
    const buckets = thresholds.map((upper) => ({
      upper,
      impressions: 0,
      completions: 0,
      likes: 0,
      skips: 0,
    }))
    for (const event of anchored) {
      const bucket = buckets.find((b) => event.scores[dimension] <= b.upper)
      if (!bucket) continue
      bucket.impressions++
      if (event.completed) bucket.completions++
      if (event.liked) bucket.likes++
      if (event.skipped) bucket.skips++
    }
    return { dimension, buckets }
  })
}

/** One latest checkpoint per impression, prefiltered by start time. No event leaves the server. */
export function aggregate(events: Impression[], fragments: Fragment[], days: number, now = Date.now()) {
  const start = (Math.floor(now / DAY) - days + 1) * DAY
  const rows = events.filter((e) => e.timestamp >= start && e.timestamp <= now)
  const buckets = group(rows, (e) => String(Math.floor((e.timestamp - start) / DAY)))
  const daily = Array.from({ length: days }, (_, index) => ({
    date: start + index * DAY,
    ...summarize(buckets.get(String(index)) ?? []),
  }))

  // Keep the assigned cohort even when the first visit ended on a direct link.
  const groups = group(rows, (e) => JSON.stringify([e.experiment, e.algorithm, e.variant]))
  const cohorts = Array.from(groups.values(), (entries) => {
    const { algorithm, experiment, variant } = entries[0]!
    const recommendations = entries.filter((e) => e.reason !== 'direct' && e.reason !== 'latest')
    return {
      algorithm,
      experiment,
      variant,
      ...summarize(entries),
      catalogs: new Set(entries.map((e) => e.catalog)).size,
      recommended: summarize(recommendations),
      affinity: affinityBands(recommendations),
    }
  })

  const live = new Map(fragments.map((f) => [f.id, f]))
  const byRevision = group(rows, (e) => JSON.stringify([e.id, e.revision]))
  // Include unviewed publications. Never label an older revision with its replacement's text.
  for (const fragment of fragments) {
    const key = JSON.stringify([fragment.id, fragment.revision])
    if (!byRevision.has(key)) byRevision.set(key, [])
  }
  const pieces = Array.from(byRevision, ([key, entries]) => {
    const [id, revision] = JSON.parse(key) as [string, number]
    const current = live.get(id)
    const active = current?.revision === revision
    const opening = active ? current.text.trim().split(/\r?\n/, 1)[0]!.trim() : ''
    return {
      id: current ? id : null,
      revision,
      active,
      excerpt: active
        ? opening.slice(0, 92) + (opening.length > 92 ? '…' : '')
        : current
          ? 'Earlier revision · ' + id
          : 'Removed fragment',
      ...summarize(entries),
    }
  }).sort((a, b) => b.impressions - a.impressions)

  return {
    generatedAt: now,
    days,
    daily,
    cohorts,
    pieces,
    total: summarize(rows),
    reasons: breakdown(rows, (e) => e.reason).sort((a, b) => b.impressions - a.impressions),
    positions: breakdown(rows, (e) =>
      e.position === 1 ? '1' : e.position <= 3 ? '2–3' : e.position <= 7 ? '4–7' : '8+',
    ).sort((a, b) => a.name.localeCompare(b.name)),
  }
}

export type Metrics = ReturnType<typeof aggregate>

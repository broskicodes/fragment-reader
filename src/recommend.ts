import type { PickResult, RankInput, Reading, RelationIndex, Similarity } from './types.ts'

export const ALGORITHM_VERSION = 'reader-1'

const dimensions = ['subject', 'theme', 'tone', 'style', 'length'] as const
const prior: Similarity = { subject: 0.37, theme: 0.31, tone: 0.15, style: 0.13, length: 0.04 }
const control: Similarity = { subject: 1, theme: 0, tone: 0, style: 0, length: 0 }
const empty: Similarity = { subject: 0, theme: 0, tone: 0, style: 0, length: 0 }
const day = 86_400_000

function affinity(scores: Similarity, weights: Similarity) {
  let sum = 0
  for (const key of dimensions) sum += scores[key] * weights[key]
  return sum
}

function evidence(reading: Reading, now: number) {
  // Repeated passive views don't outweigh a single explicit like.
  const age = Math.max(0, now - reading.lastSeen) / day
  const deliberate = Math.max(reading.shared ? 0.44 : 0, reading.reads > 1 ? 0.56 : 0)
  const attention = 0.18 * Math.max(0, Math.min(1, reading.engagement))
  return reading.liked ? 1 : deliberate * 0.5 ** (age / 60) + attention * 0.5 ** (age / 7)
}

function average(index: RelationIndex, from: string[], to: string[]) {
  const total = { ...empty }
  let n = 0
  for (const id of from) {
    for (const other of to) {
      const values = index[id]?.[other]
      if (!values || id === other) continue
      for (const key of dimensions) total[key] += values[key]
      n++
    }
  }
  if (!n) return null
  for (const key of dimensions) total[key] /= n
  return total
}

// A common feature of favorites is only informative if it is less common among
// comparable exposures. Shrink estimates toward the prior for sparse histories.
function adapt(index: RelationIndex, favorites: string[], others: string[]) {
  if (favorites.length < 3 || others.length < 2) return prior
  const within = average(index, favorites, favorites)
  const background = average(index, favorites, others)
  if (!within || !background) return prior
  const n = Math.min(favorites.length, others.length)
  const confidence = n / (n + 6)
  const scaled = { ...prior }
  for (const key of dimensions) {
    const contrast = within[key] - background[key]
    scaled[key] *= 1 + confidence * Math.max(-0.7, Math.min(1.8, contrast * 3))
  }
  const total = Object.values(scaled).reduce((sum, value) => sum + value, 0)
  for (const key of dimensions) scaled[key] /= total
  return scaled
}

// Reproducible exploration for a given seed, feed position and candidate.
function draw(key: string) {
  let state = 0
  for (let i = 0; i < key.length; i++) state = Math.imul(state ^ key.charCodeAt(i), 16777619)
  state = Math.imul(state ^ (state >>> 16), 0x45d9f3b)
  return ((state ^ (state >>> 16)) >>> 0) / 4294967296
}

function bestFacet(scores: Similarity, weights: Similarity) {
  return dimensions.reduce((best, key) =>
    scores[key] * weights[key] > scores[best] * weights[best] ? key : best,
  )
}

// Return a ranked set for the next slot. Once a piece has been presented, the caller
// pins it in shown. Only the unseen tail should be re-ranked after an interaction.
export function rank({ fragments, history, index, seed, shown, variant, now }: RankInput): PickResult[] {
  const excluded = new Set(shown)
  const candidates = fragments.filter((f) => !excluded.has(f.id))
  const catalog = new Set(fragments.map((f) => f.id))
  const exposures = Object.keys(history)
    .filter((id) => catalog.has(id) && history[id]!.views > 0)
    .sort((a, b) => history[b]!.lastSeen - history[a]!.lastSeen || a.localeCompare(b))
  const favorites = exposures.filter((id) => history[id]!.liked).slice(0, 32)
  const others = exposures.filter((id) => !history[id]!.liked).slice(0, 64)
  const weights = variant === 'semantic' ? control : adapt(index, favorites, others)
  const diversityWeights = variant === 'semantic' ? control : prior
  const anchors = exposures
    .map((id) => ({ id, strength: evidence(history[id]!, now) }))
    .filter((a) => a.strength > 0.01)
    .sort((a, b) => b.strength - a.strength)
    .slice(0, 48)
  const recent = shown.slice(-3).reverse()
  const skipped = exposures
    .filter((id) => history[id]!.skips > 0 && !history[id]!.liked && !history[id]!.shared)
    .slice(0, 8)
  const seen = (id: string) => (history[id]?.views ?? 0) > 0
  const first = !shown.length && !exposures.length
  const discovery = !first && shown.length % 5 === 4 && candidates.filter((f) => !seen(f.id)).length >= 3
  const newest = candidates
    .slice()
    .sort((a, b) => b.publishedAt - a.publishedAt || a.id.localeCompare(b.id))
  const results = newest.map(({ id }, position): PickResult => {
    const fresh = 1 / (1 + position)
    if (first) return { id, score: fresh, reason: 'latest', anchor: null, scores: empty }
    const relations = index[id] ?? {}
    let best = 0,
      second = 0
    let anchor: string | null = null
    let scores = empty
    for (const item of anchors) {
      const match = relations[item.id]
      if (!match) continue
      const value = affinity(match, weights) * item.strength
      if (value > best) {
        second = best
        best = value
        anchor = item.id
        scores = match
      } else if (value > second) second = value
    }
    // Maximal marginal relevance against the last few pieces. A high subject
    // overlap gets extra weight to discourage runs of near-identical pieces.
    const repetition = Math.max(
      0,
      ...recent.map((r, i) => {
        const s = relations[r] ?? empty
        return (0.7 * affinity(s, diversityWeights) + 0.3 * s.subject) * 0.65 ** i
      }),
    )
    let avoidance = 0
    if (skipped.length >= 2) {
      const similarSkips = skipped
        .map((r) => affinity(relations[r] ?? empty, diversityWeights))
        .sort((a, b) => b - a)
      // Require at least two related skips, not just two skips anywhere in the feed.
      avoidance = similarSkips[1]!
    }
    const random = draw(seed + '/' + shown.length + '/' + id)
    const relevance = 0.8 * best + 0.2 * second
    const utility = discovery
      ? 0.15 * relevance + 0.22 * (1 - repetition) + 0.43 * random + 0.08 * fresh
      : 0.68 * relevance + 0.13 * (1 - repetition) + 0.04 * fresh + 0.04 * random
    const score = Math.max(0, Math.min(1, utility - 0.15 * avoidance))
    const reason = seen(id)
      ? 'revisit'
      : discovery
        ? 'discovery'
        : !anchor
          ? 'varied'
          : variant === 'semantic'
            ? 'semantic'
            : bestFacet(scores, weights)
    return { id, reason, anchor, scores, score: Math.round(score * 10000) / 10000 }
  })
  return results.sort(
    (a, b) => Number(seen(a.id)) - Number(seen(b.id)) || b.score - a.score || a.id.localeCompare(b.id),
  )
}

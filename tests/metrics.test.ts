import assert from 'node:assert/strict'
import test from 'node:test'
import { aggregate } from '../server/metrics.ts'
import type { Fragment, Impression } from '../src/types.ts'

const now = Date.UTC(2026, 11, 31, 13)
const day = 86_400_000
const firstDay = Date.UTC(2026, 11, 25)
const fragment: Fragment = {
  id: 'public',
  revision: 1,
  text: 'A short opening.\nA much longer piece follows.',
  publishedAt: now - day,
  updatedAt: now - day,
  words: 8,
}

function visit(impressionId: string, patch: Partial<Impression> = {}): Impression {
  return {
    id: fragment.id,
    impressionId,
    readerId: 'reader-secret',
    sessionId: 'session-secret',
    revision: 1,
    catalog: 'text-set',
    algorithm: 'first',
    experiment: 'initial',
    variant: 'personalized',
    position: 1,
    timestamp: now,
    sequence: 3,
    reason: 'latest',
    score: 0.6,
    anchor: null,
    scores: { subject: 0, theme: 0, tone: 0, style: 0, length: 0 },
    activeMs: 0,
    coverage: 0,
    completed: false,
    skipped: false,
    liked: false,
    shared: false,
    reread: false,
    ...patch,
  }
}

test('report includes UTC boundary, zeroes and unengaged impressions', () => {
  const report = aggregate(
    [
      visit('outside', { timestamp: firstDay - 1 }),
      visit('boundary', { timestamp: firstDay, completed: true, activeMs: 8_000, coverage: 1 }),
      visit('now'),
      visit('future', { timestamp: now + 1 }),
    ],
    [fragment],
    7,
    now,
  )
  assert.equal(report.daily.length, 7)
  assert.equal(report.daily[0]?.date, firstDay)
  assert.deepEqual(
    report.daily.map((d) => d.impressions),
    [1, 0, 0, 0, 0, 0, 1],
  )
  assert.equal(report.total.impressions, 2)
  assert.equal(report.total.readers, 1)
  assert.equal(report.total.returningReaders, 1)
  assert.equal(report.total.completions, 1)
  assert.equal(report.total.medianActiveMs, 4000)
  assert.equal(report.total.meanCoverage, 0.5)
  assert.equal(report.daily[1]?.medianActiveMs, null)
})

test('separate cohorts and recommendation denominators survive multiple visits', () => {
  const report = aggregate(
    [
      visit('one', { liked: true, activeMs: 15_000 }),
      visit('two', { position: 2, reason: 'theme', activeMs: 8_000, liked: true, shared: true }),
      visit('three', { position: 4, reason: 'theme', algorithm: 'second', skipped: true }),
      visit('four', { position: 8, reason: 'direct', experiment: 'new', completed: true, reread: true }),
      visit('five', { variant: 'semantic', readerId: 'other', sessionId: 'other-session' }),
    ],
    [fragment],
    30,
    now,
  )
  assert.equal(report.total.readers, 2)
  assert.equal(report.total.sessions, 2)
  assert.equal(report.total.returningReaders, 0)
  assert.equal(report.total.readersWhoLiked, 1)
  assert.equal(report.total.likes, 2)
  assert.equal(report.total.medianActiveMs, 0)
  assert.equal(report.total.rereads, 1)
  assert.equal(report.cohorts.length, 4)
  assert.equal(report.cohorts[0]?.impressions, 2)
  assert.equal(report.cohorts[0]?.recommended.impressions, 1)
  assert.equal(report.cohorts[0]?.recommended.shares, 1)
  assert.equal(report.reasons.find((row) => row.name === 'theme')?.skips, 1)
  assert.deepEqual(
    report.positions.map((row) => row.impressions),
    [2, 1, 1, 1],
  )
})

test('aggregate JSON omits event identities, exposure history, removed IDs and unpublished text', () => {
  const report = aggregate(
    [
      visit('private-event', { anchor: 'personal-favorite', revision: 1 }),
      visit('removed-event', { id: 'removed-id' }),
    ],
    [{ ...fragment, revision: 2 }],
    7,
    now,
  )
  const json = JSON.stringify(report)
  for (const value of [
    'reader-secret',
    'session-secret',
    'private-event',
    'personal-favorite',
    'removed-id',
    'much longer',
  ]) {
    assert.equal(json.includes(value), false)
  }
  assert.equal(report.pieces.length, 3)
  assert.equal(report.pieces.find((p) => p.active)?.impressions, 0)
  assert.equal(report.pieces.find((p) => p.active)?.excerpt, 'A short opening.')
  assert.ok(
    report.pieces.filter((p) => !p.active).every((row) => !row.excerpt.includes('A short opening')),
  )
})

test('an empty period keeps unavailable ratios distinct from zero', () => {
  const report = aggregate([], [], 90, now)
  assert.equal(report.total.medianActiveMs, null)
  assert.equal(report.total.meanCoverage, null)
  assert.equal(report.daily.length, 90)
  assert.equal(report.total.impressions, 0)
  assert.equal(report.cohorts.length, 0)
})

test('similarity analysis isolates score zero, preserves upper boundaries and excludes cold picks', () => {
  const report = aggregate(
    [
      visit('first'),
      visit('direct', { reason: 'direct' }),
      visit('no-anchor', { reason: 'varied' }),
      ...[0, 0.24, 0.25, 0.251, 0.5, 0.75, 1].map((theme, i) =>
        visit(String(i), {
          reason: 'theme',
          anchor: 'piece',
          liked: i === 2,
          skipped: i === 0,
          scores: { theme, subject: 0, length: 0, style: 0, tone: 0 },
        }),
      ),
    ],
    [fragment],
    7,
    now,
  )
  const cohort = report.cohorts[0]!
  assert.equal(cohort.impressions, 10)
  assert.equal(cohort.recommended.impressions, 8)
  const bins = cohort.affinity.find((d) => d.dimension === 'theme')!.buckets
  assert.deepEqual(
    bins.map((b) => b.impressions),
    [1, 2, 2, 1, 1],
  )
  assert.equal(bins[1]?.likes, 1)
  assert.equal(bins[0]?.skips, 1)
})

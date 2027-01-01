import assert from 'node:assert/strict'
import test from 'node:test'
import type { RankInput, Reading, Similarity } from '../src/types.ts'
import { rank } from '../src/recommend.ts'
import { analyzeLocal, buildIndex } from '../server/analysis.ts'

const now = 1_800_000_000_000
const view: Reading = {
  liked: false,
  shared: false,
  reads: 0,
  views: 1,
  engagement: 0,
  skips: 0,
  lastSeen: now,
}
const like = { ...view, liked: true }

function data(ids: string[]): RankInput {
  return {
    fragments: ids.map((id, i) => ({
      id,
      text: id,
      words: 1,
      revision: 1,
      publishedAt: now - i,
      updatedAt: now,
    })),
    history: {},
    shown: [],
    seed: 'session',
    variant: 'personalized',
    now,
    index: Object.fromEntries(ids.map((id) => [id, {}])),
  }
}
function match(input: RankInput, a: string, b: string, relationship: Partial<Similarity>) {
  input.index[a]![b] = input.index[b]![a] = {
    subject: 0,
    theme: 0,
    tone: 0,
    style: 0,
    length: 0,
    ...relationship,
  }
}
test('latest first, no repetition of pinned items, unseen before previously seen and finite empty state', () => {
  const input = data(['a', 'b', 'c'])
  input.fragments.reverse()
  assert.deepEqual(
    rank(input).map((p) => p.id),
    ['a', 'b', 'c'],
  )
  assert.equal(rank(input)[0]!.reason, 'latest')
  input.shown = ['b']
  input.history = { a: like, b: view }
  assert.deepEqual(
    rank(input).map((p) => p.id),
    ['c', 'a'],
  )
  assert.equal(rank(input)[1]!.reason, 'revisit')
  input.shown = ['b', 'a', 'c']
  assert.deepEqual(rank(input), [])
  assert.deepEqual(rank(data([])), [])
})
test('a like influences the next unread piece and undo removes that evidence', () => {
  const input = data(['start', 'other', 'related'])
  input.shown = ['start']
  input.history.start = like
  match(input, 'start', 'related', { subject: 1 })
  const first = rank(input)[0]!
  assert.equal(first.id, 'related')
  assert.equal(first.reason, 'subject')
  assert.equal(first.anchor, 'start')
  assert.equal(first.scores.subject, 1)
  input.history.start = view
  assert.equal(rank(input)[0]!.id, 'other')
  assert.ok(rank(input).every((p) => p.anchor === null))
})
test('semantic control isolates subject from emotional and stylistic resemblance', () => {
  const input = data(['anchor', 'topic', 'resonance'])
  input.history.anchor = like
  match(input, 'anchor', 'topic', { subject: 0.9 })
  match(input, 'anchor', 'resonance', { theme: 1, tone: 1, style: 1 })
  assert.equal(rank(input)[0]!.id, 'resonance')
  assert.equal(rank({ ...input, variant: 'semantic' })[0]!.id, 'topic')
  const control = () =>
    rank({ ...input, shown: ['anchor'], variant: 'semantic' }).map((p) => [p.id, p.score])
  const before = control()
  match(input, 'anchor', 'resonance', {})
  assert.deepEqual(control(), before)
})

// These hand-written probes audit the heuristic, not reader enjoyment. Print failures
// by category and keep weak cases visible rather than tuning the vocabulary to them.
test('editorial probes compare identical readings under both policies', (t) => {
  const probes = [
    [
      'flight',
      'I was afraid of the first solo flight. I kept circling the runway.',
      'The plane turned toward the airport and the pilot reached for the radio.',
      'My new manager sent the project to our client before lunch.',
    ],
    [
      'sea',
      'Yesterday I went to the beach to watch the tide.',
      'My father taught me to tack a boat on the open sea.',
      'She passed the pen down the row and waited for the next chapter.',
    ],
    [
      'work',
      'The only sound in the office that afternoon was a deadline getting closer.',
      'I used to like my job until the morning meeting took an hour.',
      'What color will the sky be above the station?',
    ],
    [
      'habit',
      'On the street there used to be two houses. I still walk to the old one every morning.',
      'My father has been gone a year. I still set a second plate every morning.',
      'We built a new road to the house to carry in the glass for the front door.',
    ],
    [
      'doubt',
      'I wonder if I know what I want. Was I afraid to answer?',
      'Why did I ever believe I could tell? How can I be sure?',
      'The conference room was quiet all afternoon.',
    ],
    [
      'memory',
      'When I was young my mother told me the names of every star. I wish I could remember them.',
      'I found an old photo of the town I grew up in. I miss how quiet it was.',
      'My sister and her daughter opened a business selling bicycle parts.',
    ],
  ] as const
  for (const [name, ...texts] of probes) {
    const input = data(['a', 'b', 'c'])
    input.fragments.forEach((f, i) => {
      f.text = texts[i]!
    })
    input.index = buildIndex(input.fragments.map((f) => ({ id: f.id, analysis: analyzeLocal(f.text) })))
    input.shown = ['a']
    input.history.a = like
    for (const variant of ['personalized', 'semantic'] as const) {
      let wins = 0
      for (let i = 0; i < 50; i++) {
        // Balance the newer publication and use fixed numeric seeds for replay.
        input.fragments[1]!.publishedAt = now - (i % 2)
        input.fragments[2]!.publishedAt = now - (1 - (i % 2))
        if (rank({ ...input, variant, seed: String(i) })[0]!.id === 'b') wins++
      }
      t.diagnostic(name + ' ' + variant + ' ' + wins + '/50')
      if (['flight', 'sea', 'work'].includes(name)) assert.ok(wins >= 40)
    }
  }
})
test('separate interests survive and repeated evidence does not double-count actions', () => {
  const input = data(['favorite', 'other', 'a', 'b', 'c'])
  input.history = { favorite: like, other: like }
  match(input, 'favorite', 'a', { subject: 1 })
  match(input, 'other', 'b', { subject: 1 })
  match(input, 'favorite', 'c', { subject: 0.3 })
  match(input, 'other', 'c', { subject: 0.3 })
  const before = rank(input)
  assert.deepEqual(new Set(before.slice(0, 2).map((p) => p.anchor)), new Set(['favorite', 'other']))
  input.history.favorite = { ...like, shared: true, reads: 4, engagement: 1 }
  assert.deepEqual(rank(input), before)
})
test('a recurring facet gains influence only relative to the alternatives actually seen', () => {
  const favorites = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6']
  const others = ['o1', 'o2', 'o3', 'o4', 'o5', 'o6']
  const input = data([...favorites, ...others, 'new'])
  for (const f of favorites) {
    input.history[f] = like
    for (const other of favorites) if (other !== f) match(input, f, other, { style: 1 })
    for (const o of others) {
      input.history[o] = view
      match(input, f, o, {})
    }
    match(input, f, 'new', { style: 1 })
  }
  const specific = rank(input)[0]!.score
  for (const f of favorites) for (const o of others) match(input, f, o, { style: 1 })
  assert.ok(rank(input)[0]!.score < specific)
})
test('dwell is weaker and decays faster than a favorite, repeated skips saturate', () => {
  const input = data(['a', 'b', 'new'])
  for (const id of ['a', 'b']) match(input, id, 'new', { subject: 1, theme: 1, tone: 1 })
  input.history.a = like
  const explicit = rank(input)[0]!.score
  input.history.a = { ...view, engagement: 1, reads: 1 }
  const engaged = rank(input)[0]!.score
  assert.ok(explicit > engaged)
  assert.ok(engaged > rank({ ...input, now: now + 40 * 86400000 })[0]!.score)
  input.history = { a: view, b: view }
  const neutral = rank(input)[0]!.score
  input.history.a = { ...view, skips: 3 }
  assert.equal(rank(input)[0]!.score, neutral)
  input.history.b = { ...view, skips: 1 }
  assert.ok(rank(input)[0]!.score < neutral)
})
test('sharing and deliberate rereading can outrank passive views without counting duplicates', () => {
  const input = data(['a', 'b', 'c', 'candidate'])
  for (const id of ['a', 'b', 'c']) match(input, id, 'candidate', { theme: 1 })
  input.history = {
    a: { ...view, reads: 1, engagement: 1, views: 7 },
    b: { ...view, shared: true },
    c: { ...view, reads: 2 },
    removed: like,
  }
  assert.equal(rank(input)[0]!.anchor, 'c')
  input.history.c = view
  assert.equal(rank(input)[0]!.anchor, 'b')
  input.history.b = view
  assert.equal(rank(input)[0]!.anchor, 'a')
  input.history.a = view
  assert.equal(rank(input)[0]!.anchor, null)
})
test('near-repeats drop, results remain deterministic, and exploration varies by seed', () => {
  const input = data(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'])
  input.shown = ['a']
  match(input, 'a', 'b', { subject: 1, theme: 1, tone: 1, style: 1, length: 1 })
  assert.notEqual(rank(input)[0]!.id, 'b')
  input.shown = ['a', 'b', 'c', 'd']
  const snapshot = structuredClone(input)
  const first = rank(input)
  assert.deepEqual(rank(input), first)
  assert.deepEqual(input, snapshot)
  assert.equal(first[0]!.reason, 'discovery')
  assert.ok(first.every((p) => p.score >= 0 && p.score <= 1))
  const picks = Array.from({ length: 20 }, (_, i) => rank({ ...input, seed: String(i) })[0]!.id)
  assert.ok(new Set(picks).size > 1)
})

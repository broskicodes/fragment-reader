import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeLocal, analyze, buildIndex, ANALYSIS_VERSION } from '../server/analysis.ts'
import type { AiBinding } from '../server/analysis.ts'

function localIndex(texts: Record<string, string>) {
  return buildIndex(Object.entries(texts).map(([id, text]) => ({ id, analysis: analyzeLocal(text) })))
}

test('local index separates subject, shared motifs and form without any credentials', async () => {
  const texts = {
    starting: 'I sold the plane in June. Every morning I still check the wind.',
    topical: 'At sunset the pilot radioed the tower and circled above the airport.',
    thematic: 'Every afternoon I still reach for the hand of someone who moved away.',
    different:
      'Who runs the company? Can the board afford to hire another project manager? What will the job pay?',
  }
  const index = localIndex(texts)
  const anchor = index.starting!
  assert.ok(anchor.topical!.subject > anchor.thematic!.subject)
  assert.ok(anchor.thematic!.theme > anchor.topical!.theme)
  assert.ok(anchor.thematic!.style > anchor.different!.style)
  assert.ok(anchor.thematic!.length > anchor.different!.length)
  assert.deepEqual(await analyze(texts.starting), analyzeLocal(texts.starting))
  assert.equal((await analyze(texts.starting)).version, ANALYSIS_VERSION)
})

test('an index of public IDs contains only bounded, symmetric scores and no self links', () => {
  const index = localIndex({
    a: '秘密。記憶。',
    b: '…',
    c: '',
    d: 'A paper boat.',
    e: 'A paper boat.',
    f: 'constructor __proto__',
  })
  assert.equal(JSON.stringify(index).includes('boat'), false)
  for (const [id, row] of Object.entries(index)) {
    assert.equal(row[id], undefined)
    for (const [other, similarity] of Object.entries(row)) {
      assert.deepEqual(similarity, index[other]![id])
      assert.deepEqual(Object.keys(similarity).sort(), ['length', 'style', 'subject', 'theme', 'tone'])
      for (const value of Object.values(similarity))
        assert.ok(Number.isFinite(value) && value >= 0 && value <= 1)
    }
  }
  assert.equal(index.d!.e!.subject, 1)
  assert.equal(index.b!.c!.subject, 0)
})

test('the whole collection establishes the score floor and an edit changes both directions', () => {
  const list = Object.fromEntries(
    Array.from({ length: 20 }, (_, i) => [String(i), 'The plane and the runway.']),
  )
  const old = localIndex(list)
  assert.ok(old['0']!['1']!.subject < 0.3, 'a universal match carries little information')
  const updated = localIndex({ ...list, '1': 'A storm at sea.' })
  assert.equal(updated['0']!['1']!.subject, 0)
  assert.equal(updated['1']!['0']!.subject, 0)
})

test('structured extraction verifies evidence before embedding and compares abstract themes separately', async () => {
  const theme = 'A familiar routine survives a separation.'
  const first = 'A sold plane. I still check the wind.'
  const second = 'She moved out. I still pour two cups.'
  const binding: AiBinding = {
    async run(model, input) {
      if (model.includes('llama')) {
        const response = {
          themes: [
            { description: theme, evidence: 'I still' },
            { description: 'Invented by a model', evidence: 'missing quote' },
          ],
          opening: 'quiet',
          ending: 'wistful',
          form: 'reflection',
        }
        return { response: JSON.stringify(response) }
      }
      assert.equal(model, '@cf/baai/bge-m3')
      const texts = input.text as string[]
      assert.deepEqual(texts.slice(1), [theme])
      return { data: [texts[0] === first ? [3, 0, 0] : [0, 2, 0], [0, 0, 7]] }
    },
  }
  const a = await analyze(first, binding)
  const b = await analyze(second, binding)
  assert.equal(a.method, 'enriched')
  assert.deepEqual(a.subject, [1, 0, 0])
  assert.deepEqual(b.enrichment?.themes, [[0, 0, 1]])
  const index = buildIndex([
    { id: 'a', analysis: a },
    { id: 'b', analysis: b },
    { id: 'c', analysis: analyzeLocal('The pilot took off.') },
  ])
  assert.ok(index.a!.b!.theme > 0.8)
  assert.ok(index.a!.b!.tone > 0.6)
  assert.ok(index.a!.b!.subject < 0.1)
  assert.ok(index.a!.c!.subject > 0.2, 'AI and fallback can match through local features')
  assert.ok(!JSON.stringify(index).includes('reflection'))
})

test('a failed extraction can still use embeddings and a failed model falls back without corrupting the index', async () => {
  const text = 'The lamps went out.'
  const partial = await analyze(text, {
    async run(model) {
      return model.includes('llama') ? { response: 'invalid' } : { data: [[1, 2, 3]] }
    },
  })
  assert.equal(partial.method, 'embedding')
  const brokenTheme = await analyze(text, {
    async run(model) {
      return model.includes('llama')
        ? {
            response: {
              opening: 'quiet',
              ending: 'quiet',
              form: 'scene',
              themes: [{ description: 'There is a power cut.', evidence: 'lamps went out' }],
            },
          }
        : {
            data: [
              [0, 1],
              [NaN, 0],
            ],
          }
    },
  })
  assert.equal(brokenTheme.method, 'embedding')
  assert.deepEqual(brokenTheme.subject, [0, 1])
  const failed = await analyze(text, {
    async run() {
      throw new Error('unavailable')
    },
  })
  assert.deepEqual(failed, analyzeLocal(text))
  for (const data of [[], [[0, 0]], [[0, NaN]], [[0, Infinity]], [['1', 0]], [[]]]) {
    assert.equal(
      (
        await analyze(text, {
          async run() {
            return { data }
          },
        })
      ).method,
      'local',
    )
  }
})

test('a long publication includes the ending and bounds the model request', async () => {
  const text = 'Opening ' + 'word '.repeat(5000) + 'Last line.'
  let sample = ''
  const result = await analyze(text, {
    async run(model, input) {
      if (model.includes('llama'))
        return { response: { themes: [], form: 'unknown', opening: 'unknown', ending: 'unknown' } }
      sample = (input.text as string[])[0]!
      return { data: [[1, 0]] }
    },
  })
  assert.ok(sample.startsWith('Opening ') && sample.endsWith('Last line.') && sample.length < 6100)
  assert.equal(result.words, 5003)
  assert.equal(result.method, 'enriched')
})

import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { api } from '../server/api.ts'
import { openDatabase } from '../server/sqlite.ts'
import { maintenance, type Settings } from '../server/storage.ts'
import type { Feed, Impression } from '../src/types.ts'
import type { Metrics } from '../server/metrics.ts'

const day = 86_400_000
const publisher = crypto.randomUUID(),
  analyst = crypto.randomUUID()
const entry = crypto.randomUUID(),
  publication = '/api/publish/' + entry
const admin = '/api/admin/metrics'
const impressions = '/api/impressions'

function setup(t: TestContext, config: Partial<Settings> = {}) {
  const db = openDatabase()
  t.after(db.close)
  const settings: Settings = { publisher, analyst, db, ...config }
  async function send(path: string, method = 'GET', key?: string, body?: unknown, now = Date.now()) {
    const headers = new Headers({ 'Content-Type': 'application/json' })
    if (key) headers.set('Authorization', 'Bearer ' + key)
    return api(
      new Request('https://reader.example' + path, { method, headers, body: JSON.stringify(body) }),
      settings,
      now,
    )
  }
  const put = (text: string, revision = 0, path = publication) =>
    send(path, 'PUT', publisher, { text, revision })
  const feed = async () => (await send('/api/feed')).json() as Promise<Feed>
  return { db, settings, send, put, feed }
}

function impression(id: string, timestamp = Date.now()): Impression {
  return {
    id,
    revision: 1,
    position: 1,
    anchor: null,
    reason: 'latest',
    score: 1,
    scores: { subject: 0, theme: 0, tone: 0, style: 0, length: 0 },
    experiment: 'baseline',
    algorithm: 'reader-1',
    variant: 'personalized',
    catalog: 'facets-1-test',
    impressionId: crypto.randomUUID(),
    readerId: crypto.randomUUID(),
    sessionId: crypto.randomUUID(),
    timestamp,
    sequence: 1,
    activeMs: 0,
    coverage: 0,
    completed: false,
    liked: false,
    skipped: false,
    shared: false,
    reread: false,
  }
}

test('publisher and analyst capabilities stay separate and fail closed', async (t) => {
  const { send, settings, feed } = setup(t)
  for (const key of [undefined, analyst]) {
    assert.equal((await send(publication, 'GET', key)).status, 401)
    assert.equal((await send(publication, 'PUT', key, { text: 'Test', revision: 0 })).status, 401)
  }
  for (const key of [undefined, publisher]) assert.equal((await send(admin, 'GET', key)).status, 401)
  const report = await send(admin, 'GET', analyst)
  assert.equal(report.status, 200)
  assert.equal(report.headers.get('cache-control'), 'no-store')
  assert.equal((await send(admin + '?days=365', 'GET', analyst)).status, 400)
  assert.equal((await send(publication, 'GET', publisher)).status, 404)
  assert.equal((await send(publication, 'DELETE', publisher)).status, 405)
  const foreign = new Request('https://reader.example' + admin, {
    headers: { Origin: 'https://another.example', Authorization: 'Bearer ' + analyst },
  })
  assert.equal((await api(foreign, settings)).status, 403)
  settings.analyst = publisher
  assert.equal((await send(admin, 'GET', publisher)).status, 401)
  assert.equal((await send(publication, 'GET', publisher)).status, 401)
  settings.analyst = undefined
  settings.publisher = 'short'
  assert.equal((await send(admin, 'GET', analyst)).status, 401)
  assert.equal((await send(publication, 'GET', 'short')).status, 401)
  assert.deepEqual((await feed()).fragments, [])
})

test('publishing preserves lines, stable links and date, invalidates both sides of the graph, and rejects stale saves', async (t) => {
  const { send, put, feed } = setup(t)
  const text = 'The plane touched the runway.\n\nThe pilot laughed.'
  const response = await put(text, 0, '/api/publish/' + entry.toUpperCase())
  assert.equal(response.status, 201)
  const snapshot = await response.json()
  assert.deepEqual(snapshot, { id: snapshot.id, revision: 1, text })
  assert.deepEqual(await (await send(publication, 'GET', publisher)).json(), snapshot)
  assert.equal((await put('Duplicate')).status, 409)
  const other = await (await put(text, 0, '/api/publish/' + crypto.randomUUID())).json()
  const before = await feed()
  assert.equal(before.index[snapshot.id][other.id].subject, 1)
  const updated = '海の風。\nA storm at sea.'
  const responses = await Promise.all([put(updated, 1), put(updated, 1)])
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409])
  assert.equal((await put('Stale', 1)).status, 409)
  assert.deepEqual(await (await send(publication, 'GET', publisher)).json(), {
    id: snapshot.id,
    revision: 2,
    text: updated,
  })
  const after = await feed()
  assert.equal(after.fragments.length, 2)
  assert.equal(
    after.fragments.find((f) => f.id === snapshot.id)?.publishedAt,
    before.fragments.find((f) => f.id === snapshot.id)?.publishedAt,
  )
  assert.notEqual(before.catalog, after.catalog)
  assert.equal(after.index[snapshot.id][other.id].subject, 0)
  assert.deepEqual(after.index[other.id][snapshot.id], after.index[snapshot.id][other.id])
  for (const privateField of [entry, publisher, analyst, 'analysis', 'embedding']) {
    assert.ok(!JSON.stringify(after).includes(privateField))
  }
})

test('publishing validates IDs, revisions, whitespace and UTF-8 byte limits', async (t) => {
  const { put, feed } = setup(t)
  assert.equal((await put('Text', 0, '/api/publish/not-an-id')).status, 400)
  assert.equal((await put('Text', -1)).status, 400)
  assert.equal((await put('  \r\n')).status, 400)
  assert.equal((await put('字'.repeat(34_000))).status, 413)
  assert.deepEqual((await feed()).fragments, [])
})

test('late model output cannot replace the active revision while new analysis is pending', async (t) => {
  const release: Array<() => void> = []
  const gates = [0, 1].map(
    (i) =>
      new Promise<void>((resolve) => {
        release[i] = resolve
      }),
  )
  const tasks: Promise<unknown>[] = []
  const { db, feed, put } = setup(t, {
    defer: (job) => tasks.push(job),
    ai: {
      async run(_model, input) {
        if (!input.text)
          return { response: { themes: [], form: 'scene', opening: 'quiet', ending: 'quiet' } }
        const version = (input.text as string[])[0] === 'First.' ? 0 : 1
        await gates[version]
        return { data: [version === 0 ? [1, 0] : [0, 1]] }
      },
    },
  })
  const status = async () =>
    (await db.all<{ pending: number; analysis: string }>('SELECT pending,analysis FROM fragments'))[0]
  assert.equal((await put('First.')).status, 201)
  assert.equal((await put('Second.', 1)).status, 200)
  const local = await feed()
  assert.equal(local.fragments[0].text, 'Second.')
  release[0]()
  await tasks[0]
  assert.equal((await status()).pending, 1)
  assert.equal(JSON.parse((await status()).analysis).method, 'local')
  release[1]()
  await tasks[1]
  const final = await status()
  assert.equal(final.pending, 0)
  assert.deepEqual(JSON.parse(final.analysis).subject, [0, 1])
  assert.notEqual((await feed()).catalog, local.catalog)
})

test('invalid and outdated observations cannot enter the report', async (t) => {
  const { send, put, db } = setup(t)
  const { id } = await (await put('The tide came in.')).json()
  const event = impression(id)
  for (const patch of [
    { readerId: 'a name' },
    { reason: 'invalid token' },
    { coverage: 1.1 },
    { scores: {} },
    { timestamp: event.timestamp - 2 * day },
    { activeMs: -1 },
    { liked: 1 },
    { sequence: 0 },
    { extra: 'a'.repeat(4096) },
  ])
    assert.equal((await send(impressions, 'POST', undefined, { ...event, ...patch })).status, 400)
  await put('An update.', 1)
  for (const stale of [event, impression('ffffffffffffffff')])
    await send(impressions, 'POST', undefined, stale)
  assert.deepEqual(await db.all('SELECT * FROM impressions'), [])
})

test('checkpoint retries and collisions keep one observation, and a UTC report omits identities', async (t) => {
  const { send, db, put } = setup(t)
  const { id } = await (await put('One line.\nSecond line.')).json()
  const now = Date.UTC(2025, 8, 2, 12)
  const event = impression(id, now - 10_000)
  const next = { ...event, sequence: 3, completed: true, activeMs: 8_000, coverage: 1, liked: true }
  for (const data of [
    event,
    next,
    next,
    { ...event, sequence: 2 },
    { ...event, position: 3, sequence: 4 },
    { ...event, variant: 'semantic', sequence: 5 },
    { ...event, readerId: crypto.randomUUID(), sequence: 4 },
    { ...event, sessionId: crypto.randomUUID(), sequence: 4 },
    { ...event, timestamp: now, sequence: 4 },
    { ...impression(id, now), detail: 'ignore-me', scores: { ...event.scores, extra: 'ignore-me' } },
  ])
    assert.equal((await send(impressions, 'POST', undefined, data, now)).status, 204)
  const stored = await db.all<{ snapshot: string }>('SELECT snapshot FROM impressions')
  assert.equal(stored.length, 2)
  assert.ok(!JSON.stringify(stored).includes('ignore-me'))
  const report = (await (
    await send(admin + '?days=7', 'GET', analyst, undefined, now)
  ).json()) as Metrics
  assert.equal(report.generatedAt, now)
  assert.equal(report.total.impressions, 2)
  assert.equal(report.total.readers, 2)
  assert.equal(report.total.likes, 1)
  assert.equal(report.total.completions, 1)
  assert.equal(report.total.medianActiveMs, 4_000)
  for (const sensitive of [event.readerId, event.sessionId, event.impressionId, 'Second line.']) {
    assert.ok(!JSON.stringify(report).includes(sensitive))
  }
})

test('maintenance expires old observations while preserving the publication and current data', async (t) => {
  const { send, put, db, settings, feed } = setup(t)
  const { id } = await (await put('A brief note.')).json()
  const now = Date.now()
  for (const date of [now - 91 * day, now])
    await send(impressions, 'POST', undefined, impression(id, date), date)
  const starts = () => db.all<{ started: number }>('SELECT started FROM impressions')
  assert.equal((await starts()).length, 2)
  await maintenance(settings)
  assert.deepEqual(
    (await starts()).map((row) => row.started),
    [now],
  )
  assert.equal((await feed()).fragments[0].id, id)
})

test('the Mac calendar date is validated and survives travel, edits and older clients', async (t) => {
  const { send, put, feed } = setup(t)
  const write = (writtenOn: unknown, revision = 0) =>
    send(publication, 'PUT', publisher, { text: 'Another day', revision, writtenOn })
  for (const invalid of [null, 42, '2025-02-29', '2025-01-32', '2025-1-2', '2025-01-01T00:00:00Z'])
    assert.equal((await write(invalid)).status, 400)
  assert.equal((await write('2024-02-29')).status, 201)
  const original = (await feed()).fragments[0]
  assert.equal(original.writtenOn, '2024-02-29')
  assert.equal((await write('2024-03-01', 1)).status, 200)
  assert.equal((await put('Revision by older Mac', 2)).status, 200)
  const current = (await feed()).fragments[0]
  assert.equal(current.writtenOn, original.writtenOn)
  assert.equal(current.publishedAt, original.publishedAt)
  assert.equal(current.id, original.id)
})

test('the next Mac update can supply a missing date on a legacy publication', async (t) => {
  const { send, put, feed } = setup(t)
  await put('Old client')
  const original = (await feed()).fragments[0]
  assert.equal(original.writtenOn, null)
  await send(publication, 'PUT', publisher, { text: 'Edited', revision: 1, writtenOn: '2023-10-20' })
  const updated = (await feed()).fragments[0]
  assert.equal(updated.writtenOn, '2023-10-20')
  assert.equal(updated.publishedAt, original.publishedAt)
})

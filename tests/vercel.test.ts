import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, migrate } from '../scripts/schema.ts'
import { createClient } from '@libsql/client'
import { handler, database } from '../server/vercel.ts'
import type { Feed } from '../src/types.ts'

const publisher = crypto.randomUUID(),
  analyst = crypto.randomUUID(),
  cron = crypto.randomUUID()
const env = { PUBLISH_TOKEN: publisher, DASHBOARD_TOKEN: analyst, CRON_SECRET: cron }
const site = 'https://reader.example'
const entry = '/api/publish/' + crypto.randomUUID()
const dashboard = '/api/admin/metrics?days=7'
const request = (path: string, key?: string, body?: unknown, origin?: string) => {
  const headers = new Headers()
  if (key) headers.set('Authorization', 'Bearer ' + key)
  if (body) headers.set('Content-Type', 'application/json')
  if (origin) headers.set('Origin', origin)
  return new Request(site + path, {
    headers,
    method: body ? (path === entry ? 'PUT' : 'POST') : 'GET',
    body: JSON.stringify(body),
  })
}

test('Vercel runs the publish, update and metrics flow on an empty libSQL database', async (t) => {
  const client = createClient({ url: 'file::memory:' })
  t.after(() => client.close())
  await migrate(client)
  const db = database(client)
  const serve = handler(env, () => db)
  const feed = async () => (await (await serve(request('/api/feed'))).json()) as Feed
  assert.deepEqual((await feed()).fragments, [])
  assert.equal((await serve(request(entry, analyst))).status, 401)
  assert.equal((await serve(request(entry, publisher))).status, 404)
  assert.equal((await serve(request(dashboard, publisher))).status, 401)
  assert.equal(
    (await serve(request(entry, publisher, { text: 'A', revision: 0 }, 'https://wrong.example'))).status,
    403,
  )
  const put = (text: string, revision: number) => serve(request(entry, publisher, { text, revision }))
  const result = await put('A', 0)
  assert.equal(result.status, 201)
  const first = await result.json()
  await migrate(client)
  const updated = await put('B', 1)
  assert.equal(updated.status, 200)
  assert.equal((await updated.json()).id, first.id)
  assert.equal((await put('C', 1)).status, 409)
  const { fragments, catalog } = await feed()
  assert.equal(fragments.length, 1)
  assert.equal(fragments[0].text, 'B')
  assert(!('entry' in fragments[0] || 'analysis' in fragments[0]))
  const impression = {
    id: first.id,
    revision: 2,
    impressionId: crypto.randomUUID(),
    readerId: crypto.randomUUID(),
    sessionId: crypto.randomUUID(),
    catalog,
    algorithm: 'reader-1',
    experiment: 'reading-v2',
    variant: 'personalized',
    position: 1,
    timestamp: Date.now(),
    activeMs: 0,
    coverage: 0,
    completed: false,
    skipped: false,
    shared: false,
    reread: false,
    reason: 'latest',
    score: 0,
    anchor: null,
    scores: { subject: 0, theme: 0, style: 0, length: 0, tone: 0 },
  }
  for (const sequence of [1, 2, 1]) {
    const response = await serve(
      request('/api/impressions', undefined, { ...impression, sequence, liked: sequence === 2 }, site),
    )
    assert.equal(response.status, 204)
  }
  const report = await (await serve(request(dashboard, analyst))).json()
  assert.equal(report.total.impressions, 1)
  assert.equal(report.total.likes, 1)
  assert.equal((await serve(request('/api/admin/metrics?days=2', analyst))).status, 400)
  await client.execute('UPDATE impressions SET started=0')
  const clean = (key?: string) => serve(request('/api/maintenance', key))
  for (const key of [undefined, analyst, publisher]) assert.equal((await clean(key)).status, 401)
  assert.equal(
    (await handler({ ...env, CRON_SECRET: publisher }, () => db)(request('/api/maintenance', publisher)))
      .status,
    401,
  )
  assert.equal((await clean(cron)).status, 204)
  assert.deepEqual(await db.all('SELECT * FROM impressions'), [])
  assert.equal((await feed()).fragments[0].text, 'B')
})

test('a missing Vercel database never falls back to the Mac library', async () => {
  assert.equal((await handler({})(request('/api/feed'))).status, 503)
})

test('date migration is repeatable on old databases and preserves publication history', async (t) => {
  const client = createClient({ url: 'file::memory:' })
  t.after(() => client.close())
  await client.executeMultiple(initial)
  await client.execute("INSERT INTO fragments VALUES ('id','source',2,'Example',100,200,'{}',0)")
  await migrate(client)
  await client.execute("UPDATE fragments SET writtenOn='2024-02-29' WHERE id='id' AND writtenOn IS NULL")
  await migrate(client)
  const { rows } = await client.execute('SELECT * FROM fragments')
  assert.deepEqual(
    { ...rows[0] },
    {
      id: 'id',
      entry: 'source',
      revision: 2,
      text: 'Example',
      publishedAt: 100,
      updatedAt: 200,
      analysis: '{}',
      pending: 0,
      writtenOn: '2024-02-29',
    },
  )
})

import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const PUBLISH_TOKEN = crypto.randomUUID(),
  DASHBOARD_TOKEN = crypto.randomUUID()
const mf = new Miniflare(
  convertV4MiniflareOptions({
    cf: false,
    workers: [
      {
        name: 'reader',
        modules: true,
        scriptPath: '.wrangler/build/worker.js',
        compatibilityDate: '2026-02-01',
        d1Databases: ['DB'],
        bindings: { PUBLISH_TOKEN, DASHBOARD_TOKEN },
      },
    ],
  }),
)
try {
  const db = await mf.getD1Database('DB')
  const sql = ['0001', '0002']
    .map((n) => readFileSync('migrations/' + n + '.sql', 'utf8'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
  for (const q of sql) await db.prepare(q).run()
  const fetcher = async (path, method = 'GET', key = '', body = undefined) =>
    await mf.dispatchFetch('http://test.local/api/' + path, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(body),
    })
  let r = await fetcher('feed')
  assert.equal(r.status, 200)
  assert.deepEqual((await r.json()).fragments, [])
  const entry = 'publish/' + crypto.randomUUID()
  r = await fetcher(entry, 'PUT', PUBLISH_TOKEN, { text: 'Testing the D1 service.', revision: 0 })
  assert.equal(r.status, 201)
  const created = await r.json()
  r = await fetcher(entry, 'PUT', PUBLISH_TOKEN, { text: 'Changed.', revision: 1 })
  assert.equal(r.status, 200)
  const updated = await r.json()
  assert.equal(updated.id, created.id)
  assert.equal(updated.revision, 2)
  const feed = await (await fetcher('feed')).json()
  assert.equal(feed.fragments[0].text, 'Changed.')
  const event = {
    ...updated,
    impressionId: crypto.randomUUID(),
    readerId: crypto.randomUUID(),
    sessionId: crypto.randomUUID(),
    catalog: feed.catalog,
    algorithm: 'reader-1',
    experiment: feed.experiment,
    variant: 'personalized',
    position: 1,
    timestamp: Date.now(),
    sequence: 1,
    activeMs: 0,
    coverage: 0,
    completed: false,
    skipped: false,
    liked: false,
    shared: false,
    reread: false,
    score: 0,
    reason: 'latest',
    anchor: null,
    scores: { subject: 0, theme: 0, tone: 0, style: 0, length: 0 },
  }
  for (const item of [event, { ...event, sequence: 2, liked: true }])
    assert.equal((await fetcher('impressions', 'POST', '', item)).status, 204)
  r = await fetcher('admin/metrics', 'GET', DASHBOARD_TOKEN)
  assert.equal(r.status, 200)
  const report = await r.json()
  assert.equal(report.total.likes, 1)
  assert.equal(report.total.impressions, 1)
  console.log('PASS Worker, D1, publication round-trip, updated graph and checkpoint upsert.')
} finally {
  await mf.dispose()
}

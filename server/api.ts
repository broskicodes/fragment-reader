import type { Impression } from '../src/types.ts'
import { aggregate } from './metrics.ts'
import { feed, fragments, lookup, publish, type Settings } from './storage.ts'

const encoder = new TextEncoder()
const day = 86_400_000
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
const token = /^[A-Za-z0-9_.-]{1,64}$/
const id = /^[0-9a-f]{16}$/
const reasons = new Set([
  'direct',
  'latest',
  'varied',
  'subject',
  'theme',
  'tone',
  'style',
  'length',
  'discovery',
  'revisit',
  'semantic',
])
const respond = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    },
  })
const error = (status: number, message: string) => respond({ error: message }, status)
const unauthorized = () => error(401, 'Check your access token.')
export async function allowed(req: Request, key: string | undefined) {
  if (!key || key.length < 24) return false
  const auth = req.headers.get('authorization')
  if (!auth || auth.length > 512) return false
  const digest = async (s: string) =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(s)))
  const [a, b] = await Promise.all([digest(auth), digest('Bearer ' + key)])
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}
async function parse(req: Request, max: number) {
  if (req.headers.get('content-type')?.split(';')[0].trim() !== 'application/json' || !req.body) return
  const reader = req.body.getReader()
  let bytes = 0,
    text = ''
  const decoder = new TextDecoder('utf-8', { fatal: true })
  try {
    for (;;) {
      const part = await reader.read()
      if (part.done) break
      bytes += part.value.byteLength
      if (bytes > max) {
        await reader.cancel()
        return
      }
      text += decoder.decode(part.value, { stream: true })
    }
    return JSON.parse(text + decoder.decode())
  } catch {
    return
  }
}
function validDay(day: unknown) {
  if (typeof day !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day)) return false
  const date = new Date(day + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day
}

const integer = (n: unknown, min: number, max: number) =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max
const unit = (n: unknown) => typeof n === 'number' && n >= 0 && n <= 1
function event(body: Impression, now: number): Impression | undefined {
  if (
    !body ||
    !reasons.has(body.reason) ||
    ![body.impressionId, body.readerId, body.sessionId].every(
      (x) => typeof x === 'string' && uuid.test(x),
    ) ||
    ![body.catalog, body.algorithm, body.reason, body.experiment].every(
      (x) => typeof x === 'string' && token.test(x),
    ) ||
    typeof body.id !== 'string' ||
    !id.test(body.id) ||
    (body.anchor !== null && (typeof body.anchor !== 'string' || !id.test(body.anchor))) ||
    !['personalized', 'semantic'].includes(body.variant) ||
    !integer(body.position, 1, 1000000) ||
    !integer(body.sequence, 1, 1000000) ||
    !integer(body.revision, 1, 1e9) ||
    !integer(body.timestamp, now - day, now + 300000) ||
    !integer(body.activeMs, 0, 3600000) ||
    ![body.completed, body.reread, body.shared, body.liked, body.skipped].every(
      (v) => typeof v === 'boolean',
    ) ||
    !body.scores ||
    !unit(body.score) ||
    !unit(body.coverage)
  )
    return
  const { subject, theme, tone, style, length } = body.scores
  if (![subject, theme, tone, style, length].every(unit)) return
  // Whitelist the event fields. Arbitrary request data never enters a report.
  const {
    impressionId,
    readerId,
    sessionId,
    revision,
    catalog,
    algorithm,
    experiment,
    variant,
    position,
    timestamp,
    sequence,
    activeMs,
    coverage,
    completed,
    skipped,
    liked,
    shared,
    reread,
    id: fragment,
    anchor,
    reason,
    score,
  } = body
  return {
    impressionId,
    readerId,
    sessionId,
    revision,
    catalog,
    algorithm,
    experiment,
    variant,
    position,
    timestamp,
    sequence,
    activeMs,
    coverage,
    completed,
    skipped,
    liked,
    shared,
    reread,
    id: fragment,
    anchor,
    reason,
    score,
    scores: { subject, theme, tone, style, length },
  }
}

export async function api(req: Request, s: Settings, now = Date.now()): Promise<Response> {
  const { pathname, searchParams, origin } = new URL(req.url)
  const method = req.method
  try {
    if (req.headers.has('origin') && req.headers.get('origin') !== origin)
      return error(403, 'Wrong origin.')
    if (pathname === '/api/feed' && method === 'GET') return respond(await feed(s))
    if (pathname.startsWith('/api/publish/')) {
      if (s.publisher === s.analyst || !(await allowed(req, s.publisher))) return unauthorized()
      const entry = pathname.slice('/api/publish/'.length).toLowerCase()
      if (!uuid.test(entry)) return error(400, 'Invalid entry ID.')
      if (method === 'GET') {
        const item = await lookup(s.db, entry)
        return item ? respond(item) : error(404, 'Unpublished.')
      }
      if (method !== 'PUT') return error(405, 'Expected GET or PUT.')
      const body = await parse(req, 650000)
      if (!body || typeof body.text !== 'string' || !body.text.trim() || !integer(body.revision, 0, 1e9))
        return error(400, 'Provide nonempty text and a revision.')
      if (encoder.encode(body.text).length > 100000) return error(413, 'Text exceeds 100,000 bytes.')
      if (body.writtenOn !== undefined && !validDay(body.writtenOn))
        return error(400, 'Expected a YYYY-MM-DD writing date.')
      const result = await publish(s, entry, body.text, body.revision, body.writtenOn)
      return result
        ? respond(result, body.revision === 0 ? 201 : 200)
        : error(409, 'This entry changed. Check the published version.')
    }
    if (pathname === '/api/impressions' && method === 'POST') {
      const e = event(await parse(req, 4096), now)
      if (!e) return error(400, 'Invalid impression.')
      await s.db.run(
        `INSERT INTO impressions
        (impressionId,readerId,sessionId,fragment,revision,sequence,started,snapshot)
        SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM fragments WHERE id=? AND revision=?)
        ON CONFLICT(impressionId) DO UPDATE SET sequence=excluded.sequence, snapshot=excluded.snapshot
        WHERE impressions.sequence < excluded.sequence AND impressions.readerId=excluded.readerId
        AND impressions.sessionId=excluded.sessionId AND impressions.fragment=excluded.fragment
        AND impressions.revision=excluded.revision AND impressions.started=excluded.started
        AND json_extract(impressions.snapshot,'$.catalog','$.algorithm','$.variant','$.experiment',
          '$.position','$.score','$.reason','$.anchor','$.scores')
          = json_extract(excluded.snapshot,'$.catalog','$.algorithm','$.variant','$.experiment',
          '$.position','$.score','$.reason','$.anchor','$.scores')`,
        e.impressionId,
        e.readerId,
        e.sessionId,
        e.id,
        e.revision,
        e.sequence,
        e.timestamp,
        JSON.stringify(e),
        e.id,
        e.revision,
      )
      return new Response(null, { status: 204 })
    }
    if (pathname === '/api/admin/metrics' && method === 'GET') {
      if (s.publisher === s.analyst || !(await allowed(req, s.analyst))) return unauthorized()
      const days = Number(searchParams.get('days') ?? 30)
      if (![7, 30, 90].includes(days)) return error(400, 'Invalid period.')
      const start = (Math.floor(now / day) - days + 1) * day
      const events = await s.db.all<{ snapshot: string }>(
        'SELECT snapshot FROM impressions WHERE started BETWEEN ? AND ? ORDER BY started',
        start,
        now,
      )
      return respond(
        aggregate(
          events.map((e) => JSON.parse(e.snapshot)),
          await fragments(s.db),
          days,
          now,
        ),
      )
    }
    return error(404, 'Not found.')
  } catch {
    return error(500, 'Unable to complete this request.')
  }
}
